/**
 * Audit logging and in-app notifications (created by events, read by the bell).
 */

"use strict";

const { randomUUID } = require("crypto");
const { db } = require("./db");
const { nowUtc } = require("./util");

/**
 * @param {string} action
 * @param {object|null} actor
 * @param {string} [entityType]
 * @param {string} [entityId]
 * @param {string} [details]
 * @param {string} [ip]
 */
async function writeAudit(
  action,
  actor,
  entityType = "",
  entityId = "",
  details = "",
  ip = "",
) {
  await db.collection("audit_logs").insertOne({
    id: randomUUID(),
    actor_id: (actor || {}).id || "",
    actor_name: (actor || {}).full_name || "system",
    actor_role: (actor || {}).role || "system",
    action,
    entity_type: entityType,
    entity_id: entityId,
    details,
    ip: ip || "",
    created_at: nowUtc(),
  });
}

/**
 * @param {string} userId
 * @param {string} title
 * @param {string} message
 * @param {string} ntype
 * @param {string} link
 * @param {string|null} dedupeKey
 * @returns {object}
 */
function notificationDoc(userId, title, message, ntype, link, dedupeKey) {
  return {
    id: randomUUID(),
    user_id: userId,
    title,
    message,
    type: ntype,
    link,
    is_read: false,
    dedupe_key: dedupeKey,
    created_at: nowUtc(),
  };
}

/**
 * @param {string} userId
 * @param {string} title
 * @param {string} message
 * @param {string} [ntype]
 * @param {string} [link]
 * @param {string|null} [dedupeKey]
 */
async function notifyUser(
  userId,
  title,
  message,
  ntype = "system",
  link = "",
  dedupeKey = null,
) {
  if (!userId) return;
  const doc = notificationDoc(userId, title, message, ntype, link, dedupeKey);
  if (dedupeKey) {
    // Lazy/deduped notifications (e.g. "follow-up overdue") — one per (user, key).
    await db
      .collection("notifications")
      .updateOne(
        { user_id: userId, dedupe_key: dedupeKey },
        { $setOnInsert: doc },
        { upsert: true },
      );
  } else {
    await db.collection("notifications").insertOne(doc);
  }
}

/**
 * @param {string[]} userIds
 * @param {string} title
 * @param {string} message
 * @param {string} [ntype]
 * @param {string} [link]
 */
async function notifyMany(
  userIds,
  title,
  message,
  ntype = "system",
  link = "",
) {
  userIds = userIds.filter(Boolean);
  if (!userIds.length) return;
  await db
    .collection("notifications")
    .insertMany(
      userIds.map((uid) =>
        notificationDoc(uid, title, message, ntype, link, null),
      ),
    );
}

/**
 * Zone admins (when zone_ids given) plus every active super admin.
 *
 * @param {string[]|null} zoneIds
 * @param {string} title
 * @param {string} message
 * @param {string} [ntype]
 * @param {string} [link]
 * @param {string|null} [excludeUserId]
 */
async function notifyAdminsAndSupers(
  zoneIds,
  title,
  message,
  ntype = "system",
  link = "",
  excludeUserId = null,
) {
  let recipients = [];

  for await (const u of db
    .collection("users")
    .find(
      { role: "super_admin", status: "active" },
      { projection: { id: 1 } },
    )) {
    recipients.push(u.id);
  }

  const adminQ = { role: "admin", status: "active" };
  if (zoneIds && zoneIds.length) {
    adminQ.zone_ids = { $in: zoneIds };
  }
  for await (const u of db
    .collection("users")
    .find(adminQ, { projection: { id: 1 } })) {
    recipients.push(u.id);
  }

  if (excludeUserId) {
    recipients = recipients.filter((r) => r !== excludeUserId);
  }

  await notifyMany(recipients, title, message, ntype, link);
}

module.exports = {
  writeAudit,
  notifyUser,
  notifyMany,
  notifyAdminsAndSupers,
};
