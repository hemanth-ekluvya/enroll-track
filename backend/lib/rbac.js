/**
 * Role-based access control: session principal, role gates, lead scoping.
 *
 * Scoping model (single organisation, zones as the scope unit):
 *   super_admin -> everything
 *   admin       -> leads/users/follow-ups/payments inside their assigned zones
 *   pro         -> only the leads assigned to them
 * Out-of-scope ids raise 404 (never 403) so existence does not leak; actions a role
 * may not take raise 403.
 */

"use strict";

const { db } = require("./db");
const { SESSION_COOKIE, decodeSessionToken } = require("./security");

/**
 * Thrown by auth/scope helpers. Catch in your framework's error handler and
 * turn into an HTTP response with `{ status, detail }`.
 */
class HttpError extends Error {
  constructor(status, detail) {
    super(detail);
    this.name = "HttpError";
    this.status = status;
    this.detail = detail;
  }
}

/**
 * Reads the session cookie, verifies the token, loads the user.
 *
 * @param {object} request - e.g. Express `req`, or `{ cookies }` shaped object.
 *   Expects `request.cookies?.[SESSION_COOKIE]`.
 * @returns {Promise<object>} the user document (without `_id`)
 */
async function getCurrentUser(request) {
  const token = request?.cookies?.[SESSION_COOKIE];
  if (!token) {
    throw new HttpError(401, "Not authenticated");
  }
  const payload = decodeSessionToken(token);
  if (!payload) {
    throw new HttpError(401, "Session expired. Please sign in again.");
  }
  const user = await db.collection("users").findOne({ id: payload.sub });
  if (!user || user.status !== "active") {
    throw new HttpError(401, "Account is not active");
  }
  delete user._id;
  return user;
}

/**
 * Returns a guard function that requires the user's role to be in `roles`.
 *
 * @param {...string} roles
 * @returns {(user: object) => object}
 */
function requireRole(...roles) {
  return function checker(user) {
    if (!roles.includes(user.role)) {
      throw new HttpError(
        403,
        "You do not have permission to perform this action",
      );
    }
    return user;
  };
}

/**
 * The single source of lead visibility — injected as stage 0 of every lead query.
 *
 * @param {object} user
 * @returns {object} Mongo filter
 */
function leadScopeFilter(user) {
  if (user.role === "super_admin") {
    return {};
  }
  if (user.role === "admin") {
    const zones =
      user.zone_ids && user.zone_ids.length ? user.zone_ids : ["__none__"];
    return { zone_id: { $in: zones } };
  }
  return { assigned_pro_id: user.id };
}

/**
 * Object-level check for a lead fetched by a client-supplied id.
 *
 * @param {object} user
 * @param {object} lead
 */
function ensureLeadVisible(user, lead) {
  const f = leadScopeFilter(user);
  if (!f || Object.keys(f).length === 0) {
    return;
  }
  if ("assigned_pro_id" in f) {
    if (lead.assigned_pro_id !== user.id) {
      throw new HttpError(404, "Lead not found");
    }
  } else {
    const zones = user.zone_ids || [];
    if (!zones.includes(lead.zone_id)) {
      throw new HttpError(404, "Lead not found");
    }
  }
}

/**
 * @param {string[]|null|undefined} a
 * @param {string[]|null|undefined} b
 * @returns {boolean}
 */
function zonesOverlap(a, b) {
  const setA = new Set(a || []);
  for (const z of b || []) {
    if (setA.has(z)) return true;
  }
  return false;
}

/**
 * An admin sees PROs whose zone assignment intersects their own.
 *
 * @param {object} admin
 * @param {object} target
 * @returns {boolean}
 */
function adminCanSeeUser(admin, target) {
  return target.role === "pro" && zonesOverlap(admin.zone_ids, target.zone_ids);
}

/**
 * Fetch a lead by id and enforce visibility.
 *
 * @param {object} user
 * @param {string} leadId
 * @returns {Promise<object>}
 */
async function getScopedLead(user, leadId) {
  const lead = await db.collection("leads").findOne({ id: leadId });
  if (!lead) {
    throw new HttpError(404, "Lead not found");
  }
  ensureLeadVisible(user, lead);
  delete lead._id;
  return lead;
}

module.exports = {
  HttpError,
  getCurrentUser,
  requireRole,
  leadScopeFilter,
  ensureLeadVisible,
  zonesOverlap,
  adminCanSeeUser,
  getScopedLead,
};
