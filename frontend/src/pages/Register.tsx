import { useMemo, useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, CheckCircle2, Clock, Eye, EyeOff, Loader2, UserPlus } from "lucide-react";
import { apiPost } from "@/lib/api";
import { DESIGNATION_LABELS, PHONE_RE, errorMessage } from "@/lib/constants";
import { usePublicOrg } from "@/lib/hooks";
import type { Designation, RegisterRequest } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SimpleSelect } from "@/components/SimpleSelect";
import { FieldError } from "@/components/common";
import { AuthBrand } from "@/pages/Login";
import { ThemeToggle } from "@/components/ThemeToggle";

const EMPTY: RegisterRequest = {
  full_name: "",
  phone: "",
  designation: "pro",
  zone_id: "",
  institution_id: "",
  username: "",
  password: "",
  confirm_password: "",
};

export default function Register() {
  const { data: org, isLoading } = usePublicOrg();
  const [form, setForm] = useState<RegisterRequest>(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<keyof RegisterRequest | "form", string>>>({});
  const [show, setShow] = useState(false);
  const [done, setDone] = useState(false);

  const institutions = useMemo(
    () => (org?.institutions ?? []).filter((i) => !form.zone_id || i.zone_id === form.zone_id),
    [org, form.zone_id],
  );
  const selectedInst = org?.institutions.find((i) => i.id === form.institution_id);

  const mutation = useMutation({
    mutationFn: (body: RegisterRequest) => apiPost<{ id: string; message: string }>("/auth/register", body),
    onSuccess: (r) => {
      toast.success("Registration submitted", { description: r.message });
      setDone(true);
    },
    onError: (e) => {
      const msg = errorMessage(e);
      if (/username/i.test(msg)) setErrors({ username: msg });
      else if (/phone/i.test(msg)) setErrors({ phone: msg });
      else setErrors({ form: msg });
    },
  });

  const set = <K extends keyof RegisterRequest>(k: K, v: RegisterRequest[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => ({ ...e, [k]: undefined, form: undefined }));
  };

  const validate = () => {
    const e: typeof errors = {};
    if (form.full_name.trim().length < 2) e.full_name = "Full name is required.";
    if (!PHONE_RE.test(form.phone.trim())) e.phone = "Enter a valid phone number (7–15 digits, optional +country code).";
    if (!form.zone_id) e.zone_id = "Select your zone.";
    if (!form.institution_id) e.institution_id = "Select your school / college.";
    if (form.username.trim().length < 3) e.username = "Username must be at least 3 characters.";
    if (form.password.length < 6) e.password = "Password must be at least 6 characters.";
    if (form.password !== form.confirm_password) e.confirm_password = "Passwords do not match.";
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    if (validate()) mutation.mutate({ ...form, full_name: form.full_name.trim(), username: form.username.trim(), phone: form.phone.trim() });
  };

  if (done) {
    return (
      <div className="min-h-svh grid place-items-center bg-background p-5">
        <div className="w-full max-w-md bg-card border border-slate-200 rounded-2xl shadow-lg p-8 text-center animate-fade-up" data-testid="register-success-card">
          <div className="mx-auto size-14 rounded-full bg-emerald-50 grid place-items-center">
            <CheckCircle2 className="size-8 text-emerald-600" />
          </div>
          <h1 className="mt-4 text-2xl font-bold">Registration submitted</h1>
          <p className="mt-2 text-sm text-slate-600">
            Your account <span className="font-semibold">@{form.username}</span> is <span className="font-semibold text-orange-700">pending approval</span>.
            A zone administrator or Super Admin will review it — you can sign in once it is approved.
          </p>
          <Link to="/login" className="mt-6 inline-flex items-center justify-center gap-2 h-11 w-full rounded-lg bg-primary hover:bg-primary/90 text-white font-medium text-sm transition-colors" data-testid="register-back-to-login-button">
            <ArrowLeft className="size-4" /> Back to login
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-svh bg-background py-8 px-4 sm:px-6">
      <div className="mx-auto max-w-3xl">
        <div className="flex items-center justify-between">
          <AuthBrand orgName={org?.org_name} />
          <div className="flex items-center gap-3">
            <Link to="/login" className="text-sm font-medium text-blue-700 hover:underline inline-flex items-center gap-1" data-testid="register-login-link">
              <ArrowLeft className="size-4" /> Back to login
            </Link>
            <ThemeToggle />
          </div>
        </div>
        <form onSubmit={submit} noValidate className="mt-8 bg-card border border-slate-200 rounded-2xl shadow-[0_10px_40px_-12px_rgba(15,23,42,0.15)] p-6 sm:p-8 animate-fade-up" data-testid="register-form">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
            <div>
              <h1 className="text-2xl font-bold" data-testid="register-title">Create new user</h1>
              <p className="text-sm text-slate-500 mt-1">Register as a PRO or staff member. Accounts are activated after admin approval.</p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-orange-50 border border-orange-200 text-orange-800 text-xs font-medium px-3 py-1 self-start">
              <Clock className="size-3.5" /> Status after submit: Pending approval
            </span>
          </div>

          <div className="mt-7 grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-4">
            <p className="sm:col-span-2 text-xs font-semibold uppercase tracking-wider text-slate-400">Personal details</p>
            <div>
              <Label className="mb-1.5">Full name *</Label>
              <Input value={form.full_name} onChange={(e) => set("full_name", e.target.value)} placeholder="e.g. Kavita Rao" data-testid="register-full-name-input" />
              <FieldError message={errors.full_name} testid="register-full-name-error" />
            </div>
            <div>
              <Label className="mb-1.5">Phone number *</Label>
              <Input value={form.phone} onChange={(e) => set("phone", e.target.value)} placeholder="+91 98765 43210" inputMode="tel" data-testid="register-phone-input" />
              <FieldError message={errors.phone} testid="register-phone-error" />
            </div>
            <div>
              <Label className="mb-1.5">Designation *</Label>
              <SimpleSelect
                value={form.designation}
                onChange={(v) => set("designation", v as Designation)}
                options={Object.entries(DESIGNATION_LABELS).map(([value, label]) => ({ value, label }))}
                testid="register-designation-select"
              />
              <p className="text-[11px] text-slate-400 mt-1">Your job title only — system access is granted by an administrator.</p>
            </div>
            <div>
              <Label className="mb-1.5">Zonal name *</Label>
              <SimpleSelect
                value={form.zone_id}
                onChange={(v) => setForm((f) => ({ ...f, zone_id: v, institution_id: "" }))}
                options={(org?.zones ?? []).map((z) => ({ value: z.id, label: z.name }))}
                placeholder={isLoading ? "Loading zones…" : "Select zone"}
                testid="register-zone-select"
              />
              <FieldError message={errors.zone_id} testid="register-zone-error" />
            </div>
            <div>
              <Label className="mb-1.5">School / College name *</Label>
              <SimpleSelect
                value={form.institution_id}
                onChange={(v) => set("institution_id", v)}
                options={institutions.map((i) => ({ value: i.id, label: i.name }))}
                placeholder={form.zone_id ? "Select institution" : "Select a zone first"}
                disabled={!form.zone_id}
                testid="register-institution-select"
              />
              <FieldError message={errors.institution_id} testid="register-institution-error" />
            </div>
            <div>
              <Label className="mb-1.5">School / College location</Label>
              <Input value={selectedInst?.location ?? ""} readOnly placeholder="Filled from the selected institution" className="bg-slate-50" data-testid="register-location-input" />
            </div>

            <p className="sm:col-span-2 text-xs font-semibold uppercase tracking-wider text-slate-400 mt-3">Login credentials</p>
            <div className="sm:col-span-2">
              <Label className="mb-1.5">Username *</Label>
              <Input value={form.username} onChange={(e) => set("username", e.target.value)} placeholder="Choose a unique username" autoComplete="username" data-testid="register-username-input" />
              <FieldError message={errors.username} testid="register-username-error" />
            </div>
            <div>
              <Label className="mb-1.5">Password *</Label>
              <div className="relative">
                <Input type={show ? "text" : "password"} value={form.password} onChange={(e) => set("password", e.target.value)} placeholder="Min. 6 characters" autoComplete="new-password" className="pr-10" data-testid="register-password-input" />
                <button type="button" onClick={() => setShow((s) => !s)} className="absolute right-1 top-1/2 -translate-y-1/2 size-8 grid place-items-center text-slate-500" data-testid="register-toggle-password-visibility" aria-label="Toggle password visibility">
                  {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
              <FieldError message={errors.password} testid="register-password-error" />
            </div>
            <div>
              <Label className="mb-1.5">Confirm password *</Label>
              <Input type={show ? "text" : "password"} value={form.confirm_password} onChange={(e) => set("confirm_password", e.target.value)} placeholder="Re-enter password" autoComplete="new-password" data-testid="register-confirm-password-input" />
              <FieldError message={errors.confirm_password} testid="register-confirm-password-error" />
            </div>
          </div>

          {errors.form && (
            <div className="mt-5 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700" data-testid="register-error-message">{errors.form}</div>
          )}
          <div className="mt-7 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3">
            <Link to="/login" className="text-sm text-slate-600 hover:underline text-center">Already have an account? Sign in</Link>
            <Button type="submit" disabled={mutation.isPending} className="h-11 px-6 bg-primary hover:bg-primary/90" data-testid="register-submit-button">
              {mutation.isPending ? <Loader2 className="size-4 animate-spin" /> : <UserPlus className="size-4" />} Submit registration
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
