/**
 * User management: listing with scoping, create/edit (super), approvals,
 * account status changes, secure password reset, PRO performance lookups.
 *
 * Express port of routers/users.py.
 */

"use strict";

const crypto = require("crypto");
const express = require("express");

const { db } = require("../lib/db");
const { notifyUser, writeAudit } = require("../lib/events");
const {
  adminCanSeeUser,
  requireRole,
  getCurrentUser,
  leadScopeFilter,
  HttpError,
} = require("../lib/rbac");
const { generateTempPassword, hashPassword } = require("../lib/security");
const { cleanDoc, nowUtc } = require("../lib/util");
const {
  validateCreateUser,
  validateUpdateUser,
  validateRejectUser,
  validateSetUserStatus,
  validateResetPassword,
} = require("../models/User");

const router = express.Router();

/** Wraps an async handler so rejected promises reach the Express error middleware. */
function asyncHandler(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

// --- build_user_outs --------------------------------------------------------

/**
 * @param {object[]} docs
 * @param {Record<string, number>} [leadCounts]
 * @returns {Promise<object[]>}
 */
async function buildUserOuts(docs, leadCounts = {}) {
  const zoneIds = [...new Set(docs.flatMap((d) => d.zone_ids || []))].sort();
  const instIds = [
    ...new Set(docs.flatMap((d) => d.institution_ids || [])),
  ].sort();

  const [zonesArr, instsArr] = await Promise.all([
    zoneIds.length
      ? db
          .collection("zones")
          .find({ id: { $in: zoneIds } })
          .toArray()
      : [],
    instIds.length
      ? db
          .collection("institutions")
          .find({ id: { $in: instIds } })
          .toArray()
      : [],
  ]);
  const zones = Object.fromEntries(zonesArr.map((z) => [z.id, z.name]));
  const insts = Object.fromEntries(instsArr.map((i) => [i.id, i.name]));
  const counts = leadCounts || {};

  const outs = [];
  for (const raw of docs) {
    const d = cleanDoc({ ...raw });
    const zids = d.zone_ids || [];
    const iids = d.institution_ids || [];
    outs.push({
      id: d.id,
      username: d.username,
      full_name: d.full_name || "",
      phone: d.phone || "",
      designation: d.designation || "other",
      role: d.role,
      status: d.status,
      zone_ids: zids,
      zone_names: zids.filter((z) => z in zones).map((z) => zones[z]),
      institution_ids: iids,
      institution_names: iids.filter((i) => i in insts).map((i) => insts[i]),
      created_at: d.created_at || nowUtc(),
      last_login_at: d.last_login_at || null,
      rejection_reason: d.rejection_reason ?? null,
      lead_count: counts[d.id] || 0,
    });
  }
  return outs;
}

// --- lead_counts_for --------------------------------------------------------

/**
 * @param {string[]} proIds
 * @param {object} scope
 * @returns {Promise<Record<string, number>>}
 */
async function leadCountsFor(proIds, scope) {
  if (!proIds.length) return {};
  const pipeline = [
    { $match: { $and: [{ assigned_pro_id: { $in: proIds } }, scope] } },
    { $group: { _id: "$assigned_pro_id", count: { $sum: 1 } } },
  ];
  const rows = await db.collection("leads").aggregate(pipeline).toArray();
  return Object.fromEntries(rows.map((r) => [r._id, r.count]));
}

function leadScopeOf(user) {
  return leadScopeFilter(user);
}

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// --- GET /api/users ----------------------------------------------------------

router.get(
  "",
  asyncHandler(async (req, res) => {
    const user = requireRole("admin", "super_admin")(await getCurrentUser(req));

    let page = parseInt(req.query.page, 10) || 1;
    let pageSize = parseInt(req.query.page_size, 10) || 20;
    page = Math.max(1, page);
    pageSize = Math.min(100, Math.max(1, pageSize));

    const role = req.query.role || null;
    const status = req.query.status || null;
    const search = req.query.search || "";

    const q = {};
    if (user.role === "admin") {
      // An admin sees PROs inside their assigned zones only — never other admins.
      q.role = "pro";
      const zones =
        user.zone_ids && user.zone_ids.length ? user.zone_ids : ["__none__"];
      q.zone_ids = { $in: zones };
    } else if (role) {
      q.role = role;
    }
    if (status) q.status = status;
    if (search.trim()) {
      const rx = { $regex: escapeRegex(search.trim()), $options: "i" };
      q.$or = [{ full_name: rx }, { username: rx }, { phone: rx }];
    }

    const total = await db.collection("users").countDocuments(q);
    const docs = await db
      .collection("users")
      .find(q)
      .sort({ created_at: -1 })
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .toArray();

    const proIds = docs.filter((d) => d.role === "pro").map((d) => d.id);
    const counts = await leadCountsFor(proIds, leadScopeOf(user));

    res.json({
      items: await buildUserOuts(docs, counts),
      total,
      page,
      page_size: pageSize,
    });
  }),
);

// --- POST /api/users ---------------------------------------------------------

router.post(
  "",
  asyncHandler(async (req, res) => {
    const actor = requireRole("super_admin")(await getCurrentUser(req));
    const parsed = validateCreateUser(req.body);
    if (!parsed.ok) {
      throw new HttpError(422, parsed.errors.join("; "));
    }
    const input = parsed.value;

    const username = input.username.trim();
    if (
      await db
        .collection("users")
        .findOne({ username_lc: username.toLowerCase() })
    ) {
      throw new HttpError(409, "This username is already taken.");
    }

    // Dedupe while preserving order (Python's dict.fromkeys)
    const zoneIds = [...new Set(input.zone_ids || [])];
    const instIds = [...new Set(input.institution_ids || [])];

    if (
      zoneIds.length &&
      (await db
        .collection("zones")
        .countDocuments({ id: { $in: zoneIds } })) !== zoneIds.length
    ) {
      throw new HttpError(400, "One or more selected zones do not exist.");
    }
    if (
      instIds.length &&
      (await db
        .collection("institutions")
        .countDocuments({ id: { $in: instIds } })) !== instIds.length
    ) {
      throw new HttpError(
        400,
        "One or more selected institutions do not exist.",
      );
    }

    const doc = {
      id: crypto.randomUUID(),
      username,
      username_lc: username.toLowerCase(),
      full_name: input.full_name.trim(),
      phone: input.phone.trim(),
      designation: input.designation,
      role: input.role,
      status: "active",
      zone_ids: zoneIds,
      institution_ids: instIds,
      password_hash: await hashPassword(input.password),
      rejection_reason: null,
      created_at: nowUtc(),
      created_by_id: actor.id,
      approved_by_id: null,
      approved_by_name: null,
      approved_at: null,
      last_login_at: null,
    };
    await db.collection("users").insertOne(doc);

    await writeAudit(
      "create_user",
      actor,
      "user",
      doc.id,
      `Created ${input.role} account '${username}' for ${doc.full_name}`,
    );
    await notifyUser(
      doc.id,
      "Welcome to AMS",
      `Your ${input.role.toUpperCase()} account has been created. Sign in with the credentials shared by your administrator.`,
      "account",
      "/login",
    );

    const [out] = await buildUserOuts([doc]);
    res.status(201).json(out);
  }),
);

// --- GET /api/users/:user_id ------------------------------------------------

router.get(
  "/:userId",
  asyncHandler(async (req, res) => {
    const actor = requireRole(
      "admin",
      "super_admin",
    )(await getCurrentUser(req));
    const userId = req.params.userId;
    const target = await db.collection("users").findOne({ id: userId });
    if (!target) throw new HttpError(404, "User not found");

    if (actor.role === "admin" && !adminCanSeeUser(actor, target)) {
      throw new HttpError(404, "User not found");
    }

    const counts =
      target.role === "pro"
        ? await leadCountsFor([userId], leadScopeOf(actor))
        : {};
    const [out] = await buildUserOuts([target], counts);
    res.json(out);
  }),
);

// --- PATCH /api/users/:user_id ----------------------------------------------

router.patch(
  "/:userId",
  asyncHandler(async (req, res) => {
    const actor = requireRole("super_admin")(await getCurrentUser(req));
    const userId = req.params.userId;

    const target = await db.collection("users").findOne({ id: userId });
    if (!target) throw new HttpError(404, "User not found");

    if (target.role === "super_admin" && target.id !== actor.id) {
      throw new HttpError(
        403,
        "Super Admin accounts cannot be edited by other accounts.",
      );
    }

    const parsed = validateUpdateUser(req.body);
    if (!parsed.ok) {
      throw new HttpError(422, parsed.errors.join("; "));
    }
    const input = parsed.value;
    const data = req.body || {};

    if (
      data.role !== undefined &&
      data.role !== null &&
      target.id === actor.id &&
      input.role !== target.role
    ) {
      throw new HttpError(400, "You cannot change your own role.");
    }

    const updates = {};
    if (data.full_name !== undefined && data.full_name !== null) {
      updates.full_name = input.full_name.trim();
    }
    if (data.phone !== undefined && data.phone !== null) {
      updates.phone = input.phone.trim();
    }
    if (data.designation !== undefined && data.designation !== null) {
      updates.designation = input.designation;
    }
    if (data.role !== undefined && data.role !== null) {
      updates.role = input.role;
    }
    if (data.zone_ids !== undefined && data.zone_ids !== null) {
      updates.zone_ids = [...new Set(input.zone_ids)];
    }
    if (data.institution_ids !== undefined && data.institution_ids !== null) {
      updates.institution_ids = [...new Set(input.institution_ids)];
    }

    if (Object.keys(updates).length > 0) {
      await db.collection("users").updateOne({ id: userId }, { $set: updates });
      await writeAudit(
        "update_user",
        actor,
        "user",
        userId,
        `Updated account '${target.username}': ${Object.keys(updates).join(", ")}`,
      );
    }

    const fresh = await db.collection("users").findOne({ id: userId });
    const [out] = await buildUserOuts([fresh]);
    res.json(out);
  }),
);

// --- POST /api/users/:user_id/approve ---------------------------------------

router.post(
  "/:userId/approve",
  asyncHandler(async (req, res) => {
    const actor = requireRole(
      "admin",
      "super_admin",
    )(await getCurrentUser(req));
    const userId = req.params.userId;

    const target = await db.collection("users").findOne({ id: userId });
    if (!target) throw new HttpError(404, "User not found");
    if (target.status !== "pending") {
      throw new HttpError(400, "This account is not pending approval.");
    }
    if (actor.role === "admin" && !adminCanSeeUser(actor, target)) {
      throw new HttpError(
        403,
        "You can only approve PRO registrations from your assigned zone.",
      );
    }

    await db.collection("users").updateOne(
      { id: userId },
      {
        $set: {
          status: "active",
          approved_by_id: actor.id,
          approved_by_name: actor.full_name,
          approved_at: nowUtc(),
        },
      },
    );
    await writeAudit(
      "approve_user",
      actor,
      "user",
      userId,
      `Approved registration of ${target.full_name} (${target.username})`,
    );
    await notifyUser(
      userId,
      "Account approved",
      `Welcome aboard, ${target.full_name}! Your account has been approved. You can now sign in.`,
      "approval",
      "/login",
    );

    res.json({ message: `${target.full_name}'s account has been approved.` });
  }),
);

// --- POST /api/users/:user_id/reject ----------------------------------------

router.post(
  "/:userId/reject",
  asyncHandler(async (req, res) => {
    const actor = requireRole(
      "admin",
      "super_admin",
    )(await getCurrentUser(req));
    const parsed = validateRejectUser(req.body);
    if (!parsed.ok) {
      throw new HttpError(422, parsed.errors.join("; "));
    }
    const input = parsed.value;
    const userId = req.params.userId;

    const target = await db.collection("users").findOne({ id: userId });
    if (!target) throw new HttpError(404, "User not found");
    if (target.status !== "pending") {
      throw new HttpError(400, "This account is not pending approval.");
    }
    if (actor.role === "admin" && !adminCanSeeUser(actor, target)) {
      throw new HttpError(
        403,
        "You can only review PRO registrations from your assigned zone.",
      );
    }

    const reason = input.reason.trim();
    await db.collection("users").updateOne(
      { id: userId },
      {
        $set: {
          status: "rejected",
          rejection_reason: reason,
          approved_by_id: actor.id,
          approved_by_name: actor.full_name,
          approved_at: nowUtc(),
        },
      },
    );
    await writeAudit(
      "reject_user",
      actor,
      "user",
      userId,
      `Rejected registration of ${target.full_name}: ${reason}`,
    );
    await notifyUser(
      userId,
      "Registration rejected",
      `Your registration was rejected: ${reason}`,
      "rejection",
    );

    res.json({ message: "Registration rejected." });
  }),
);

// --- POST /api/users/:user_id/status ----------------------------------------

router.post(
  "/:userId/status",
  asyncHandler(async (req, res) => {
    const actor = requireRole("super_admin")(await getCurrentUser(req));
    const parsed = validateSetUserStatus(req.body);
    if (!parsed.ok) {
      throw new HttpError(422, parsed.errors.join("; "));
    }
    const input = parsed.value;
    const userId = req.params.userId;

    const target = await db.collection("users").findOne({ id: userId });
    if (!target) throw new HttpError(404, "User not found");
    if (target.role === "super_admin") {
      throw new HttpError(
        403,
        "Super Admin accounts cannot be deactivated or suspended.",
      );
    }
    if (target.id === actor.id) {
      throw new HttpError(400, "You cannot change your own account status.");
    }

    await db
      .collection("users")
      .updateOne({ id: userId }, { $set: { status: input.status } });

    const labels = {
      active: "activated",
      suspended: "suspended",
      deactivated: "deactivated",
    };
    const label = labels[input.status];
    await writeAudit(
      "user_status_change",
      actor,
      "user",
      userId,
      `${target.full_name} (${target.username}) ${label}`,
    );
    await notifyUser(
      userId,
      `Account ${label}`,
      `Your account has been ${label} by a Super Admin.`,
      "account",
    );

    res.json({ message: `Account ${label}.` });
  }),
);

// --- POST /api/users/:user_id/reset-password --------------------------------

router.post(
  "/:userId/reset-password",
  asyncHandler(async (req, res) => {
    const actor = requireRole("super_admin")(await getCurrentUser(req));
    const parsed = validateResetPassword(req.body);
    if (!parsed.ok) {
      throw new HttpError(422, parsed.errors.join("; "));
    }
    const input = parsed.value;
    const userId = req.params.userId;

    const target = await db.collection("users").findOne({ id: userId });
    if (!target) throw new HttpError(404, "User not found");

    const temp = input.new_password || generateTempPassword();
    await db
      .collection("users")
      .updateOne(
        { id: userId },
        { $set: { password_hash: await hashPassword(temp) } },
      );
    await writeAudit(
      "reset_password",
      actor,
      "user",
      userId,
      `Password reset for ${target.full_name} (${target.username}) by a Super Admin`,
    );
    await notifyUser(
      userId,
      "Password reset",
      "Your password was reset by a Super Admin. Use the temporary password shared with you and change it after signing in.",
      "security",
    );

    res.json({
      message:
        "Password reset. Share the temporary password with the user — it is shown only once.",
      temporary_password: temp,
    });
  }),
);

module.exports = { router, buildUserOuts };
