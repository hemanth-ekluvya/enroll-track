/**
 * Student lead models: creation, update, status tracking, history.
 *
 * Pydantic models are replaced by:
 *   - JSDoc `@typedef`s (for editor/IDE hints)
 *   - plain validator functions (for request payloads, which is where Pydantic
 *     did the real work — FastAPI validated bodies automatically)
 *   - plain constants for the Literal/Enum values
 *
 * Response shapes (`LeadOut`, `StatusHistoryOut`, etc.) are just JS objects;
 * the typedefs document their fields but nothing enforces them at runtime,
 * same as returning a Pydantic model from a FastAPI route.
 */

"use strict";

// --- Constants --------------------------------------------------------------

const LEAD_STATUSES = [
  "not_initiated",
  "contacted",
  "interested",
  "initial_payment_done",
  "final_payment_done",
  "lost",
];

const LEAD_SOURCES = [
  "walk_in",
  "phone_call",
  "website",
  "social_media",
  "reference",
  "school_campaign",
  "other",
];

const CONTACT_METHODS = [
  "phone_call",
  "whatsapp",
  "email",
  "in_person",
  "sms",
  "other",
];

const PAYMENT_STAGE_STATUSES = ["none", "pending", "verified", "rejected"];

const STAGE_ORDER = [
  "not_initiated",
  "contacted",
  "interested",
  "initial_payment_done",
  "final_payment_done",
];

const STAGE_INDEX = Object.fromEntries(STAGE_ORDER.map((s, i) => [s, i]));

const STATUS_LABELS = {
  not_initiated: "Not Initiated",
  contacted: "Contacted",
  interested: "Interested",
  initial_payment_done: "Initial Payment Done",
  final_payment_done: "Final Payment Done",
  lost: "Lost / Not Interested",
};

// --- Validation helper ------------------------------------------------------

/**
 * Minimal Pydantic-ish validator. Returns an array of error strings (empty if OK).
 *
 * Each field spec supports: { type: "string", min, max, default, optional, oneOf }
 *
 * @param {object} data
 * @param {object} spec
 * @returns {string[]}
 */
function validateFields(data, spec) {
  const errors = [];
  for (const [field, cfg] of Object.entries(spec)) {
    const value = data[field];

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
    }
  }
  return errors;
}

// --- Field specs (the Pydantic Field(...) constraints) ----------------------

const LEAD_CREATE_SPEC = {
  student_name: { type: "string", min: 2, max: 100, required: true },
  student_phone: { type: "string", min: 7, max: 20, required: true },
  parent_name: { type: "string", min: 2, max: 100, required: true },
  parent_phone: { type: "string", min: 7, max: 20, required: true },
  student_location: { type: "string", min: 2, max: 200, required: true },
  interested_class: { type: "string", min: 1, max: 100, required: true },
  academic_year: { type: "string", min: 4, max: 20, required: true },
  institution_id: { type: "string", min: 1, required: true },
  lead_source: { type: "string", oneOf: LEAD_SOURCES, required: true },
  enquiry_date: { type: "string", required: false },
  remarks: { type: "string", max: 1000, required: false },
};

const LEAD_UPDATE_SPEC = {
  student_name: { type: "string", min: 2, max: 100, required: false },
  student_phone: { type: "string", min: 7, max: 20, required: false },
  parent_name: { type: "string", min: 2, max: 100, required: false },
  parent_phone: { type: "string", min: 7, max: 20, required: false },
  student_location: { type: "string", min: 2, max: 200, required: false },
  interested_class: { type: "string", min: 1, max: 100, required: false },
  academic_year: { type: "string", min: 4, max: 20, required: false },
  institution_id: { type: "string", required: false },
  lead_source: { type: "string", oneOf: LEAD_SOURCES, required: false },
  enquiry_date: { type: "string", required: false },
  remarks: { type: "string", max: 1000, required: false },
};

const STATUS_UPDATE_SPEC = {
  new_status: { type: "string", oneOf: LEAD_STATUSES, required: true },
  remark: { type: "string", max: 500, required: false },
};

const FOLLOWUP_CREATE_SPEC = {
  note: { type: "string", min: 1, max: 1000, required: true },
  followup_date: { type: "string", min: 10, max: 10, required: true },
  contact_method: { type: "string", oneOf: CONTACT_METHODS, required: true },
  complete_now: { type: "string", required: false }, // boolean — validated separately
};

const FOLLOWUP_COMPLETE_SPEC = {
  note: { type: "string", max: 500, required: false },
};

// --- Validators (the analogue of Pydantic's automatic body parsing) ---------

/**
 * Validate a LeadCreate payload. Returns `{ ok, errors, value }`.
 * `value` has defaults applied (remarks → "").
 *
 * @param {object} data
 */
function validateLeadCreate(data) {
  const errors = validateFields(data || {}, LEAD_CREATE_SPEC);
  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    errors: [],
    value: {
      ...data,
      remarks: data.remarks ?? "",
      enquiry_date: data.enquiry_date ?? null,
    },
  };
}

/**
 * Validate a LeadUpdate payload (all fields optional).
 *
 * @param {object} data
 */
function validateLeadUpdate(data) {
  const errors = validateFields(data || {}, LEAD_UPDATE_SPEC);
  if (errors.length) return { ok: false, errors };
  return { ok: true, errors: [], value: { ...data } };
}

/**
 * Validate a StatusUpdateRequest payload.
 *
 * @param {object} data
 */
function validateStatusUpdate(data) {
  const errors = validateFields(data || {}, STATUS_UPDATE_SPEC);
  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    errors: [],
    value: { ...data, remark: data.remark ?? "" },
  };
}

/**
 * Validate a FollowUpCreate payload.
 *
 * @param {object} data
 */
function validateFollowUpCreate(data) {
  const errors = validateFields(data || {}, FOLLOWUP_CREATE_SPEC);
  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    errors: [],
    value: { ...data, complete_now: Boolean(data.complete_now) },
  };
}

/**
 * Validate a FollowUpCompleteRequest payload.
 *
 * @param {object} data
 */
function validateFollowUpComplete(data) {
  const errors = validateFields(data || {}, FOLLOWUP_COMPLETE_SPEC);
  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    errors: [],
    value: { ...data, note: data.note ?? "" },
  };
}

module.exports = {
  LEAD_STATUSES,
  LEAD_SOURCES,
  CONTACT_METHODS,
  PAYMENT_STAGE_STATUSES,
  STAGE_ORDER,
  STAGE_INDEX,
  STATUS_LABELS,
  LEAD_CREATE_SPEC,
  LEAD_UPDATE_SPEC,
  STATUS_UPDATE_SPEC,
  FOLLOWUP_CREATE_SPEC,
  FOLLOWUP_COMPLETE_SPEC,
  validateFields,
  validateLeadCreate,
  validateLeadUpdate,
  validateStatusUpdate,
  validateFollowUpCreate,
  validateFollowUpComplete,
};
