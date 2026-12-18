/**
 * Student leads: creation (PROs), scoped listing/search/filter/pagination,
 * detail with history + follow-ups + payments, editing, and admission status
 * transitions with the payment-verification rule.
 *
 * Express port of routers/leads.py.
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
  getScopedLead,
  leadScopeFilter,
  requireRole,
  getCurrentUser,
  HttpError,
} = require("../lib/rbac");
const { getSettings } = require("../lib/settings");
const { cachedGeocodes, geocode } = require("../lib/geocode");
const {
  cleanDoc,
  isoDateOk,
  nowUtc,
  phoneKey,
  todayIso,
} = require("../lib/util");
const {
  STATUS_LABELS,
  STAGE_INDEX,
  validateLeadCreate,
  validateLeadUpdate,
  validateStatusUpdate,
} = require("../models/Lead");

const router = express.Router();

/** Wraps an async handler so rejected promises reach the Express error middleware. */
function asyncHandler(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

const SORTS = {
  created_desc: { created_at: -1 },
  created_asc: { created_at: 1 },
  name_asc: { student_name: 1 },
  status_asc: { status: 1 },
};

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// --- build_lead_outs --------------------------------------------------------

/**
 * Enrich lead docs with institution/zone/PRO names and payment statuses.
 *
 * @param {object[]} docs
 * @returns {Promise<object[]>}
 */
async function buildLeadOuts(docs) {
  const instIds = [...new Set(docs.map((d) => d.institution_id))].sort();
  const zoneIds = [...new Set(docs.map((d) => d.zone_id))].sort();
  const proIds = [...new Set(docs.map((d) => d.assigned_pro_id))].sort();

  const [instArr, zoneArr, proArr] = await Promise.all([
    instIds.length
      ? db
          .collection("institutions")
          .find({ id: { $in: instIds } })
          .toArray()
      : [],
    zoneIds.length
      ? db
          .collection("zones")
          .find({ id: { $in: zoneIds } })
          .toArray()
      : [],
    proIds.length
      ? db
          .collection("users")
          .find(
            { id: { $in: proIds } },
            { projection: { id: 1, full_name: 1 } },
          )
          .toArray()
      : [],
  ]);
  const insts = Object.fromEntries(instArr.map((i) => [i.id, i]));
  const zones = Object.fromEntries(zoneArr.map((z) => [z.id, z]));
  const pros = Object.fromEntries(proArr.map((p) => [p.id, p]));

  const leadIds = docs.map((d) => d.id);
  const payMap = {};
  if (leadIds.length) {
    const payCursor = db
      .collection("payments")
      .find({ lead_id: { $in: leadIds } })
      .sort({ created_at: 1 });
    for await (const p of payCursor) {
      // later created wins, matching the Python loop
      payMap[`${p.lead_id}:${p.payment_type}`] = p;
    }
  }

  const outs = [];
  for (const raw of docs) {
    const d = { ...raw };
    const inst = insts[d.institution_id] || {};
    const zone = zones[d.zone_id] || {};
    const initial = payMap[`${d.id}:initial`] || {};
    const final = payMap[`${d.id}:final`] || {};
    outs.push({
      id: d.id,
      student_name: d.student_name,
      student_phone: d.student_phone,
      parent_name: d.parent_name,
      parent_phone: d.parent_phone,
      student_location: d.student_location,
      interested_class: d.interested_class,
      academic_year: d.academic_year,
      institution_id: d.institution_id,
      institution_name: inst.name || "",
      zone_id: d.zone_id,
      zone_name: zone.name || "",
      lead_source: d.lead_source,
      enquiry_date: d.enquiry_date,
      remarks: d.remarks || "",
      status: d.status,
      assigned_pro_id: d.assigned_pro_id,
      assigned_pro_name: (pros[d.assigned_pro_id] || {}).full_name || "",
      created_at: d.created_at || nowUtc(),
      updated_at: d.updated_at || d.created_at || nowUtc(),
      last_followup_at: d.last_followup_at || null,
      next_followup_date: d.next_followup_date || null,
      initial_payment_status: initial.verification_status || "none",
      final_payment_status: final.verification_status || "none",
    });
  }
  return outs;
}

// --- list_query -------------------------------------------------------------

/**
 * @param {object} user
 * @param {string} search
 * @param {string} status
 * @param {string} institutionId
 * @param {string} zoneId
 * @param {string} dateFrom
 * @param {string} dateTo
 * @returns {object}
 */
function listQuery(
  user,
  search,
  status,
  institutionId,
  zoneId,
  dateFrom,
  dateTo,
) {
  const q = { ...leadScopeFilter(user) };
  if (status) q.status = status;
  if (institutionId) q.institution_id = institutionId;
  if (zoneId) q.zone_id = zoneId;
  if (dateFrom && isoDateOk(dateFrom)) {
    if (!q.enquiry_date) q.enquiry_date = {};
    q.enquiry_date.$gte = dateFrom;
  }
  if (dateTo && isoDateOk(dateTo)) {
    if (!q.enquiry_date) q.enquiry_date = {};
    q.enquiry_date.$lte = dateTo;
  }
  if (search && search.trim()) {
    const rx = { $regex: escapeRegex(search.trim()), $options: "i" };
    q.$or = [
      { student_name: rx },
      { parent_name: rx },
      { student_phone: rx },
      { parent_phone: rx },
    ];
  }
  return q;
}

// --- GET /api/leads ---------------------------------------------------------

router.get(
  "",
  asyncHandler(async (req, res) => {
    const user = requireRole(
      "pro",
      "admin",
      "super_admin",
    )(await getCurrentUser(req));

    let page = parseInt(req.query.page, 10) || 1;
    let pageSize = parseInt(req.query.page_size, 10) || 9;
    page = Math.max(1, page);
    pageSize = Math.min(50, Math.max(1, pageSize));

    const q = listQuery(
      user,
      req.query.search || "",
      req.query.status || "",
      req.query.institution_id || "",
      req.query.zone_id || "",
      req.query.date_from || "",
      req.query.date_to || "",
    );
    const total = await db.collection("leads").countDocuments(q);
    const sort = SORTS[req.query.sort] || SORTS.created_desc;
    const docs = await db
      .collection("leads")
      .find(q)
      .sort(sort)
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .toArray();

    res.json({
      items: await buildLeadOuts(docs),
      total,
      page,
      page_size: pageSize,
    });
  }),
);

// --- GET /api/leads/map -----------------------------------------------------
// Every lead the caller may see, unpaginated, for the Maps page (filters run client-side).
// Must stay above "/:leadId" or "map" would be read as a lead id.

const MAP_LIMIT = 2000; // shortcut: hard cap, no paging; add bbox/paging if one scope exceeds this

router.get(
  "/map",
  asyncHandler(async (req, res) => {
    const user = requireRole(
      "pro",
      "admin",
      "super_admin",
    )(await getCurrentUser(req));
    const docs = await db
      .collection("leads")
      .find(leadScopeFilter(user))
      .sort(SORTS.created_desc)
      .limit(MAP_LIMIT)
      .toArray();
    // Coordinates come from the OSM cache; uncached places are looked up in the background
    // and `pending` > 0 tells the page to ask again shortly.
    const { lookup, pending } = await cachedGeocodes(docs.map((d) => d.student_location));
    const items = (await buildLeadOuts(docs)).map((l) => {
      const p = lookup(l.student_location);
      return { ...l, lat: p ? p.lat : null, lng: p ? p.lng : null, located: p !== undefined };
    });
    res.json({ items, pending });
  }),
);

// --- GET /api/leads/:leadId/location ---------------------------------------
// Coordinates for one lead's student_location (waits for OSM if not cached yet).

router.get(
  "/:leadId/location",
  asyncHandler(async (req, res) => {
    const user = requireRole("pro", "admin", "super_admin")(await getCurrentUser(req));
    const lead = await getScopedLead(user, req.params.leadId);
    try {
      res.json(await geocode(lead.student_location));
    } catch (err) {
      console.error("lead location %s: %s", lead.id, err.message);
      throw new HttpError(503, "Map lookup is unavailable right now. Try again shortly.");
    }
  }),
);

// --- add_history ------------------------------------------------------------

/**
 * @param {string} leadId
 * @param {string|null} previous
 * @param {string} newStatus
 * @param {object} actor
 * @param {string} remark
 */
async function addHistory(leadId, previous, newStatus, actor, remark) {
  await db.collection("lead_status_history").insertOne({
    id: crypto.randomUUID(),
    lead_id: leadId,
    previous_status: previous,
    new_status: newStatus,
    changed_by_id: actor.id,
    changed_by_name: actor.full_name,
    changed_by_role: actor.role,
    remark,
    created_at: nowUtc(),
  });
}

// --- POST /api/leads --------------------------------------------------------

router.post(
  "",
  asyncHandler(async (req, res) => {
    const user = requireRole("pro")(await getCurrentUser(req));
    const parsed = validateLeadCreate(req.body);
    if (!parsed.ok) {
      throw new HttpError(422, parsed.errors.join("; "));
    }
    const input = parsed.value;

    const institution = await db
      .collection("institutions")
      .findOne({ id: input.institution_id, is_active: true });
    if (!institution) {
      throw new HttpError(400, "Please select a valid school/college.");
    }
    // A PRO can only file leads for institutions they are assigned to — the
    // owner is always the signed-in PRO, never anyone else.
    if (!(user.institution_ids || []).includes(institution.id)) {
      throw new HttpError(
        403,
        "You can only add leads for your assigned institutions.",
      );
    }
    if (!(user.zone_ids || []).includes(institution.zone_id)) {
      throw new HttpError(
        403,
        "This institution is outside your assigned zone.",
      );
    }
    if (!phoneKey(input.student_phone)) {
      throw new HttpError(400, "Please enter a valid student phone number.");
    }
    const enquiryDate = input.enquiry_date || todayIso();
    if (!isoDateOk(enquiryDate)) {
      throw new HttpError(400, "Enquiry date must be YYYY-MM-DD.");
    }

    const dup = await db.collection("leads").findOne({
      student_phone_key: phoneKey(input.student_phone),
      institution_id: institution.id,
      academic_year: input.academic_year.trim(),
    });
    if (dup) {
      throw new HttpError(
        409,
        `Possible duplicate: '${dup.student_name}' is already registered for this institution and academic year with the same student phone number.`,
      );
    }

    const now = nowUtc();
    const doc = {
      id: crypto.randomUUID(),
      student_name: input.student_name.trim(),
      student_phone: input.student_phone.trim(),
      student_phone_key: phoneKey(input.student_phone),
      parent_name: input.parent_name.trim(),
      parent_phone: input.parent_phone.trim(),
      student_location: input.student_location.trim(),
      interested_class: input.interested_class.trim(),
      academic_year: input.academic_year.trim(),
      institution_id: institution.id,
      zone_id: institution.zone_id,
      lead_source: input.lead_source,
      enquiry_date: enquiryDate,
      remarks: input.remarks.trim(),
      status: "not_initiated",
      assigned_pro_id: user.id,
      created_by_id: user.id,
      created_at: now,
      updated_at: now,
      last_followup_at: null,
      next_followup_date: null,
    };
    await db.collection("leads").insertOne(doc);
    await addHistory(doc.id, null, "not_initiated", user, "Lead created");
    await writeAudit(
      "create_lead",
      user,
      "lead",
      doc.id,
      `New lead: ${doc.student_name} — ${institution.name}`,
    );
    await notifyAdminsAndSupers(
      [doc.zone_id],
      "New lead created",
      `${user.full_name} added a lead for ${doc.student_name} (${institution.name}).`,
      "lead",
      `/leads/${doc.id}`,
      user.id,
    );

    res.status(201).json((await buildLeadOuts([doc]))[0]);
  }),
);

// --- GET /api/leads/:lead_id ------------------------------------------------

router.get(
  "/:leadId",
  asyncHandler(async (req, res) => {
    const user = requireRole(
      "pro",
      "admin",
      "super_admin",
    )(await getCurrentUser(req));
    const leadId = req.params.leadId;
    const lead = await getScopedLead(user, leadId);
    const outs = await buildLeadOuts([lead]);

    const historyDocs = await db
      .collection("lead_status_history")
      .find({ lead_id: leadId })
      .sort({ created_at: 1 })
      .toArray();
    const history = historyDocs.map((h) => cleanDoc({ ...h }));

    const fuDocs = await db
      .collection("follow_ups")
      .find({ lead_id: leadId })
      .sort({ created_at: -1 })
      .toArray();
    const followUps = fuDocs.map((f) => cleanDoc({ ...f }));

    const payDocs = await db
      .collection("payments")
      .find({ lead_id: leadId })
      .sort({ created_at: -1 })
      .toArray();
    const payments = payDocs.map((p) => {
      const cleaned = cleanDoc({ ...p });
      if (cleaned.lead_name === undefined) {
        cleaned.lead_name = lead.student_name;
      }
      return cleaned;
    });

    res.json({
      lead: outs[0],
      history,
      follow_ups: followUps,
      payments,
    });
  }),
);

// --- PATCH /api/leads/:lead_id ----------------------------------------------

router.patch(
  "/:leadId",
  asyncHandler(async (req, res) => {
    const user = requireRole("pro", "super_admin")(await getCurrentUser(req));
    const leadId = req.params.leadId;
    const lead = await getScopedLead(user, leadId);
    if (user.role === "pro" && lead.assigned_pro_id !== user.id) {
      throw new HttpError(404, "Lead not found");
    }

    const parsed = validateLeadUpdate(req.body);
    if (!parsed.ok) {
      throw new HttpError(422, parsed.errors.join("; "));
    }
    // `exclude_unset` semantics: only keys actually present in the request body
    // are candidates for update.
    const data = req.body || {};

    const updates = {};
    const updatable = [
      "student_name",
      "student_phone",
      "parent_name",
      "parent_phone",
      "student_location",
      "interested_class",
      "academic_year",
      "lead_source",
      "remarks",
    ];
    for (const field of updatable) {
      if (data[field] !== undefined && data[field] !== null) {
        updates[field] = String(data[field]).trim();
      }
    }
    if (data.student_phone !== undefined && data.student_phone !== null) {
      updates.student_phone_key = phoneKey(data.student_phone);
    }
    if (data.enquiry_date !== undefined && data.enquiry_date !== null) {
      if (!isoDateOk(data.enquiry_date)) {
        throw new HttpError(400, "Enquiry date must be YYYY-MM-DD.");
      }
      updates.enquiry_date = data.enquiry_date;
    }
    if (
      data.institution_id !== undefined &&
      data.institution_id !== null &&
      data.institution_id !== lead.institution_id
    ) {
      const institution = await db
        .collection("institutions")
        .findOne({ id: data.institution_id, is_active: true });
      if (!institution) {
        throw new HttpError(400, "Selected school/college does not exist.");
      }
      if (user.role === "pro") {
        if (!(user.institution_ids || []).includes(institution.id)) {
          throw new HttpError(
            403,
            "You can only assign leads to your own institutions.",
          );
        }
      }
      updates.institution_id = institution.id;
      updates.zone_id = institution.zone_id;
    }
    if (Object.keys(updates).length === 0) {
      throw new HttpError(400, "Nothing to update.");
    }
    updates.updated_at = nowUtc();
    await db.collection("leads").updateOne({ id: leadId }, { $set: updates });

    const updatedFieldNames = Object.keys(updates)
      .filter((k) => k !== "updated_at")
      .join(", ");
    await writeAudit(
      "update_lead",
      user,
      "lead",
      leadId,
      `Updated lead ${lead.student_name}: ${updatedFieldNames}`,
    );

    const fresh = await db.collection("leads").findOne({ id: leadId });
    res.json((await buildLeadOuts([fresh]))[0]);
  }),
);

// --- verified_payment helper ------------------------------------------------

/**
 * @param {string} leadId
 * @param {string} paymentType
 * @returns {Promise<object|null>}
 */
async function verifiedPayment(leadId, paymentType) {
  return db.collection("payments").findOne({
    lead_id: leadId,
    payment_type: paymentType,
    verification_status: "verified",
  });
}

// --- POST /api/leads/:lead_id/status ----------------------------------------

router.post(
  "/:leadId/status",
  asyncHandler(async (req, res) => {
    const user = requireRole(
      "pro",
      "admin",
      "super_admin",
    )(await getCurrentUser(req));
    const leadId = req.params.leadId;
    const lead = await getScopedLead(user, leadId);
    if (user.role === "pro" && lead.assigned_pro_id !== user.id) {
      throw new HttpError(404, "Lead not found");
    }

    const parsed = validateStatusUpdate(req.body);
    if (!parsed.ok) {
      throw new HttpError(422, parsed.errors.join("; "));
    }
    const input = parsed.value;
    const newStatus = input.new_status;

    if (newStatus === lead.status) {
      throw new HttpError(
        400,
        `This lead is already marked '${STATUS_LABELS[newStatus]}'.`,
      );
    }
    if (newStatus === "lost" && !input.remark.trim()) {
      throw new HttpError(
        400,
        "Please add a remark explaining why this lead is lost.",
      );
    }
    if (
      newStatus === "initial_payment_done" ||
      newStatus === "final_payment_done"
    ) {
      const ptype = newStatus === "initial_payment_done" ? "initial" : "final";
      const settings = await getSettings();
      const pay = await verifiedPayment(leadId, ptype);
      if (!pay) {
        const pending = await db.collection("payments").findOne({
          lead_id: leadId,
          payment_type: ptype,
          verification_status: "pending",
        });
        if (pending) {
          const verifNote = settings.payment_verification_required
            ? "Payment verification is required by system settings, "
            : "";
          throw new HttpError(
            400,
            `The ${ptype} payment has been recorded and is awaiting admin verification. ` +
              `${verifNote}this stage unlocks once it is verified.`,
          );
        }
        throw new HttpError(
          400,
          `Payment details are required before marking '${STATUS_LABELS[newStatus]}'. ` +
            `Record the ${ptype} payment (amount, date, reference, mode) — it then goes through verification.`,
        );
      }
    }

    const previous = lead.status;
    await db
      .collection("leads")
      .updateOne(
        { id: leadId },
        { $set: { status: newStatus, updated_at: nowUtc() } },
      );
    await addHistory(leadId, previous, newStatus, user, input.remark.trim());
    await writeAudit(
      "status_change",
      user,
      "lead",
      leadId,
      `${lead.student_name}: ${STATUS_LABELS[previous] || previous} → ${STATUS_LABELS[newStatus]}` +
        (input.remark.trim() ? ` — ${input.remark.trim()}` : ""),
    );

    if (user.id !== lead.assigned_pro_id) {
      await notifyUser(
        lead.assigned_pro_id,
        "Lead status updated",
        `${user.full_name} moved ${lead.student_name} to '${STATUS_LABELS[newStatus]}'.`,
        "status",
        `/leads/${leadId}`,
      );
    }
    if (
      user.role === "pro" &&
      ["initial_payment_done", "final_payment_done", "lost"].includes(newStatus)
    ) {
      await notifyAdminsAndSupers(
        [lead.zone_id],
        `Lead ${STATUS_LABELS[newStatus]}`,
        `${user.full_name} marked ${lead.student_name} as '${STATUS_LABELS[newStatus]}'.`,
        "status",
        `/leads/${leadId}`,
        user.id,
      );
    }

    const fresh = await db.collection("leads").findOne({ id: leadId });
    res.json((await buildLeadOuts([fresh]))[0]);
  }),
);

module.exports = { router, buildLeadOuts };
