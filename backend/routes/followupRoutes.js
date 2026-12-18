/**
 * Follow-up management: buckets (today / upcoming / overdue / completed),
 * creation on a lead, completion, and lazy deduped notifications for due &
 * overdue follow-ups.
 *
 * Express port of routers/followups.py. Exports two routers:
 *   - `router`      → /api/follow-ups  (list, complete)
 *   - `leadRouter`  → /api/leads       (create follow-up on a lead)
 */

"use strict";

const crypto = require("crypto");
const express = require("express");

const { db } = require("../lib/db");
const { notifyUser, writeAudit } = require("../lib/events");
const {
  ensureLeadVisible,
  getScopedLead,
  requireRole,
  getCurrentUser,
  HttpError,
} = require("../lib/rbac");
const { cleanDoc, isoDateOk, nowUtc, todayIso } = require("../lib/util");
const {
  validateFollowUpCreate,
  validateFollowUpComplete,
} = require("../models/Lead");

const router = express.Router();
const leadRouter = express.Router();

/** Wraps an async handler so rejected promises reach the Express error middleware. */
function asyncHandler(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

// --- bucket filters ---------------------------------------------------------

/**
 * @param {string} bucket
 * @param {string} today - YYYY-MM-DD
 * @returns {object} Mongo filter fragment
 */
function bucketFilter(bucket, today) {
  if (bucket === "today") {
    return { status: "pending", followup_date: today };
  }
  if (bucket === "upcoming") {
    return { status: "pending", followup_date: { $gt: today } };
  }
  if (bucket === "overdue") {
    return { status: "pending", followup_date: { $lt: today } };
  }
  if (bucket === "completed") {
    return { status: "completed" };
  }
  return {};
}

/**
 * Follow-ups carry denormalised owner/zone fields so scoping mirrors leads.
 *
 * @param {object} user
 * @returns {object}
 */
function followupScopeFilter(user) {
  if (user.role === "super_admin") {
    return {};
  }
  if (user.role === "admin") {
    const zones =
      user.zone_ids && user.zone_ids.length ? user.zone_ids : ["__none__"];
    return { zone_id: { $in: zones } };
  }
  return { pro_id: user.id };
}

// --- lead follow-up date recomputation --------------------------------------

/**
 * @param {string} leadId
 */
async function recomputeLeadFollowups(leadId) {
  const pend = await db
    .collection("follow_ups")
    .find(
      { lead_id: leadId, status: "pending" },
      { projection: { followup_date: 1 } },
    )
    .sort({ followup_date: 1 })
    .limit(1)
    .toArray();
  const done = await db
    .collection("follow_ups")
    .find(
      { lead_id: leadId, status: "completed" },
      { projection: { completed_at: 1 } },
    )
    .sort({ completed_at: -1 })
    .limit(1)
    .toArray();

  await db.collection("leads").updateOne(
    { id: leadId },
    {
      $set: {
        next_followup_date: pend.length ? pend[0].followup_date : null,
        last_followup_at: done.length ? done[0].completed_at : null,
      },
    },
  );
}

// --- lazy deduped notifications ---------------------------------------------

/**
 * Lazy, deduped notifications for the signed-in PRO's due-today and overdue
 * follow-ups.
 *
 * @param {object} user
 */
async function generateDueNotifications(user) {
  if (user.role !== "pro") return;
  const today = todayIso();
  const cursor = db.collection("follow_ups").find({
    pro_id: user.id,
    status: "pending",
    followup_date: { $lte: today },
  });

  for await (const f of cursor) {
    if (f.followup_date === today) {
      await notifyUser(
        user.id,
        "Follow-up due today",
        `Follow up with ${f.lead_name} today (${f.contact_method || "call"}).`,
        "followup",
        `/leads/${f.lead_id}`,
        `due:${f.id}:${today}`,
      );
    } else {
      await notifyUser(
        user.id,
        "Follow-up overdue",
        `Follow-up with ${f.lead_name} was due on ${f.followup_date} and is still pending.`,
        "followup",
        `/leads/${f.lead_id}`,
        `overdue:${f.id}`,
      );
    }
  }
}

// --- GET /api/follow-ups -----------------------------------------------------

router.get(
  "",
  asyncHandler(async (req, res) => {
    const user = requireRole(
      "pro",
      "admin",
      "super_admin",
    )(await getCurrentUser(req));

    let page = parseInt(req.query.page, 10) || 1;
    let pageSize = parseInt(req.query.page_size, 10) || 20;
    page = Math.max(1, page);
    pageSize = Math.min(100, Math.max(1, pageSize));

    const bucket = req.query.bucket || "all";
    const search = req.query.search || "";
    const today = todayIso();

    await generateDueNotifications(user);

    const scope = followupScopeFilter(user);
    const q = { ...scope, ...bucketFilter(bucket, today) };
    if (search && search.trim()) {
      const rx = { $regex: search.trim(), $options: "i" };
      q.$or = [{ lead_name: rx }, { lead_phone: rx }];
    }

    const [todayC, upcomingC, overdueC, completedC] = await Promise.all([
      db
        .collection("follow_ups")
        .countDocuments({ ...scope, ...bucketFilter("today", today) }),
      db
        .collection("follow_ups")
        .countDocuments({ ...scope, ...bucketFilter("upcoming", today) }),
      db
        .collection("follow_ups")
        .countDocuments({ ...scope, ...bucketFilter("overdue", today) }),
      db
        .collection("follow_ups")
        .countDocuments({ ...scope, ...bucketFilter("completed", today) }),
    ]);
    const counts = {
      today: todayC,
      upcoming: upcomingC,
      overdue: overdueC,
      completed: completedC,
    };

    const total = await db.collection("follow_ups").countDocuments(q);
    const sort =
      bucket === "completed"
        ? { completed_at: -1 }
        : { followup_date: 1, created_at: -1 };

    const docs = await db
      .collection("follow_ups")
      .find(q)
      .sort(sort)
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .toArray();

    res.json({
      items: docs.map((d) => cleanDoc({ ...d })),
      counts,
      total,
      page,
      page_size: pageSize,
    });
  }),
);

// --- POST /api/leads/:lead_id/follow-ups ------------------------------------

leadRouter.post(
  "/:leadId/follow-ups",
  asyncHandler(async (req, res) => {
    const user = requireRole(
      "pro",
      "admin",
      "super_admin",
    )(await getCurrentUser(req));
    const parsed = validateFollowUpCreate(req.body);
    if (!parsed.ok) {
      throw new HttpError(422, parsed.errors.join("; "));
    }
    const input = parsed.value;
    const leadId = req.params.leadId;

    const lead = await getScopedLead(user, leadId);
    if (!isoDateOk(input.followup_date)) {
      throw new HttpError(400, "Follow-up date must be YYYY-MM-DD.");
    }

    const institution = await db
      .collection("institutions")
      .findOne({ id: lead.institution_id }, { projection: { name: 1 } });
    const pro = await db
      .collection("users")
      .findOne({ id: lead.assigned_pro_id }, { projection: { full_name: 1 } });
    const now = nowUtc();

    const doc = {
      id: crypto.randomUUID(),
      lead_id: leadId,
      lead_name: lead.student_name,
      lead_phone: lead.student_phone,
      institution_name: (institution || {}).name || "",
      pro_id: lead.assigned_pro_id,
      pro_name: (pro || {}).full_name || "",
      zone_id: lead.zone_id,
      note: input.note.trim(),
      followup_date: input.followup_date,
      contact_method: input.contact_method,
      status: input.complete_now ? "completed" : "pending",
      completed_at: input.complete_now ? now : null,
      created_by_id: user.id,
      created_by_name: user.full_name,
      created_at: now,
    };
    await db.collection("follow_ups").insertOne(doc);
    await recomputeLeadFollowups(leadId);
    await writeAudit(
      "add_followup",
      user,
      "lead",
      leadId,
      `Follow-up scheduled for ${lead.student_name} on ${input.followup_date}`,
    );

    res.status(201).json(cleanDoc({ ...doc }));
  }),
);

// --- POST /api/follow-ups/:followup_id/complete -----------------------------

router.post(
  "/:followupId/complete",
  asyncHandler(async (req, res) => {
    const user = requireRole(
      "pro",
      "admin",
      "super_admin",
    )(await getCurrentUser(req));
    const parsed = validateFollowUpComplete(req.body);
    if (!parsed.ok) {
      throw new HttpError(422, parsed.errors.join("; "));
    }
    const input = parsed.value;
    const followupId = req.params.followupId;

    const fu = await db.collection("follow_ups").findOne({ id: followupId });
    if (!fu) throw new HttpError(404, "Follow-up not found");

    const lead = await db.collection("leads").findOne({ id: fu.lead_id });
    if (!lead) throw new HttpError(404, "Lead not found");

    ensureLeadVisible(user, lead);

    if (fu.status === "completed") {
      throw new HttpError(400, "This follow-up is already completed.");
    }

    const note = input.note.trim();
    const now = nowUtc();
    await db.collection("follow_ups").updateOne(
      { id: followupId },
      {
        $set: {
          status: "completed",
          completed_at: now,
          note: fu.note + (note ? ` — ${note}` : ""),
        },
      },
    );
    await recomputeLeadFollowups(fu.lead_id);
    await writeAudit(
      "complete_followup",
      user,
      "lead",
      fu.lead_id,
      `Follow-up completed for ${fu.lead_name}`,
    );

    const fresh = await db.collection("follow_ups").findOne({ id: followupId });
    res.json(cleanDoc({ ...fresh }));
  }),
);

module.exports = { router, leadRouter, generateDueNotifications };
