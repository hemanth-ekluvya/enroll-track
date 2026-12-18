import type { ContactMethod, Designation, LeadSource, LeadStatus, PaymentMode, Role } from "./types";
import { ApiError } from "./api";

export const STAGES: LeadStatus[] = [
  "not_initiated",
  "contacted",
  "interested",
  "initial_payment_done",
  "final_payment_done",
];

export const STATUS_LABELS: Record<LeadStatus, string> = {
  not_initiated: "Not Initiated",
  contacted: "Contacted",
  interested: "Interested",
  initial_payment_done: "Initial Payment Done",
  final_payment_done: "Final Payment Done",
  lost: "Lost / Not Interested",
};

export const STATUS_BADGE: Record<LeadStatus, string> = {
  not_initiated: "bg-slate-100 text-slate-700 border-slate-200",
  contacted: "bg-sky-100 text-sky-800 border-sky-200",
  interested: "bg-violet-100 text-violet-800 border-violet-200",
  initial_payment_done: "bg-amber-100 text-amber-800 border-amber-200",
  final_payment_done: "bg-emerald-100 text-emerald-800 border-emerald-200",
  lost: "bg-rose-100 text-rose-800 border-rose-200",
};

export const STATUS_DOT: Record<LeadStatus, string> = {
  not_initiated: "bg-slate-400",
  contacted: "bg-sky-500",
  interested: "bg-violet-500",
  initial_payment_done: "bg-amber-500",
  final_payment_done: "bg-emerald-500",
  lost: "bg-rose-500",
};

export const STATUS_HEX: Record<string, string> = {
  "Not Initiated": "#94A3B8",
  Contacted: "#0EA5E9",
  Interested: "#8B5CF6",
  "Initial Payment Done": "#F59E0B",
  "Final Payment Done": "#10B981",
  "Lost / Not Interested": "#F43F5E",
};

export const SOURCE_LABELS: Record<LeadSource, string> = {
  walk_in: "Walk-in",
  phone_call: "Phone Call",
  website: "Website",
  social_media: "Social Media",
  reference: "Reference",
  school_campaign: "School Campaign",
  other: "Other",
};

export const CONTACT_LABELS: Record<ContactMethod, string> = {
  phone_call: "Phone Call",
  whatsapp: "WhatsApp",
  email: "Email",
  in_person: "In Person",
  sms: "SMS",
  other: "Other",
};

export const MODE_LABELS: Record<PaymentMode, string> = {
  upi: "UPI",
  bank_transfer: "Bank Transfer",
  cash: "Cash",
  card: "Card",
  other: "Other",
};

export const DESIGNATION_LABELS: Record<Designation, string> = {
  pro: "PRO",
  principal: "Principal",
  zonal: "Zonal",
  other: "Other",
};

export const ROLE_LABELS: Record<Role, string> = {
  pro: "PRO",
  admin: "Admin",
  super_admin: "Super Admin",
};

export const ROLE_HOME: Record<Role, string> = {
  pro: "/pro/dashboard",
  admin: "/admin/dashboard",
  super_admin: "/super/dashboard",
};

export const ACADEMIC_YEARS = ["2025-26", "2026-27", "2027-28"];

const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
export const formatINR = (n: number) => inr.format(n || 0);

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-03-14" or ISO datetime -> "14 Mar 2026" */
export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, d] = value.split("-");
    return `${d} ${MONTHS[Number(m) - 1]} ${y}`;
  }
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return value;
  return `${String(dt.getDate()).padStart(2, "0")} ${MONTHS[dt.getMonth()]} ${dt.getFullYear()}`;
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return value;
  const hh = dt.getHours();
  const mm = String(dt.getMinutes()).padStart(2, "0");
  const ampm = hh >= 12 ? "PM" : "AM";
  return `${formatDate(value)}, ${((hh + 11) % 12) + 1}:${mm} ${ampm}`;
}

export function timeAgo(value: string): string {
  const diff = (Date.now() - new Date(value).getTime()) / 1000;
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 86400 * 7) return `${Math.floor(diff / 86400)}d ago`;
  return formatDate(value);
}

/** Pull a readable message out of an ApiError (FastAPI detail string or 422 list). */
export function errorMessage(err: unknown, fallback = "Something went wrong. Please try again."): string {
  if (err instanceof ApiError) {
    const body = err.body as { detail?: unknown } | null;
    const detail = body?.detail;
    if (typeof detail === "string") return detail;
    if (Array.isArray(detail) && detail.length) {
      const first = detail[0] as { loc?: unknown[]; msg?: string };
      const field = Array.isArray(first.loc) ? String(first.loc[first.loc.length - 1]).replace(/_/g, " ") : "";
      return field ? `${field}: ${first.msg}` : first.msg || fallback;
    }
  }
  return fallback;
}

export function initials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
}

export const PHONE_RE = /^\+?[0-9][0-9\s\-()]{6,17}$/;
