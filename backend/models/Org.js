/**
 * Zones and institutions models.
 *
 * Request models (ZoneCreate, ZoneUpdate, InstitutionCreate, InstitutionUpdate)
 * become validator functions. Response models (ZoneOut, InstitutionOut, etc.)
 * become JSDoc typedefs.
 */

"use strict";

// --- Constants --------------------------------------------------------------

const INSTITUTION_TYPES = ["school", "college"];

// --- Field specs ------------------------------------------------------------

const ZONE_CREATE_SPEC = {
  name: { type: "string", min: 2, max: 100, required: true },
  description: { type: "string", max: 300, required: false },
};

const ZONE_UPDATE_SPEC = {
  name: { type: "string", min: 2, max: 100, required: false },
  description: { type: "string", max: 300, required: false },
  is_active: { type: "boolean", required: false },
};

const INSTITUTION_CREATE_SPEC = {
  name: { type: "string", min: 2, max: 150, required: true },
  type: { type: "string", oneOf: INSTITUTION_TYPES, required: true },
  location: { type: "string", min: 2, max: 200, required: true },
  zone_id: { type: "string", min: 1, required: true },
};

const INSTITUTION_UPDATE_SPEC = {
  name: { type: "string", min: 2, max: 150, required: false },
  type: { type: "string", oneOf: INSTITUTION_TYPES, required: false },
  location: { type: "string", min: 2, max: 200, required: false },
  zone_id: { type: "string", required: false },
  is_active: { type: "boolean", required: false },
};

// --- Generic validator ------------------------------------------------------
// Handles string (min/max/oneOf) and boolean fields. Mirrors Pydantic's
// Field(...) constraints for the request models in this file.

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
    }
  }
  return errors;
}

// --- Validators -------------------------------------------------------------

/**
 * @param {object} data
 * @returns {{ok: boolean, errors: string[], value?: object}}
 */
function validateZoneCreate(data) {
  const errors = validateFields(data, ZONE_CREATE_SPEC);
  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    errors: [],
    value: { ...data, description: data.description ?? "" },
  };
}

/**
 * @param {object} data
 */
function validateZoneUpdate(data) {
  const errors = validateFields(data, ZONE_UPDATE_SPEC);
  if (errors.length) return { ok: false, errors };
  return { ok: true, errors: [], value: { ...data } };
}

/**
 * @param {object} data
 */
function validateInstitutionCreate(data) {
  const errors = validateFields(data, INSTITUTION_CREATE_SPEC);
  if (errors.length) return { ok: false, errors };
  return { ok: true, errors: [], value: { ...data } };
}

/**
 * @param {object} data
 */
function validateInstitutionUpdate(data) {
  const errors = validateFields(data, INSTITUTION_UPDATE_SPEC);
  if (errors.length) return { ok: false, errors };
  return { ok: true, errors: [], value: { ...data } };
}

module.exports = {
  INSTITUTION_TYPES,
  ZONE_CREATE_SPEC,
  ZONE_UPDATE_SPEC,
  INSTITUTION_CREATE_SPEC,
  INSTITUTION_UPDATE_SPEC,
  validateFields,
  validateZoneCreate,
  validateZoneUpdate,
  validateInstitutionCreate,
  validateInstitutionUpdate,
};
