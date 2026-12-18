/**
 * Shared backend helpers: time, phone normalisation, month buckets.
 */

"use strict";

// Re-exported: server-anchored "today".
const { todayIso } = require("./dates");

/**
 * The only clock the backend trusts: current UTC time.
 *
 * @returns {Date}
 */
function nowUtc() {
  return new Date();
}

/**
 * Motor returns naive datetimes from BSON; the Node driver always returns
 * UTC-aware JS Date objects, so this is a no-op pass-through kept for parity.
 *
 * @param {Date} dt
 * @returns {Date}
 */
function asUtc(dt) {
  // JS Dates are always UTC-based internally; nothing to do.
  // (If a caller passes a date-only string or number, coerce to Date.)
  return dt instanceof Date ? dt : new Date(dt);
}

/**
 * Normalised phone for duplicate detection: last 10 digits.
 *
 * @param {string} phone
 * @returns {string}
 */
function phoneKey(phone) {
  const digits = (phone || "").replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

/**
 * Remove the Mongo `_id` field from a document in place and return it.
 *
 * @param {object} doc
 * @returns {object}
 */
function cleanDoc(doc) {
  delete doc._id;
  return doc;
}

/**
 * @param {Date} dt
 * @returns {string} YYYY-MM
 */
function monthKey(dt) {
  const d = asUtc(dt);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

/**
 * @param {string} key - YYYY-MM
 * @returns {string} e.g. "Jan 2024"
 */
function monthLabel(key) {
  const [y, m] = key.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1, 1));
  const month = d.toLocaleString("en-US", { month: "short", timeZone: "UTC" });
  return `${month} ${y}`;
}

/**
 * Last N month keys, oldest first.
 *
 * @param {number} [n=6]
 * @returns {string[]}
 */
function lastNMonthKeys(n = 6) {
  const now = nowUtc();
  const keys = [];
  let y = now.getUTCFullYear();
  let m = now.getUTCMonth() + 1; // 1-based
  for (let i = 0; i < n; i++) {
    keys.push(`${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}`);
    m -= 1;
    if (m === 0) {
      m = 12;
      y -= 1;
    }
  }
  return keys.reverse();
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * @param {string} value
 * @returns {boolean}
 */
function isoDateOk(value) {
  return DATE_RE.test(value || "");
}

module.exports = {
  todayIso,
  nowUtc,
  asUtc,
  phoneKey,
  cleanDoc,
  monthKey,
  monthLabel,
  lastNMonthKeys,
  isoDateOk,
  DATE_RE,
};
