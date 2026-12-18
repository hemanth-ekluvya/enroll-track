/**
 * System settings — singleton document with safe defaults.
 */

"use strict";

const { db } = require("./db");

const DEFAULTS = {
  id: "global",
  org_name: "Educare Group of Institutions",
  payment_verification_required: true,
  registration_open: true,
};

/**
 * Fetch the singleton settings document, merged over defaults.
 *
 * @returns {Promise<object>}
 */
async function getSettings() {
  const doc = await db.collection("settings").findOne({ id: "global" });
  return { ...DEFAULTS, ...(doc || {}) };
}

module.exports = { DEFAULTS, getSettings };
