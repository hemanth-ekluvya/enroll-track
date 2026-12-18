/**
 * Payments: recording by PROs (goes through verification), scoped listing, and
 * verification/rejection by zone admins + super admins. Verified payments
 * advance the lead's admission stage automatically with a history entry.
 *
 * Express port of routers/payments.py. Exports two routers:
 *   - `router`      → /api/payments
 *   - `leadRouter`  → /api/leads  (record payment on a lead)
 */

"use strict";

const crypto = require("crypto");
const express = require("express");

const { db } = require("../lib/db");
const {
  notifyAdminsAndSupers,
  notifyUser,
  writeAudit,
} = require("../lib/events");
const {
  ensureLeadVisible,
  getScopedLead,
  requireRole,
  getCurrentUser,
  HttpError,
} = require("../lib/rbac");
const { getSettings } = require("../lib/settings");
const { cleanDoc, isoDateOk, nowUtc } = require("../lib/util");
const { STAGE_INDEX } = require("../models/Lead");
const {
  PAYMENT_MODE_LABELS,
  validatePaymentCreate,
  validateRejectPayment,
} = require("../models/Payment");

const router = express.Router();
const leadRouter = express.Router();

/** Wraps an async handler so rejected promises reach the Express error middleware. */
function asyncHandler(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

// --- scope + output helpers -------------------------------------------------

/**
 * Payments carry denormalised zone/owner fields (stamped at creation from the lead).
 *
 * @param {object} user
 * @returns {object}
 */
function paymentScopeFilter(user) {
  if (user.role === "super_admin") return {};
  if (user.role === "admin") {
    const zones =
      user.zone_ids && user.zone_ids.length ? user.zone_ids : ["__none__"];
    return { zone_id: { $in: zones } };
  }
  return { assigned_pro_id: user.id };
}

/**
 * @param {object} doc
 * @returns {object}
 */
function buildPaymentOut(doc) {
  return cleanDoc({ ...doc });
}

// --- POST /api/leads/:lead_id/payments --------------------------------------

leadRouter.post(
  "/:leadId/payments",
  asyncHandler(async (req, res) => {
    const user = requireRole(
      "pro",
      "admin",
      "super_admin",
    )(await getCurrentUser(req));
    const parsed = validatePaymentCreate(req.body);
    if (!parsed.ok) {
      throw new HttpError(422, parsed.errors.join("; "));
    }
    const input = parsed.value;
    const leadId = req.params.leadId;

    const lead = await getScopedLead(user, leadId);
    if (user.role === "pro" && lead.assigned_pro_id !== user.id) {
      throw new HttpError(404, "Lead not found");
    }
    if (!isoDateOk(input.payment_date)) {
      throw new HttpError(400, "Payment date must be YYYY-MM-DD.");
    }

    const existing = await db.collection("payments").findOne({
      lead_id: leadId,
      payment_type: input.payment_type,
      verification_status: { $in: ["pending", "verified"] },
    });
    if (existing) {
      const label = input.payment_type === "initial" ? "initial" : "final";
      const state =
        existing.verification_status === "pending"
          ? "awaiting verification"
          : "recorded and verified";
      throw new HttpError(
        409,
        `The ${label} payment for this lead is already ${state}.`,
      );
    }

    const leadOut = await db.collection("leads").findOne({ id: leadId });
    const settings = await getSettings();
    const actorIsVerifier =
      user.role === "admin" || user.role === "super_admin";
    const autoVerify =
      !settings.payment_verification_required || actorIsVerifier;
    const now = nowUtc();

    const doc = {
      id: crypto.randomUUID(),
      lead_id: leadId,
      lead_name: leadOut.student_name,
      payment_type: input.payment_type,
      amount: Math.round(input.amount * 100) / 100,
      payment_date: input.payment_date,
      reference_number: input.reference_number.trim(),
      payment_mode: input.payment_mode,
      note: input.note.trim(),
      // stamped from the lead — never from the request body
      zone_id: leadOut.zone_id,
      assigned_pro_id: leadOut.assigned_pro_id,
      verification_status: autoVerify ? "verified" : "pending",
      verified_by_id: autoVerify ? user.id : null,
      verified_by_name: autoVerify ? user.full_name : null,
      verification_date: autoVerify ? now : null,
      rejection_reason: null,
      created_by_id: user.id,
      created_by_name: user.full_name,
      created_at: now,
    };
    await db.collection("payments").insertOne(doc);

    const amountStr = doc.amount.toLocaleString("en-IN", {
      maximumFractionDigits: 0,
    });
    await writeAudit(
      "record_payment",
      user,
      "lead",
      leadId,
      `${input.payment_type[0].toUpperCase()}${input.payment_type.slice(1)} payment of ₹${amountStr} recorded for ` +
        `${leadOut.student_name} (ref ${doc.reference_number}, ${PAYMENT_MODE_LABELS[input.payment_mode]})`,
    );

    if (autoVerify) {
      await advanceStageForPayment(leadId, input.payment_type, user);
      if (user.id !== leadOut.assigned_pro_id) {
        await notifyUser(
          leadOut.assigned_pro_id,
          "Payment verified",
          `The ${input.payment_type} payment for ${leadOut.student_name} was recorded and verified by ${user.full_name}.`,
          "payment",
          `/leads/${leadId}`,
        );
      }
    } else {
      await notifyAdminsAndSupers(
        [doc.zone_id],
        "Payment awaiting verification",
        `${user.full_name} recorded an ${input.payment_type} payment of ₹${amountStr} for ` +
          `${leadOut.student_name} — verify it to advance the admission.`,
        "payment",
        "/admin/admissions",
        user.id,
      );
    }

    res.status(201).json(buildPaymentOut(doc));
  }),
);

// --- advance_stage_for_payment ----------------------------------------------

/**
 * Move the lead to the payment stage that a verified payment unlocks
 * (never backwards).
 *
 * @param {string} leadId
 * @param {string} paymentType
 * @param {object} actor
 */
async function advanceStageForPayment(leadId, paymentType, actor) {
  const target =
    paymentType === "initial" ? "initial_payment_done" : "final_payment_done";
  const lead = await db.collection("leads").findOne({ id: leadId });
  if (!lead) return;
  const current = STAGE_INDEX[lead.status] ?? 0;
  if (current >= STAGE_INDEX[target]) return;

  const now = nowUtc();
  await db
    .collection("leads")
    .updateOne({ id: leadId }, { $set: { status: target, updated_at: now } });
  await db.collection("lead_status_history").insertOne({
    id: crypto.randomUUID(),
    lead_id: leadId,
    previous_status: lead.status,
    new_status: target,
    changed_by_id: actor.id,
    changed_by_name: actor.full_name,
    changed_by_role: actor.role,
    remark: `Stage advanced automatically: ${paymentType} payment verified.`,
    created_at: now,
  });
}

// --- scoped_payment ---------------------------------------------------------

/**
 * @param {object} user
 * @param {string} paymentId
 * @returns {Promise<object>}
 */
async function scopedPayment(user, paymentId) {
  const pay = await db.collection("payments").findOne({ id: paymentId });
  if (!pay) throw new HttpError(404, "Payment not found");

  const f = paymentScopeFilter(user);
  if ("assigned_pro_id" in f) {
    if (pay.assigned_pro_id !== user.id) {
      throw new HttpError(404, "Payment not found");
    }
  } else if ("zone_id" in f) {
    if (!(user.zone_ids || []).includes(pay.zone_id)) {
      throw new HttpError(404, "Payment not found");
    }
  }

  const lead = await db.collection("leads").findOne({ id: pay.lead_id });
  if (lead) {
    ensureLeadVisible(user, lead);
  } else if (user.role !== "super_admin") {
    throw new HttpError(404, "Payment not found");
  }
  delete pay._id;
  return pay;
}

// --- GET /api/payments -------------------------------------------------------

router.get(
  "",
  asyncHandler(async (req, res) => {
    const user = requireRole(
      "pro",
      "admin",
      "super_admin",
    )(await getCurrentUser(req));

    let page = parseInt(req.query.page, 10) || 1;
    let pageSize = parseInt(req.query.page_size, 10) || 15;
    page = Math.max(1, page);
    pageSize = Math.min(100, Math.max(1, pageSize));

    const q = { ...paymentScopeFilter(user) };
    if (req.query.verification_status) {
      q.verification_status = req.query.verification_status;
    }
    if (req.query.payment_type) {
      q.payment_type = req.query.payment_type;
    }
    const search = req.query.search || "";
    if (search.trim()) {
      const rx = { $regex: escapeRegex(search.trim()), $options: "i" };
      q.$or = [{ lead_name: rx }, { reference_number: rx }];
    }

    const total = await db.collection("payments").countDocuments(q);
    const docs = await db
      .collection("payments")
      .find(q)
      .sort({ created_at: -1 })
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .toArray();

    res.json({
      items: docs.map((d) => buildPaymentOut(d)),
      total,
      page,
      page_size: pageSize,
    });
  }),
);

// --- POST /api/payments/:payment_id/verify -----------------------------------

router.post(
  "/:paymentId/verify",
  asyncHandler(async (req, res) => {
    const user = requireRole("admin", "super_admin")(await getCurrentUser(req));
    const paymentId = req.params.paymentId;
    const pay = await scopedPayment(user, paymentId);

    if (pay.verification_status === "verified") {
      throw new HttpError(400, "This payment is already verified.");
    }
    if (pay.verification_status === "rejected") {
      throw new HttpError(
        400,
        "This payment was rejected and cannot be verified.",
      );
    }
    if (pay.payment_type === "final") {
      const lead = await db.collection("leads").findOne({ id: pay.lead_id });
      if (
        lead &&
        (STAGE_INDEX[lead.status] ?? 0) < STAGE_INDEX["initial_payment_done"]
      ) {
        throw new HttpError(
          400,
          "The initial payment must be verified before the final payment.",
        );
      }
    }

    const now = nowUtc();
    await db.collection("payments").updateOne(
      { id: paymentId },
      {
        $set: {
          verification_status: "verified",
          verified_by_id: user.id,
          verified_by_name: user.full_name,
          verification_date: now,
          rejection_reason: null,
        },
      },
    );
    await advanceStageForPayment(pay.lead_id, pay.payment_type, user);

    const amountStr = pay.amount.toLocaleString("en-IN", {
      maximumFractionDigits: 0,
    });
    await writeAudit(
      "verify_payment",
      user,
      "payment",
      paymentId,
      `Verified ${pay.payment_type} payment of ₹${amountStr} for ${pay.lead_name}`,
    );
    await notifyUser(
      pay.assigned_pro_id,
      "Payment verified",
      `The ${pay.payment_type} payment for ${pay.lead_name} (₹${amountStr}) was verified by ${user.full_name}.`,
      "payment",
      `/leads/${pay.lead_id}`,
    );

    const fresh = await db.collection("payments").findOne({ id: paymentId });
    res.json(buildPaymentOut(fresh));
  }),
);

// --- POST /api/payments/:payment_id/reject -----------------------------------

router.post(
  "/:paymentId/reject",
  asyncHandler(async (req, res) => {
    const user = requireRole("admin", "super_admin")(await getCurrentUser(req));
    const parsed = validateRejectPayment(req.body);
    if (!parsed.ok) {
      throw new HttpError(422, parsed.errors.join("; "));
    }
    const input = parsed.value;
    const paymentId = req.params.paymentId;

    const pay = await scopedPayment(user, paymentId);
    if (pay.verification_status === "verified") {
      throw new HttpError(400, "A verified payment cannot be rejected.");
    }
    if (pay.verification_status === "rejected") {
      throw new HttpError(400, "This payment is already rejected.");
    }

    const reason = input.reason.trim();
    await db.collection("payments").updateOne(
      { id: paymentId },
      {
        $set: {
          verification_status: "rejected",
          verified_by_id: user.id,
          verified_by_name: user.full_name,
          verification_date: nowUtc(),
          rejection_reason: reason,
        },
      },
    );
    await writeAudit(
      "reject_payment",
      user,
      "payment",
      paymentId,
      `Rejected ${pay.payment_type} payment for ${pay.lead_name}: ${reason}`,
    );
    await notifyUser(
      pay.assigned_pro_id,
      "Payment rejected",
      `The ${pay.payment_type} payment for ${pay.lead_name} was rejected: ${reason}`,
      "payment",
      `/leads/${pay.lead_id}`,
    );

    const fresh = await db.collection("payments").findOne({ id: paymentId });
    res.json(buildPaymentOut(fresh));
  }),
);

// --- escapeRegex (local) -----------------------------------------------------

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

module.exports = { router, leadRouter };
