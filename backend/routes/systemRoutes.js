/**
 * In-app notifications, audit logs (super admin) and system settings (super admin).
 *
 * Express port of routers/system.py. The router has no prefix — the paths
 * below live under /api via the server's mounting. It's mounted at the
 * /api root by the server port (`apiRouter.use("/", routers.system.router)`).
 */

"use strict";

const express = require("express");

const { db } = require("../lib/db");
const { writeAudit } = require("../lib/events");
const { getCurrentUser, requireRole, HttpError } = require("../lib/rbac");
const { DEFAULTS, getSettings } = require("../lib/settings");
const { cleanDoc } = require("../lib/util");
const { validateSettingsUpdate } = require("../models/Misc");
const { generateDueNotifications } = require("./followupRoutes");

const router = express.Router();

/** Wraps an async handler so rejected promises reach the Express error middleware. */
function asyncHandler(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

// --- GET /api/notifications --------------------------------------------------

router.get(
  "/notifications",
  asyncHandler(async (req, res) => {
    const user = await getCurrentUser(req);
    await generateDueNotifications(user);

    const docs = await db
      .collection("notifications")
      .find({ user_id: user.id })
      .sort({ created_at: -1 })
      .limit(30)
      .toArray();
    const unread = await db
      .collection("notifications")
      .countDocuments({ user_id: user.id, is_read: false });

    res.json({
      items: docs.map((d) => cleanDoc({ ...d })),
      unread_count: unread,
    });
  }),
);

// --- POST /api/notifications/:notification_id/read --------------------------

router.post(
  "/notifications/:notificationId/read",
  asyncHandler(async (req, res) => {
    const user = await getCurrentUser(req);
    const notificationId = req.params.notificationId;

    const result = await db
      .collection("notifications")
      .updateOne(
        { id: notificationId, user_id: user.id },
        { $set: { is_read: true } },
      );
    if (result.matchedCount === 0) {
      throw new HttpError(404, "Notification not found");
    }
    res.json({ message: "ok" });
  }),
);

// --- POST /api/notifications/read-all ---------------------------------------

router.post(
  "/notifications/read-all",
  asyncHandler(async (req, res) => {
    const user = await getCurrentUser(req);
    await db
      .collection("notifications")
      .updateMany(
        { user_id: user.id, is_read: false },
        { $set: { is_read: true } },
      );
    res.json({ message: "ok" });
  }),
);

// --- GET /api/audit-logs -----------------------------------------------------

router.get(
  "/audit-logs",
  asyncHandler(async (req, res) => {
    const user = requireRole("super_admin")(await getCurrentUser(req));

    let page = parseInt(req.query.page, 10) || 1;
    let pageSize = parseInt(req.query.page_size, 10) || 25;
    page = Math.max(1, page);
    pageSize = Math.min(100, Math.max(1, pageSize));

    const action = req.query.action || "";
    const search = req.query.search || "";

    const q = {};
    if (action) q.action = action;
    if (search.trim()) {
      const rx = { $regex: escapeRegex(search.trim()), $options: "i" };
      q.$or = [{ actor_name: rx }, { details: rx }, { action: rx }];
    }

    const total = await db.collection("audit_logs").countDocuments(q);
    const docs = await db
      .collection("audit_logs")
      .find(q)
      .sort({ created_at: -1 })
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .toArray();

    res.json({
      items: docs.map((d) => cleanDoc({ ...d })),
      total,
      page,
      page_size: pageSize,
    });
  }),
);

// --- GET /api/settings -------------------------------------------------------

function settingsPayload(s) {
  return {
    org_name: s.org_name,
    payment_verification_required: s.payment_verification_required,
    registration_open: s.registration_open,
  };
}

router.get(
  "/settings",
  asyncHandler(async (req, res) => {
    const user = requireRole("super_admin")(await getCurrentUser(req));
    const s = await getSettings();
    res.json(settingsPayload(s));
  }),
);

// --- PATCH /api/settings -----------------------------------------------------

router.patch(
  "/settings",
  asyncHandler(async (req, res) => {
    const user = requireRole("super_admin")(await getCurrentUser(req));
    const parsed = validateSettingsUpdate(req.body);
    if (!parsed.ok) {
      throw new HttpError(422, parsed.errors.join("; "));
    }

    // `exclude_none=True` semantics: drop fields whose value is null/undefined.
    const updates = {};
    const src = req.body || {};
    for (const key of [
      "org_name",
      "payment_verification_required",
      "registration_open",
    ]) {
      if (src[key] !== undefined && src[key] !== null) {
        updates[key] = src[key];
      }
    }

    if (Object.keys(updates).length > 0) {
      await db.collection("settings").updateOne(
        { id: "global" },
        {
          $set: updates,
          $setOnInsert: { id: "global" },
        },
        { upsert: true },
      );
      const pairs = Object.entries(updates)
        .map(([k, v]) => `${k}=${v}`)
        .join(", ");
      await writeAudit(
        "update_settings",
        user,
        "settings",
        "global",
        `System settings changed: ${pairs}`,
      );
    }

    const s = await getSettings();
    void DEFAULTS; // parity marker; DEFAULTS is used inside getSettings
    res.json(settingsPayload(s));
  }),
);

// --- escapeRegex -------------------------------------------------------------

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

module.exports = { router };
