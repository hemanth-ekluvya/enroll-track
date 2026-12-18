/**
 * Payment models — initial/final payments with admin verification.
 *
 * Request models become validator functions; response models become JSDoc
 * typedefs.
 */

"use strict";

// --- Constants --------------------------------------------------------------

const PAYMENT_TYPES = ["initial", "final"];

const PAYMENT_MODES = ["upi", "bank_transfer", "cash", "card", "other"];

const VERIFICATION_STATUSES = ["pending", "verified", "rejected"];

const PAYMENT_MODE_LABELS = {
  upi: "UPI",
  bank_transfer: "Bank Transfer",
  cash: "Cash",
  card: "Card",
  other: "Other",
};

// --- Generic validator ------------------------------------------------------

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
    } else if (cfg.type === "number") {
      if (typeof value !== "number" || Number.isNaN(value)) {
        errors.push(`${field}: must be a number`);
        continue;
      }
      if (cfg.gt !== undefined && !(value > cfg.gt)) {
        errors.push(`${field}: must be greater than ${cfg.gt}`);
      }
      if (cfg.le !== undefined && !(value <= cfg.le)) {
        errors.push(`${field}: must be at most ${cfg.le}`);
      }
    }
  }
  return errors;
}

// --- Field specs ------------------------------------------------------------

const PAYMENT_CREATE_SPEC = {
  payment_type: { type: "string", oneOf: PAYMENT_TYPES, required: true },
  amount: { type: "number", gt: 0, le: 10000000, required: true },
  payment_date: { type: "string", min: 10, max: 10, required: true },
  reference_number: { type: "string", min: 1, max: 100, required: true },
  payment_mode: { type: "string", oneOf: PAYMENT_MODES, required: true },
  note: { type: "string", max: 500, required: false },
};

const REJECT_PAYMENT_SPEC = {
  reason: { type: "string", min: 3, max: 300, required: true },
};

// --- Validators -------------------------------------------------------------

/**
 * @param {object} data
 * @returns {{ok: boolean, errors: string[], value?: object}}
 */
function validatePaymentCreate(data) {
  const errors = validateFields(data, PAYMENT_CREATE_SPEC);
  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    errors: [],
    value: { ...data, note: data.note ?? "" },
  };
}

/**
 * @param {object} data
 */
function validateRejectPayment(data) {
  const errors = validateFields(data, REJECT_PAYMENT_SPEC);
  if (errors.length) return { ok: false, errors };
  return { ok: true, errors: [], value: { ...data } };
}

module.exports = {
  PAYMENT_TYPES,
  PAYMENT_MODES,
  VERIFICATION_STATUSES,
  PAYMENT_MODE_LABELS,
  PAYMENT_CREATE_SPEC,
  REJECT_PAYMENT_SPEC,
  validateFields,
  validatePaymentCreate,
  validateRejectPayment,
};
