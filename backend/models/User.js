/**
 * User, auth and registration models.
 *
 * Request models become validator functions; response models become JSDoc
 * typedefs.
 */

"use strict";

// --- Constants --------------------------------------------------------------

const DESIGNATIONS = ["pro", "principal", "zonal", "other"];

const SYSTEM_ROLES = ["pro", "admin", "super_admin"];

const USER_STATUSES = [
  "pending",
  "active",
  "suspended",
  "deactivated",
  "rejected",
];

// Roles assignable via the admin "create user" / "update user" endpoints
// (the Python models narrow this to ["admin", "pro"]).
const ASSIGNABLE_ROLES = ["admin", "pro"];

const SETTABLE_STATUSES = ["active", "suspended", "deactivated"];

// --- Generic validator ------------------------------------------------------
// Handles string (min/max/oneOf), boolean, number, and string-array fields.
// Mirrors the Pydantic Field(...) constraints for the request models here.

/**
 * @param {object} data
 * @param {object} spec
 * @returns {string[]} error strings (empty if valid)
 */
function validateFields(data, spec) {
  const errors = [];
  const src = data || {};

  for (const [field, cfg] of Object.entries(spec)) {
    const value = src[field];

    if (value === undefined || value === null) {
      if (cfg.required) errors.push(`${field}: field required`);
      continue;
    }

    if (cfg.type === "string") {
      if (typeof value !== "string") {
        errors.push(`${field}: must be a string`);
        continue;
      }
      if (cfg.min !== undefined && value.length < cfg.min) {
        errors.push(`${field}: must be at least ${cfg.min} characters`);
      }
      if (cfg.max !== undefined && value.length > cfg.max) {
        errors.push(`${field}: must be at most ${cfg.max} characters`);
      }
      if (cfg.oneOf && !cfg.oneOf.includes(value)) {
        errors.push(`${field}: must be one of ${cfg.oneOf.join(", ")}`);
      }
    } else if (cfg.type === "boolean") {
      if (typeof value !== "boolean") {
        errors.push(`${field}: must be a boolean`);
      }
    } else if (cfg.type === "string[]") {
      if (!Array.isArray(value)) {
        errors.push(`${field}: must be an array`);
        continue;
      }
      if (!value.every((v) => typeof v === "string")) {
        errors.push(`${field}: all items must be strings`);
      }
    }
  }
  return errors;
}

// --- Field specs ------------------------------------------------------------

const REGISTER_REQUEST_SPEC = {
  full_name: { type: "string", min: 2, max: 100, required: true },
  phone: { type: "string", min: 7, max: 20, required: true },
  designation: { type: "string", oneOf: DESIGNATIONS, required: true },
  zone_id: { type: "string", min: 1, required: true },
  institution_id: { type: "string", min: 1, required: true },
  username: { type: "string", min: 3, max: 50, required: true },
  password: { type: "string", min: 6, max: 100, required: true },
  confirm_password: { type: "string", min: 6, max: 100, required: true },
};

const LOGIN_REQUEST_SPEC = {
  username: { type: "string", min: 1, max: 50, required: true },
  password: { type: "string", min: 1, max: 100, required: true },
};

const CHANGE_PASSWORD_SPEC = {
  current_password: { type: "string", min: 1, max: 100, required: true },
  new_password: { type: "string", min: 6, max: 100, required: true },
};

const FORGOT_PASSWORD_SPEC = {
  username: { type: "string", min: 1, max: 50, required: true },
};

const PROFILE_UPDATE_SPEC = {
  full_name: { type: "string", min: 2, max: 100, required: true },
  phone: { type: "string", min: 7, max: 20, required: true },
};

const CREATE_USER_SPEC = {
  full_name: { type: "string", min: 2, max: 100, required: true },
  phone: { type: "string", min: 7, max: 20, required: true },
  designation: { type: "string", oneOf: DESIGNATIONS, required: true },
  role: { type: "string", oneOf: ASSIGNABLE_ROLES, required: true },
  username: { type: "string", min: 3, max: 50, required: true },
  password: { type: "string", min: 6, max: 100, required: true },
  zone_ids: { type: "string[]", required: false },
  institution_ids: { type: "string[]", required: false },
};

const UPDATE_USER_SPEC = {
  full_name: { type: "string", min: 2, max: 100, required: false },
  phone: { type: "string", min: 7, max: 20, required: false },
  designation: { type: "string", oneOf: DESIGNATIONS, required: false },
  role: { type: "string", oneOf: ASSIGNABLE_ROLES, required: false },
  zone_ids: { type: "string[]", required: false },
  institution_ids: { type: "string[]", required: false },
};

const REJECT_USER_SPEC = {
  reason: { type: "string", min: 3, max: 300, required: true },
};

const SET_USER_STATUS_SPEC = {
  status: { type: "string", oneOf: SETTABLE_STATUSES, required: true },
};

const RESET_PASSWORD_SPEC = {
  new_password: { type: "string", min: 6, max: 100, required: false },
};

// --- Validators -------------------------------------------------------------
// Each returns { ok, errors, value? }. `value` has defaults applied where the
// Python model declared one (zone_ids/institution_ids default to [], etc.).

/** @param {object} data */
function validateRegisterRequest(data) {
  const errors = validateFields(data, REGISTER_REQUEST_SPEC);
  if (errors.length) return { ok: false, errors };
  return { ok: true, errors: [], value: { ...data } };
}

/** @param {object} data */
function validateLoginRequest(data) {
  const errors = validateFields(data, LOGIN_REQUEST_SPEC);
  if (errors.length) return { ok: false, errors };
  return { ok: true, errors: [], value: { ...data } };
}

/** @param {object} data */
function validateChangePassword(data) {
  const errors = validateFields(data, CHANGE_PASSWORD_SPEC);
  if (errors.length) return { ok: false, errors };
  return { ok: true, errors: [], value: { ...data } };
}

/** @param {object} data */
function validateForgotPassword(data) {
  const errors = validateFields(data, FORGOT_PASSWORD_SPEC);
  if (errors.length) return { ok: false, errors };
  return { ok: true, errors: [], value: { ...data } };
}

/** @param {object} data */
function validateProfileUpdate(data) {
  const errors = validateFields(data, PROFILE_UPDATE_SPEC);
  if (errors.length) return { ok: false, errors };
  return { ok: true, errors: [], value: { ...data } };
}

/** @param {object} data */
function validateCreateUser(data) {
  const errors = validateFields(data, CREATE_USER_SPEC);
  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    errors: [],
    value: {
      ...data,
      zone_ids: data.zone_ids ?? [],
      institution_ids: data.institution_ids ?? [],
    },
  };
}

/** @param {object} data */
function validateUpdateUser(data) {
  const errors = validateFields(data, UPDATE_USER_SPEC);
  if (errors.length) return { ok: false, errors };
  return { ok: true, errors: [], value: { ...data } };
}

/** @param {object} data */
function validateRejectUser(data) {
  const errors = validateFields(data, REJECT_USER_SPEC);
  if (errors.length) return { ok: false, errors };
  return { ok: true, errors: [], value: { ...data } };
}

/** @param {object} data */
function validateSetUserStatus(data) {
  const errors = validateFields(data, SET_USER_STATUS_SPEC);
  if (errors.length) return { ok: false, errors };
  return { ok: true, errors: [], value: { ...data } };
}

/** @param {object} data */
function validateResetPassword(data) {
  const errors = validateFields(data, RESET_PASSWORD_SPEC);
  if (errors.length) return { ok: false, errors };
  return { ok: true, errors: [], value: { ...data } };
}

// --- Response typedefs ------------------------------------------------------

/**
 * @typedef {"pro"|"principal"|"zonal"|"other"} Designation
 * @typedef {"pro"|"admin"|"super_admin"} SystemRole
 * @typedef {"pending"|"active"|"suspended"|"deactivated"|"rejected"} UserStatus
 *
 * @typedef {object} UserSelf
 * @property {string} id
 * @property {string} username
 * @property {string} full_name
 * @property {string} phone
 * @property {string} designation
 * @property {string} role
 * @property {string} status
 * @property {string[]} [zone_ids]
 * @property {string[]} [zone_names]
 * @property {string[]} [institution_ids]
 * @property {string[]} [institution_names]
 * @property {Date} created_at
 * @property {Date|null} [last_login_at]
 *
 * @typedef {UserSelf & {
 *   rejection_reason?: string|null,
 *   lead_count?: number
 * }} UserOut
 *
 * @typedef {object} PagedUsers
 * @property {UserOut[]} items
 * @property {number} total
 * @property {number} page
 * @property {number} page_size
 */

// --- Default factories ------------------------------------------------------
// UserSelf / UserOut carry array defaults; these help routes build fresh
// instances without sharing a mutable array across responses.

function defaultUserSelf() {
  return {
    id: "",
    username: "",
    full_name: "",
    phone: "",
    designation: "",
    role: "",
    status: "",
    zone_ids: [],
    zone_names: [],
    institution_ids: [],
    institution_names: [],
    created_at: new Date(),
    last_login_at: null,
  };
}

function defaultUserOut() {
  return {
    ...defaultUserSelf(),
    rejection_reason: null,
    lead_count: 0,
  };
}

module.exports = {
  DESIGNATIONS,
  SYSTEM_ROLES,
  USER_STATUSES,
  ASSIGNABLE_ROLES,
  SETTABLE_STATUSES,
  REGISTER_REQUEST_SPEC,
  LOGIN_REQUEST_SPEC,
  CHANGE_PASSWORD_SPEC,
  FORGOT_PASSWORD_SPEC,
  PROFILE_UPDATE_SPEC,
  CREATE_USER_SPEC,
  UPDATE_USER_SPEC,
  REJECT_USER_SPEC,
  SET_USER_STATUS_SPEC,
  RESET_PASSWORD_SPEC,
  validateFields,
  validateRegisterRequest,
  validateLoginRequest,
  validateChangePassword,
  validateForgotPassword,
  validateProfileUpdate,
  validateCreateUser,
  validateUpdateUser,
  validateRejectUser,
  validateSetUserStatus,
  validateResetPassword,
  defaultUserSelf,
  defaultUserOut,
};
