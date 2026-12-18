"use strict";

const SETTINGS_UPDATE_SPEC = {
  org_name: { type: "string", min: 2, max: 150, required: false },
  // booleans are checked separately below
  payment_verification_required: { type: "boolean", required: false },
  registration_open: { type: "boolean", required: false },
};

/**
 * @param {object} data
 * @returns {{ok: boolean, errors: string[], value?: object}}
 */
function validateSettingsUpdate(data) {
  const errors = [];
  const src = data || {};

  if (src.org_name !== undefined && src.org_name !== null) {
    if (typeof src.org_name !== "string") {
      errors.push("org_name: must be a string");
    } else {
      if (src.org_name.length < 2) {
        errors.push("org_name: must be at least 2 characters");
      }
      if (src.org_name.length > 150) {
        errors.push("org_name: must be at most 150 characters");
      }
    }
  }

  for (const field of ["payment_verification_required", "registration_open"]) {
    if (
      src[field] !== undefined &&
      src[field] !== null &&
      typeof src[field] !== "boolean"
    ) {
      errors.push(`${field}: must be a boolean`);
    }
  }

  if (errors.length) return { ok: false, errors };
  return { ok: true, errors: [], value: { ...src } };
}

function defaultPaymentSummary() {
  return {
    verified_amount: 0.0,
    pending_amount: 0.0,
    pending_count: 0,
    verified_count: 0,
    rejected_count: 0,
    by_mode: [],
  };
}

function defaultDashboardPro() {
  return {
    total: 0,
    not_initiated: 0,
    contacted: 0,
    interested: 0,
    initial_payments: 0,
    final_admissions: 0,
    lost: 0,
    today_followups: 0,
    overdue_followups: 0,
    pending_payments: 0,
    monthly: [],
    status_distribution: [],
    recent_leads: [],
  };
}

function defaultDashboardAdmin() {
  return {
    total_pros: 0,
    active_pros: 0,
    total_leads: 0,
    not_initiated: 0,
    contacted: 0,
    interested: 0,
    initial_payments: 0,
    final_admissions: 0,
    lost: 0,
    pending_payments: 0,
    pending_approvals: 0,
    pro_performance: [],
    institution_performance: [],
    zone_performance: [],
    monthly: [],
    status_distribution: [],
  };
}

function defaultDashboardSuper() {
  return {
    ...defaultDashboardAdmin(),
    total_institutions: 0,
    total_zones: 0,
    total_admins: 0,
    payment_summary: defaultPaymentSummary(),
  };
}

function defaultProStats() {
  return {
    total_leads: 0,
    contacted: 0,
    interested: 0,
    initial_payments: 0,
    final_admissions: 0,
    lost: 0,
    conversion_rate: 0.0,
    verified_amount: 0.0,
    today_followups: 0,
    overdue_followups: 0,
  };
}

module.exports = {
  SETTINGS_UPDATE_SPEC,
  validateSettingsUpdate,
  defaultPaymentSummary,
  defaultDashboardPro,
  defaultDashboardAdmin,
  defaultDashboardSuper,
  defaultProStats,
};
