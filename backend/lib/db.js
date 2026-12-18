/**
 * Shared Mongo handle — import `client`/`db` from here (server.js, routers, seed.js).
 */

"use strict";

const path = require("path");
const { MongoClient } = require("mongodb");
require("dotenv").config({ path: path.resolve(__dirname, "..", ".env") });

const mongoUrl = process.env.MONGO_URL || process.env.MONGO_URI;
if (!mongoUrl) throw new Error("Missing required env var: MONGO_URL (or MONGO_URI)");

const dbName = process.env.DB_NAME;
if (!dbName) throw new Error("Missing required env var: DB_NAME");

// tz_aware=True equivalent: the Node driver returns BSON Date as JS Date (always UTC-aware).
// To get timezone-aware strings/objects, convert at the boundary (e.g. with Intl or a tz lib).
const client = new MongoClient(mongoUrl);
const db = client.db(dbName);

const logger = console;

/**
 * One entry per collection: every field a route filters, sorts, or dedupes on.
 * Applied by ensureIndexes() at startup.
 *
 * Note: JS object key order is insertion order for string keys, so iteration
 * order matches the Python dict.
 */
const INDEXES = {
  users: [
    { key: { id: 1 }, name: "id", unique: true },
    { key: { username_lc: 1 }, name: "username_lc", unique: true },
    { key: { role: 1, status: 1 }, name: "role_status" },
    { key: { zone_ids: 1 }, name: "zone_ids" },
  ],
  zones: [
    { key: { id: 1 }, name: "id", unique: true },
    { key: { name_lower: 1 }, name: "name_lower", unique: true },
  ],
  institutions: [
    { key: { id: 1 }, name: "id", unique: true },
    { key: { name_lower: 1 }, name: "name_lower", unique: true },
    { key: { zone_id: 1 }, name: "zone_id" },
  ],
  leads: [
    { key: { id: 1 }, name: "id", unique: true },
    { key: { assigned_pro_id: 1, created_at: -1 }, name: "pro_created" },
    { key: { zone_id: 1, created_at: -1 }, name: "zone_created" },
    { key: { status: 1 }, name: "status" },
    {
      key: { student_phone_key: 1, institution_id: 1, academic_year: 1 },
      name: "dup_check",
    },
  ],
  lead_status_history: [
    { key: { lead_id: 1, created_at: 1 }, name: "lead_created" },
  ],
  follow_ups: [
    { key: { id: 1 }, name: "id", unique: true },
    { key: { lead_id: 1 }, name: "lead_id" },
    {
      key: { pro_id: 1, status: 1, followup_date: 1 },
      name: "pro_status_date",
    },
    {
      key: { zone_id: 1, status: 1, followup_date: 1 },
      name: "zone_status_date",
    },
  ],
  payments: [
    { key: { id: 1 }, name: "id", unique: true },
    { key: { lead_id: 1, payment_type: 1 }, name: "lead_type" },
    { key: { zone_id: 1, verification_status: 1 }, name: "zone_verif" },
    { key: { assigned_pro_id: 1 }, name: "pro" },
  ],
  notifications: [
    { key: { user_id: 1, created_at: -1 }, name: "user_created" },
    {
      key: { user_id: 1, dedupe_key: 1 },
      name: "user_dedupe",
      unique: true,
      partialFilterExpression: { dedupe_key: { $type: "string" } },
    },
  ],
  audit_logs: [{ key: { created_at: -1 }, name: "created_desc" }],
  attendance: [
    { key: { id: 1 }, name: "id", unique: true },
    { key: { pro_id: 1, check_in_at: -1 }, name: "pro_checkin" },
    { key: { zone_ids: 1, check_in_at: -1 }, name: "zone_checkin" },
    { key: { status: 1 }, name: "status" },
    // At most one open session per PRO; makes concurrent check-ins fail with 11000 instead of duplicating.
    {
      key: { pro_id: 1 },
      name: "one_live_per_pro",
      unique: true,
      partialFilterExpression: { status: "live" },
    },
  ],
  geocodes: [{ key: { q: 1 }, name: "q", unique: true }],
};

async function ensureIndexes() {
  for (const [collection, models] of Object.entries(INDEXES)) {
    for (const model of models) {
      try {
        // createIndexes accepts an array; one at a time so a bad spec skips only itself.
        await db.collection(collection).createIndexes([model]);
      } catch (exc) {
        // Never block boot on an index; the log line names what to fix.
        logger.error("ensureIndexes(%s.%s): %s", collection, model.name, exc);
      }
    }
  }
}

module.exports = { client, db, ensureIndexes, INDEXES };
