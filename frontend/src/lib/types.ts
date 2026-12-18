// Hand-written mirrors of the backend Pydantic models (backend/models/*.py). Keep in sync.

export type Role = "pro" | "admin" | "super_admin";
export type Designation = "pro" | "principal" | "zonal" | "other";
export type UserStatus = "pending" | "active" | "suspended" | "deactivated" | "rejected";
export type LeadStatus =
  | "not_initiated"
  | "contacted"
  | "interested"
  | "initial_payment_done"
  | "final_payment_done"
  | "lost";
export type PaymentStageStatus = "none" | "pending" | "verified" | "rejected";
export type LeadSource =
  | "walk_in"
  | "phone_call"
  | "website"
  | "social_media"
  | "reference"
  | "school_campaign"
  | "other";
export type ContactMethod = "phone_call" | "whatsapp" | "email" | "in_person" | "sms" | "other";
export type PaymentType = "initial" | "final";
export type PaymentMode = "upi" | "bank_transfer" | "cash" | "card" | "other";

// models/users.py
export interface UserSelf {
  id: string;
  username: string;
  full_name: string;
  phone: string;
  designation: Designation;
  role: Role;
  status: UserStatus;
  zone_ids: string[];
  zone_names: string[];
  institution_ids: string[];
  institution_names: string[];
  created_at: string;
  last_login_at: string | null;
}

export interface UserOut extends UserSelf {
  rejection_reason: string | null;
  lead_count: number;
}

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}

export interface RegisterRequest {
  full_name: string;
  phone: string;
  designation: Designation;
  zone_id: string;
  institution_id: string;
  username: string;
  password: string;
  confirm_password: string;
}

export interface CreateUserRequest {
  full_name: string;
  phone: string;
  designation: Designation;
  role: "admin" | "pro";
  username: string;
  password: string;
  zone_ids: string[];
  institution_ids: string[];
}

export interface UpdateUserRequest {
  full_name?: string;
  phone?: string;
  designation?: Designation;
  role?: "admin" | "pro";
  zone_ids?: string[];
  institution_ids?: string[];
}

export interface MessageResponse {
  message: string;
}

export interface ResetPasswordResponse extends MessageResponse {
  temporary_password: string;
}

// models/org.py
export interface ZoneOut {
  id: string;
  name: string;
  description: string;
  is_active: boolean;
  created_at: string;
}

export interface InstitutionOut {
  id: string;
  name: string;
  type: "school" | "college";
  location: string;
  zone_id: string;
  zone_name: string;
  is_active: boolean;
  created_at: string;
}

export interface ZoneLite {
  id: string;
  name: string;
}

export interface InstitutionLite {
  id: string;
  name: string;
  type: "school" | "college";
  zone_id: string;
  location: string;
}

export interface PublicOrg {
  org_name: string;
  today: string;
  zones: ZoneLite[];
  institutions: InstitutionLite[];
}

// models/leads.py
export interface LeadOut {
  id: string;
  student_name: string;
  student_phone: string;
  parent_name: string;
  parent_phone: string;
  student_location: string;
  interested_class: string;
  academic_year: string;
  institution_id: string;
  institution_name: string;
  zone_id: string;
  zone_name: string;
  lead_source: LeadSource;
  enquiry_date: string;
  remarks: string;
  status: LeadStatus;
  assigned_pro_id: string;
  assigned_pro_name: string;
  created_at: string;
  updated_at: string;
  last_followup_at: string | null;
  next_followup_date: string | null;
  initial_payment_status: PaymentStageStatus;
  final_payment_status: PaymentStageStatus;
}

export interface LeadCreate {
  student_name: string;
  student_phone: string;
  parent_name: string;
  parent_phone: string;
  student_location: string;
  interested_class: string;
  academic_year: string;
  institution_id: string;
  lead_source: LeadSource;
  enquiry_date?: string;
  remarks: string;
}

export type LeadUpdate = Partial<LeadCreate>;

export interface StatusHistoryOut {
  id: string;
  lead_id: string;
  previous_status: string | null;
  new_status: string;
  changed_by_id: string;
  changed_by_name: string;
  changed_by_role: string;
  remark: string;
  created_at: string;
}

export interface FollowUpOut {
  id: string;
  lead_id: string;
  lead_name: string;
  lead_phone: string;
  institution_name: string;
  pro_id: string;
  pro_name: string;
  zone_id: string;
  note: string;
  followup_date: string;
  contact_method: ContactMethod;
  status: "pending" | "completed";
  completed_at: string | null;
  created_by_name: string;
  created_at: string;
}

export interface FollowUpCreate {
  note: string;
  followup_date: string;
  contact_method: ContactMethod;
  complete_now: boolean;
}

export interface FollowUpCounts {
  today: number;
  upcoming: number;
  overdue: number;
  completed: number;
}

export interface PagedFollowUps extends Paged<FollowUpOut> {
  counts: FollowUpCounts;
}

// models/payments.py
export interface PaymentOut {
  id: string;
  lead_id: string;
  lead_name: string;
  payment_type: PaymentType;
  amount: number;
  payment_date: string;
  reference_number: string;
  payment_mode: PaymentMode;
  verification_status: "pending" | "verified" | "rejected";
  verified_by_name: string | null;
  verification_date: string | null;
  rejection_reason: string | null;
  created_by_name: string;
  created_at: string;
}

export interface PaymentCreate {
  payment_type: PaymentType;
  amount: number;
  payment_date: string;
  reference_number: string;
  payment_mode: PaymentMode;
  note: string;
}

export interface LeadDetail {
  lead: LeadOut;
  history: StatusHistoryOut[];
  follow_ups: FollowUpOut[];
  payments: PaymentOut[];
}

// models/misc.py
export interface NotificationOut {
  id: string;
  title: string;
  message: string;
  type: string;
  link: string;
  is_read: boolean;
  created_at: string;
}

export interface NotificationsResponse {
  items: NotificationOut[];
  unread_count: number;
}

export interface AuditOut {
  id: string;
  actor_name: string;
  actor_role: string;
  action: string;
  entity_type: string;
  entity_id: string;
  details: string;
  ip: string;
  created_at: string;
}

export interface AppSettings {
  org_name: string;
  payment_verification_required: boolean;
  registration_open: boolean;
}

export interface MonthlyPoint {
  month: string;
  label: string;
  leads: number;
  conversions: number;
}

export interface NameCount {
  name: string;
  count: number;
}

export interface NameValue {
  name: string;
  leads: number;
  admissions: number;
}

export interface ProPerformanceRow {
  pro_id: string;
  pro_name: string;
  designation: string;
  zone_name: string;
  institution_names: string;
  total_leads: number;
  interested: number;
  initial_payments: number;
  final_admissions: number;
  lost: number;
  conversion_rate: number;
}

export interface PaymentSummary {
  verified_amount: number;
  pending_amount: number;
  pending_count: number;
  verified_count: number;
  rejected_count: number;
  by_mode: NameCount[];
}

export interface DashboardPro {
  total: number;
  not_initiated: number;
  contacted: number;
  interested: number;
  initial_payments: number;
  final_admissions: number;
  lost: number;
  today_followups: number;
  overdue_followups: number;
  pending_payments: number;
  monthly: MonthlyPoint[];
  status_distribution: NameCount[];
  recent_leads: LeadOut[];
}

export interface DashboardAdmin {
  total_pros: number;
  active_pros: number;
  total_leads: number;
  not_initiated: number;
  contacted: number;
  interested: number;
  initial_payments: number;
  final_admissions: number;
  lost: number;
  pending_payments: number;
  pending_approvals: number;
  pro_performance: ProPerformanceRow[];
  institution_performance: NameValue[];
  zone_performance: NameValue[];
  monthly: MonthlyPoint[];
  status_distribution: NameCount[];
}

export interface DashboardSuper extends DashboardAdmin {
  total_institutions: number;
  total_zones: number;
  total_admins: number;
  payment_summary: PaymentSummary;
}

export interface ProStats {
  total_leads: number;
  contacted: number;
  interested: number;
  initial_payments: number;
  final_admissions: number;
  lost: number;
  conversion_rate: number;
  verified_amount: number;
  today_followups: number;
  overdue_followups: number;
}

export interface ProPerformanceDetail {
  pro: UserOut;
  stats: ProStats;
  monthly: MonthlyPoint[];
  status_distribution: NameCount[];
  recent_leads: LeadOut[];
}

export interface ReportColumn {
  key: string;
  label: string;
}

export interface ReportTable {
  title: string;
  columns: ReportColumn[];
  rows: Record<string, string | number>[];
}

// GET /api/leads/map — lat/lng are null when OSM found no match; located=false while still being looked up.
export interface LeadMapItem extends LeadOut {
  lat: number | null;
  lng: number | null;
  located: boolean;
}
export interface LeadMapResponse {
  items: LeadMapItem[];
  pending: number;
}

// routes/attendanceRoutes.js
export interface GeoPoint {
  lat: number;
  lng: number;
}
export interface GeoFix extends GeoPoint {
  accuracy: number | null;
  at: string;
}
export interface PlaceLabel {
  short: string;
  full: string;
}
export interface AttendanceOut {
  id: string;
  pro_id: string;
  pro_name: string;
  zone_ids: string[];
  institution_ids: string[];
  status: "live" | "completed";
  check_in_at: string;
  check_in: GeoPoint;
  check_in_address: PlaceLabel | null;
  check_out_at: string | null;
  check_out: GeoPoint | null;
  check_out_address: PlaceLabel | null;
  last_point: GeoFix;
  distance_m: number;
}
export interface AttendanceDetail extends AttendanceOut {
  points: GeoFix[];
}
