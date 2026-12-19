import { useState } from "react";
import type { FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { GraduationCap, Loader2, Save, School } from "lucide-react";
import { apiGet, apiPost } from "@/lib/api";
import { ACADEMIC_YEARS, PHONE_RE, SOURCE_LABELS, errorMessage } from "@/lib/constants";
import { usePublicOrg } from "@/lib/hooks";
import type { InstitutionOut, LeadCreate, LeadOut, LeadSource } from "@/lib/types";
import { FieldError, PageHeader, Panel, useCurrentUser } from "@/components/common";
import { SimpleSelect } from "@/components/SimpleSelect";
import { useInvalidateLeads } from "@/components/dialogs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type Errors = Partial<Record<keyof LeadCreate | "form", string>>;

export default function AddLead() {
  const me = useCurrentUser();
  const navigate = useNavigate();
  const invalidate = useInvalidateLeads();
  const { data: org } = usePublicOrg();
  const insts = useQuery({ queryKey: ["institutions"], queryFn: () => apiGet<InstitutionOut[]>("/institutions") });
  const mine = (insts.data ?? []).filter((i) => me.institution_ids.includes(i.id));
  const [form, setForm] = useState<LeadCreate>({
    student_name: "",
    student_phone: "",
    parent_name: "",
    parent_phone: "",
    student_location: "",
    interested_class: "",
    academic_year: "2026-27",
    institution_id: me.institution_ids.length === 1 ? me.institution_ids[0] : "",
    lead_source: "walk_in",
    enquiry_date: "",
    remarks: "",
  });
  const [errors, setErrors] = useState<Errors>({});
  const selected = mine.find((i) => i.id === form.institution_id);
  const enquiryDate = form.enquiry_date || org?.today || "";

  const set = <K extends keyof LeadCreate>(k: K, v: LeadCreate[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => ({ ...e, [k]: undefined, form: undefined }));
  };

  const mutation = useMutation({
    mutationFn: (body: LeadCreate) => apiPost<LeadOut>("/leads", body),
    onSuccess: (lead) => {
      toast.success(`Lead created for ${lead.student_name}`, { description: "Status set to Not Initiated." });
      invalidate();
      navigate(`/leads/${lead.id}`);
    },
    onError: (e) => setErrors({ form: errorMessage(e) }),
  });

  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    const e: Errors = {};
    if (form.student_name.trim().length < 2) e.student_name = "Student name is required.";
    if (!PHONE_RE.test(form.student_phone.trim())) e.student_phone = "Enter a valid phone number.";
    if (form.parent_name.trim().length < 2) e.parent_name = "Parent name is required.";
    if (!PHONE_RE.test(form.parent_phone.trim())) e.parent_phone = "Enter a valid phone number.";
    if (form.student_location.trim().length < 2) e.student_location = "Location is required.";
    if (!form.interested_class.trim()) e.interested_class = "Class / course is required.";
    if (!form.institution_id) e.institution_id = "Select the school / college.";
    setErrors(e);
    if (Object.keys(e).length) return;
    mutation.mutate({ ...form, enquiry_date: enquiryDate || undefined });
  };

  return (
    <div className="max-w-5xl">
      <PageHeader title="Add New Lead" subtitle="Record a new student enquiry. It will be assigned to you automatically." />
      <form onSubmit={submit} noValidate data-testid="add-lead-form" className="space-y-5">
        <Panel title="Student information" testid="add-lead-student-section">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-4">
            <div>
              <Label className="mb-1.5">Student name *</Label>
              <Input value={form.student_name} onChange={(e) => set("student_name", e.target.value)} data-testid="lead-student-name-input" />
              <FieldError message={errors.student_name} testid="lead-student-name-error" />
            </div>
            <div>
              <Label className="mb-1.5">Student phone number *</Label>
              <Input value={form.student_phone} onChange={(e) => set("student_phone", e.target.value)} inputMode="tel" placeholder="+91 98765 43210" data-testid="lead-student-phone-input" />
              <FieldError message={errors.student_phone} testid="lead-student-phone-error" />
            </div>
            <div>
              <Label className="mb-1.5">Parent name *</Label>
              <Input value={form.parent_name} onChange={(e) => set("parent_name", e.target.value)} data-testid="lead-parent-name-input" />
              <FieldError message={errors.parent_name} testid="lead-parent-name-error" />
            </div>
            <div>
              <Label className="mb-1.5">Parent phone number *</Label>
              <Input value={form.parent_phone} onChange={(e) => set("parent_phone", e.target.value)} inputMode="tel" placeholder="+91 98765 43210" data-testid="lead-parent-phone-input" />
              <FieldError message={errors.parent_phone} testid="lead-parent-phone-error" />
            </div>
            <div className="sm:col-span-2">
              <Label className="mb-1.5">Student location / address *</Label>
              <Input value={form.student_location} onChange={(e) => set("student_location", e.target.value)} placeholder="House no., area, city — used to show the map" data-testid="lead-location-input" />
              <FieldError message={errors.student_location} testid="lead-location-error" />
            </div>
            <div>
              <Label className="mb-1.5">Interested class / course *</Label>
              <Input value={form.interested_class} onChange={(e) => set("interested_class", e.target.value)} placeholder={selected?.type === "college" ? "e.g. B.Tech Computer Science" : "e.g. Grade 6"} data-testid="lead-class-input" />
              <FieldError message={errors.interested_class} testid="lead-class-error" />
            </div>
            <div>
              <Label className="mb-1.5">Academic year *</Label>
              <SimpleSelect value={form.academic_year} onChange={(v) => set("academic_year", v)} options={ACADEMIC_YEARS.map((y) => ({ value: y, label: y }))} testid="lead-academic-year-select" />
            </div>
          </div>
        </Panel>

        <Panel title="Admission information" testid="add-lead-admission-section">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-4">
            <div>
              <Label className="mb-1.5">School / College *</Label>
              <SimpleSelect
                value={form.institution_id}
                onChange={(v) => set("institution_id", v)}
                options={mine.map((i) => ({ value: i.id, label: i.name }))}
                placeholder={insts.isLoading ? "Loading…" : mine.length ? "Select institution" : "No institution assigned"}
                testid="lead-institution-select"
              />
              <FieldError message={errors.institution_id} testid="lead-institution-error" />
            </div>
            <div>
              <Label className="mb-1.5">Zone</Label>
              <Input readOnly value={selected?.zone_name ?? (me.zone_names[0] || "")} placeholder="Set from the institution" className="bg-slate-50" data-testid="lead-zone-input" />
            </div>
            <div>
              <Label className="mb-1.5">Lead source *</Label>
              <SimpleSelect
                value={form.lead_source}
                onChange={(v) => set("lead_source", v as LeadSource)}
                options={Object.entries(SOURCE_LABELS).map(([value, label]) => ({ value, label }))}
                testid="lead-source-select"
              />
            </div>
            <div>
              <Label className="mb-1.5">Enquiry date</Label>
              <Input type="date" value={enquiryDate} max={org?.today} onChange={(e) => set("enquiry_date", e.target.value)} data-testid="lead-enquiry-date-input" />
            </div>
            <div className="sm:col-span-2">
              <Label className="mb-1.5">Additional remarks</Label>
              <Textarea rows={3} value={form.remarks} onChange={(e) => set("remarks", e.target.value)} placeholder="Anything the team should know" data-testid="lead-remarks-input" />
            </div>
            <div className="sm:col-span-2 rounded-lg bg-blue-50/70 border border-blue-100 px-4 py-3 text-sm text-blue-900 flex items-center gap-2">
              {selected?.type === "college" ? <GraduationCap className="size-4" /> : <School className="size-4" />}
              Lead owner: <b>{me.full_name}</b> (you) · initial status <b>Not Initiated</b>
            </div>
          </div>
        </Panel>

        {errors.form && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700" data-testid="add-lead-error-message">{errors.form}</div>
        )}
        <div className="flex justify-end gap-3">
          <Button type="button" variant="outline" onClick={() => navigate(-1)} data-testid="add-lead-cancel-button">Cancel</Button>
          <Button type="submit" disabled={mutation.isPending} className="bg-primary hover:bg-primary/90 px-6" data-testid="add-lead-submit-button">
            {mutation.isPending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Save lead
          </Button>
        </div>
      </form>
    </div>
  );
}
