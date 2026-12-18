/**
 * Role-scoped dashboard statistics and analytics for PRO, Admin and Super Admin.
 *
 * Express port of routers/dashboard.py.
 */

"use strict";

const express = require("express");

const { db } = require("../lib/db");
const {
  leadScopeFilter,
  requireRole,
  zonesOverlap,
  HttpError,
} = require("../lib/rbac");
const {
  cleanDoc,
  monthKey,
  monthLabel,
  nowUtc,
  todayIso,
  lastNMonthKeys,
} = require("../lib/util");
const { PAYMENT_MODE_LABELS } = require("../models/Payment");
const { STATUS_LABELS } = require("../models/Lead");

const { buildUserOuts } = require("./userRoutes");
const { buildLeadOuts } = require("./leadRoutes");

const router = express.Router();

/** Wraps an async handler so rejected promises reach the Express error middleware. */
function asyncHandler(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

// --- helpers ----------------------------------------------------------------

/**
 * @returns {{keys: string[], points: Record<string, object>}}
 */
function emptyMonthly() {
  const keys = lastNMonthKeys(6);
  const points = {};
  for (const k of keys) {
    points[k] = { month: k, label: monthLabel(k), leads: 0, conversions: 0 };
  }
  return { keys, points };
}

/**
 * @param {object[]} leads
 * @returns {{name: string, count: number}[]}
 */
function statusDistribution(leads) {
  const counts = {};
  for (const l of leads) {
    counts[l.status] = (counts[l.status] || 0) + 1;
  }
  const order = [
    "not_initiated",
    "contacted",
    "interested",
    "initial_payment_done",
    "final_payment_done",
    "lost",
  ];
  return order
    .filter((s) => counts[s])
    .map((s) => ({ name: STATUS_LABELS[s], count: counts[s] }));
}

/**
 * @param {object[]} leads
 * @param {object[]} verifiedPayments
 * @returns {object[]}
 */
function monthlyPoints(leads, verifiedPayments) {
  const { keys, points } = emptyMonthly();
  for (const l of leads) {
    const k = monthKey(l.created_at || nowUtc());
    if (k in points) points[k].leads += 1;
  }
  for (const p of verifiedPayments) {
    const vd = p.verification_date || p.created_at;
    const k = monthKey(vd);
    if (k in points) points[k].conversions += 1;
  }
  return keys.map((k) => points[k]);
}

/**
 * @param {object[]} leads
 * @param {Record<string, string>} nameOf
 * @returns {{name: string, leads: number, admissions: number}[]}
 */
function institutionValueRows(leads, nameOf) {
  const agg = {};
  for (const l of leads) {
    if (!agg[l.institution_id]) {
      agg[l.institution_id] = {
        name: nameOf[l.institution_id] || "Unknown",
        leads: 0,
        admissions: 0,
      };
    }
    agg[l.institution_id].leads += 1;
    if (l.status === "final_payment_done") {
      agg[l.institution_id].admissions += 1;
    }
  }
  return Object.values(agg).sort((a, b) => b.leads - a.leads);
}

/**
 * @param {object[]} leads
 * @param {Record<string, string>} nameOf
 * @returns {{name: string, leads: number, admissions: number}[]}
 */
function zoneValueRows(leads, nameOf) {
  const agg = {};
  for (const l of leads) {
    if (!agg[l.zone_id]) {
      agg[l.zone_id] = {
        name: nameOf[l.zone_id] || "Unknown",
        leads: 0,
        admissions: 0,
      };
    }
    agg[l.zone_id].leads += 1;
    if (l.status === "final_payment_done") {
      agg[l.zone_id].admissions += 1;
    }
  }
  return Object.values(agg).sort((a, b) => b.leads - a.leads);
}

/**
 * @param {object[]} pros
 * @param {object[]} leads
 * @param {Record<string, string>} zoneNames
 * @param {Record<string, string>} instNames
 * @returns {object[]}
 */
function proPerformanceRows(pros, leads, zoneNames, instNames) {
  const byPro = {};
  for (const l of leads) {
    const k = l.assigned_pro_id;
    if (!byPro[k]) byPro[k] = [];
    byPro[k].push(l);
  }
  const rows = [];
  for (const p of pros) {
    const mine = byPro[p.id] || [];
    const interested = mine.filter((l) => l.status === "interested").length;
    const initial = mine.filter(
      (l) =>
        l.status === "initial_payment_done" ||
        l.status === "final_payment_done",
    ).length;
    const final = mine.filter((l) => l.status === "final_payment_done").length;
    const lost = mine.filter((l) => l.status === "lost").length;
    const total = mine.length;
    const znames = [
      ...new Set(
        (p.zone_ids || [])
          .filter((z) => z in zoneNames)
          .map((z) => zoneNames[z]),
      ),
    ].sort();
    const inames = [
      ...new Set(
        (p.institution_ids || [])
          .filter((i) => i in instNames)
          .map((i) => instNames[i]),
      ),
    ].sort();
    rows.push({
      pro_id: p.id,
      pro_name: p.full_name || "",
      designation: p.designation || "",
      zone_name: znames.join(", "),
      institution_names: inames.join(", "),
      total_leads: total,
      interested,
      initial_payments: initial,
      final_admissions: final,
      lost,
      conversion_rate: total ? Math.round((initial / total) * 1000) / 10 : 0.0,
    });
  }
  return rows.sort(
    (a, b) =>
      b.final_admissions - a.final_admissions || b.total_leads - a.total_leads,
  );
}

/**
 * @param {object} user
 * @returns {Promise<object[]>}
 */
async function scopedLeads(user) {
  return db.collection("leads").find(leadScopeFilter(user)).toArray();
}

/**
 * @returns {Promise<[Record<string, string>, Record<string, string>]>}
 */
async function nameMaps() {
  const zones = await db
    .collection("zones")
    .find({}, { projection: { id: 1, name: 1 } })
    .toArray();
  const insts = await db
    .collection("institutions")
    .find({}, { projection: { id: 1, name: 1 } })
    .toArray();
  return [
    Object.fromEntries(zones.map((z) => [z.id, z.name])),
    Object.fromEntries(insts.map((i) => [i.id, i.name])),
  ];
}

/**
 * @param {string} proId
 * @returns {Promise<[number, number]>}
 */
async function followupAlerts(proId) {
  const today = todayIso();
  const base = { pro_id: proId, status: "pending" };
  const todayN = await db
    .collection("follow_ups")
    .countDocuments({ ...base, followup_date: today });
  const overdueN = await db
    .collection("follow_ups")
    .countDocuments({ ...base, followup_date: { $lt: today } });
  return [todayN, overdueN];
}

// --- GET /api/dashboard/pro --------------------------------------------------

router.get(
  "/pro",
  asyncHandler(async (req, res) => {
    const user = requireRole("pro")(await getCurrentUserFromReq(req));
    const leads = await scopedLeads(user);
    const [todayN, overdueN] = await followupAlerts(user.id);
    const pendingPayments = await db.collection("payments").countDocuments({
      assigned_pro_id: user.id,
      verification_status: "pending",
    });
    const verifiedInitials = await db
      .collection("payments")
      .find({
        assigned_pro_id: user.id,
        payment_type: "initial",
        verification_status: "verified",
      })
      .toArray();
    const recentDocs = [...leads]
      .sort((a, b) => b.created_at - a.created_at)
      .slice(0, 5);

    res.json({
      total: leads.length,
      not_initiated: leads.filter((l) => l.status === "not_initiated").length,
      contacted: leads.filter((l) => l.status === "contacted").length,
      interested: leads.filter((l) => l.status === "interested").length,
      initial_payments: leads.filter(
        (l) =>
          l.status === "initial_payment_done" ||
          l.status === "final_payment_done",
      ).length,
      final_admissions: leads.filter((l) => l.status === "final_payment_done")
        .length,
      lost: leads.filter((l) => l.status === "lost").length,
      today_followups: todayN,
      overdue_followups: overdueN,
      pending_payments: pendingPayments,
      monthly: monthlyPoints(leads, verifiedInitials),
      status_distribution: statusDistribution(leads),
      recent_leads: await buildLeadOuts(recentDocs),
    });
  }),
);

// --- admin_analytics (shared by /admin and /super) ---------------------------

/**
 * @param {object} user
 * @returns {Promise<object>} DashboardAdmin payload
 */
async function adminAnalytics(user) {
  const leads = await scopedLeads(user);
  const [zoneNames, instNames] = await nameMaps();
  const zoneIds = user.zone_ids || [];
  const isSuper = user.role === "super_admin";
  const zoneMatch = isSuper
    ? {}
    : { zone_ids: { $in: zoneIds.length ? zoneIds : ["__none__"] } };

  const proDocs = await db
    .collection("users")
    .find({ role: "pro", ...zoneMatch })
    .toArray();

  const paymentQ = {
    payment_type: "initial",
    verification_status: "verified",
  };
  if (!isSuper)
    paymentQ.zone_id = { $in: zoneIds.length ? zoneIds : ["__none__"] };

  const verifiedInitials = await db
    .collection("payments")
    .find(paymentQ)
    .toArray();

  const pendingQ = {
    ...(isSuper
      ? {}
      : { zone_id: { $in: zoneIds.length ? zoneIds : ["__none__"] } }),
    verification_status: "pending",
  };
  const pendingPayments = await db
    .collection("payments")
    .countDocuments(pendingQ);
  const pendingApprovals = await db
    .collection("users")
    .countDocuments({ status: "pending", ...zoneMatch });

  const statuses = leads.map((l) => l.status);
  const count = (s) => statuses.filter((x) => x === s).length;

  return {
    total_pros: proDocs.length,
    active_pros: proDocs.filter((p) => p.status === "active").length,
    total_leads: leads.length,
    not_initiated: count("not_initiated"),
    contacted: count("contacted"),
    interested: count("interested"),
    initial_payments:
      count("initial_payment_done") + count("final_payment_done"),
    final_admissions: count("final_payment_done"),
    lost: count("lost"),
    pending_payments: pendingPayments,
    pending_approvals: pendingApprovals,
    pro_performance: proPerformanceRows(proDocs, leads, zoneNames, instNames),
    institution_performance: institutionValueRows(leads, instNames),
    zone_performance: zoneValueRows(leads, zoneNames),
    monthly: monthlyPoints(leads, verifiedInitials),
    status_distribution: statusDistribution(leads),
  };
}

// --- GET /api/dashboard/admin ------------------------------------------------

router.get(
  "/admin",
  asyncHandler(async (req, res) => {
    const user = requireRole("admin")(await getCurrentUserFromReq(req));
    res.json(await adminAnalytics(user));
  }),
);

// --- GET /api/dashboard/super ------------------------------------------------

router.get(
  "/super",
  asyncHandler(async (req, res) => {
    const user = requireRole("super_admin")(await getCurrentUserFromReq(req));
    const base = await adminAnalytics(user);
    await scopedLeads(user); // parity with Python's double fetch — could be skipped
    const payments = await db.collection("payments").find().toArray();
    const verified = payments.filter(
      (p) => p.verification_status === "verified",
    );
    const pending = payments.filter((p) => p.verification_status === "pending");
    const modeCounts = {};
    for (const p of payments) {
      modeCounts[p.payment_mode] = (modeCounts[p.payment_mode] || 0) + 1;
    }
    const zonesN = await db
      .collection("zones")
      .countDocuments({ is_active: true });
    const instsN = await db
      .collection("institutions")
      .countDocuments({ is_active: true });
    const adminsN = await db
      .collection("users")
      .countDocuments({ role: "admin" });

    const byMode = Object.entries(modeCounts)
      .sort((a, b) => b[1] - a[1])
      .map(([m, c]) => ({ name: PAYMENT_MODE_LABELS[m] || m, count: c }));

    res.json({
      ...base,
      total_institutions: instsN,
      total_zones: zonesN,
      total_admins: adminsN,
      payment_summary: {
        verified_amount:
          Math.round(verified.reduce((s, p) => s + p.amount, 0) * 100) / 100,
        pending_amount:
          Math.round(pending.reduce((s, p) => s + p.amount, 0) * 100) / 100,
        pending_count: pending.length,
        verified_count: verified.length,
        rejected_count: payments.filter(
          (p) => p.verification_status === "rejected",
        ).length,
        by_mode: byMode,
      },
    });
  }),
);

// --- GET /api/dashboard/pro-performance/:pro_id ------------------------------

router.get(
  "/pro-performance/:proId",
  asyncHandler(async (req, res) => {
    const user = requireRole(
      "admin",
      "super_admin",
    )(await getCurrentUserFromReq(req));
    const proId = req.params.proId;

    const target = await db
      .collection("users")
      .findOne({ id: proId, role: "pro" });
    if (!target) throw new HttpError(404, "PRO not found");

    if (
      user.role === "admin" &&
      !zonesOverlap(user.zone_ids, target.zone_ids)
    ) {
      throw new HttpError(404, "PRO not found");
    }

    const leads = await db
      .collection("leads")
      .find({ assigned_pro_id: proId, ...leadScopeFilter(user) })
      .toArray();

    const statuses = leads.map((l) => l.status);
    const initial =
      statuses.filter((s) => s === "initial_payment_done").length +
      statuses.filter((s) => s === "final_payment_done").length;

    const verifiedInitials = await db
      .collection("payments")
      .find({
        assigned_pro_id: proId,
        payment_type: "initial",
        verification_status: "verified",
      })
      .toArray();

    const [todayN, overdueN] = await followupAlerts(proId);
    const recentDocs = [...leads]
      .sort((a, b) => b.created_at - a.created_at)
      .slice(0, 8);

    const outs = await buildUserOuts([cleanDoc({ ...target })]);
    res.json({
      pro: outs[0],
      stats: {
        total_leads: leads.length,
        contacted: statuses.filter((s) => s === "contacted").length,
        interested: statuses.filter((s) => s === "interested").length,
        initial_payments: initial,
        final_admissions: statuses.filter((s) => s === "final_payment_done")
          .length,
        lost: statuses.filter((s) => s === "lost").length,
        conversion_rate: leads.length
          ? Math.round((initial / leads.length) * 1000) / 10
          : 0.0,
        verified_amount:
          Math.round(verifiedInitials.reduce((s, p) => s + p.amount, 0) * 100) /
          100,
        today_followups: todayN,
        overdue_followups: overdueN,
      },
      monthly: monthlyPoints(leads, verifiedInitials),
      status_distribution: statusDistribution(leads),
      recent_leads: await buildLeadOuts(recentDocs),
    });
  }),
);

// --- getCurrentUserFromReq helper -------------------------------------------
// Imported lazily to keep the dependency graph clean; in Express the request
// object doesn't carry a `user`, so we resolve the session here.

const { getCurrentUser } = require("../lib/rbac");

async function getCurrentUserFromReq(req) {
  return getCurrentUser(req);
}

module.exports = { router };
