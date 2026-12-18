import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowLeft,
  CalendarPlus,
  CheckCircle2,
  CircleDot,
  CreditCard,
  ExternalLink,
  Loader2,
  MapPin,
  Pencil,
  RefreshCcw,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { apiGet, apiPatch, apiPost } from "@/lib/api";
import { usePublicOrg } from "@/lib/hooks";
import {
  CONTACT_LABELS,
  MODE_LABELS,
  ROLE_LABELS,
  SOURCE_LABELS,
  STATUS_DOT,
  STATUS_LABELS,
  errorMessage,
  formatDate,
  formatDateTime,
  formatINR,
} from "@/lib/constants";
import type { LeadDetail as LeadDetailT, LeadStatus, LeadUpdate, PaymentOut, PaymentType, Role } from "@/lib/types";
import { EmptyState, Panel, StatusBadge, StatusTracker, UserStatusBadge, useCurrentUser } from "@/components/common";
import { FollowUpDialog, PaymentDialog, ReasonDialog, StatusUpdateDialog, useInvalidateLeads } from "@/components/dialogs";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { CircleMarker, Tooltip } from "react-leaflet";
import { FitBounds, OsmMap } from "@/components/OsmMap";
import { cn } from "@/lib/utils";

function Item({ label, value, testid }: { label: string; value: React.ReactNode; testid?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] uppercase tracking-wide text-slate-400">{label}</dt>
      <dd className="text-sm text-slate-800 mt-0.5 break-words" data-testid={testid}>{value || "—"}</dd>
    </div>
  );
}

function PaymentStage({
  type,
  payment,
  canVerify,
  onVerify,
  onReject,
  verifying,
}: {
  type: PaymentType;
  payment?: PaymentOut;
  canVerify: boolean;
  onVerify: (id: string) => void;
  onReject: (id: string) => void;
  verifying: boolean;
}) {
  const t = `payment-${type}`;
  return (
    <div className="rounded-lg border border-slate-200 p-4" data-testid={`${t}-card`}>
      <div className="flex items-center justify-between gap-2">
        <p className="font-heading font-semibold text-sm">{type === "initial" ? "Initial payment" : "Final payment"}</p>
        {payment ? <UserStatusBadge status={payment.verification_status} testid={`${t}-verification-status`} /> : <span className="text-xs text-slate-400">Not recorded</span>}
      </div>
      {payment ? (
        <dl className="mt-3 grid grid-cols-2 gap-3">
          <Item label="Amount" value={formatINR(payment.amount)} testid={`${t}-amount`} />
          <Item label="Date" value={formatDate(payment.payment_date)} />
          <Item label="Reference" value={<span className="font-mono text-xs">{payment.reference_number}</span>} testid={`${t}-reference`} />
          <Item label="Mode" value={MODE_LABELS[payment.payment_mode]} />
          <Item label="Verified by" value={payment.verified_by_name ? `${payment.verified_by_name} · ${formatDate(payment.verification_date)}` : "Pending"} />
          <Item label="Recorded by" value={payment.created_by_name} />
          {payment.rejection_reason && <div className="col-span-2 text-xs text-red-700">Rejected: {payment.rejection_reason}</div>}
        </dl>
      ) : (
        <p className="mt-2 text-xs text-slate-500">Recorded payments go through admin verification before the stage completes.</p>
      )}
      {payment?.verification_status === "pending" && canVerify && (
        <div className="mt-3 flex gap-2">
          <Button size="sm" className="bg-emerald-600 hover:bg-emerald-700" disabled={verifying} onClick={() => onVerify(payment.id)} data-testid={`${t}-verify-button`}>
            {verifying ? <Loader2 className="size-3.5 animate-spin" /> : <ShieldCheck className="size-3.5" />} Verify
          </Button>
          <Button size="sm" variant="outline" className="text-red-700 border-red-200 hover:bg-red-50" onClick={() => onReject(payment.id)} data-testid={`${t}-reject-button`}>
            <XCircle className="size-3.5" /> Reject
          </Button>
        </div>
      )}
    </div>
  );
}

export default function LeadDetail() {
  const { id = "" } = useParams();
  const me = useCurrentUser();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const invalidate = useInvalidateLeads();
  const { data: org } = usePublicOrg();
  const today = org?.today ?? new Date().toISOString().slice(0, 10);
  const { data, isLoading, isError } = useQuery({ queryKey: ["lead", id], queryFn: () => apiGet<LeadDetailT>(`/leads/${id}`) });
  const [statusOpen, setStatusOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [payType, setPayType] = useState<PaymentType>("initial");
  const [fuOpen, setFuOpen] = useState(false);
  const [rejectId, setRejectId] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [edit, setEdit] = useState<LeadUpdate>({});

  useEffect(() => {
    const p = params.get("pay");
    if (p === "initial" || p === "final") {
      setPayType(p);
      setPayOpen(true);
      params.delete("pay");
      setParams(params, { replace: true });
    }
  }, [params, setParams]);

  const verify = useMutation({
    mutationFn: (pid: string) => apiPost<PaymentOut>(`/payments/${pid}/verify`),
    onSuccess: () => {
      toast.success("Payment verified — admission stage advanced");
      invalidate();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const reject = useMutation({
    mutationFn: ({ pid, reason }: { pid: string; reason: string }) => apiPost<PaymentOut>(`/payments/${pid}/reject`, { reason }),
    onSuccess: () => {
      toast.success("Payment rejected");
      setRejectId(null);
      invalidate();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const complete = useMutation({
    mutationFn: (fid: string) => apiPost(`/follow-ups/${fid}/complete`, { note: "" }),
    onSuccess: () => {
      toast.success("Follow-up marked as completed");
      invalidate();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const save = useMutation({
    mutationFn: (body: LeadUpdate) => apiPatch(`/leads/${id}`, body),
    onSuccess: () => {
      toast.success("Lead details updated");
      setEditOpen(false);
      invalidate();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  if (isLoading) {
    return <div className="h-96 rounded-xl bg-white border animate-pulse" data-testid="lead-detail-loading" />;
  }
  if (isError || !data) {
    return (
      <EmptyState
        title="Lead not found"
        message="This lead does not exist or is outside your access scope."
        testid="lead-detail-not-found"
        action={<Button variant="outline" onClick={() => navigate(-1)} data-testid="lead-detail-back-button">Go back</Button>}
      />
    );
  }

  const { lead, history, follow_ups, payments } = data;
  const canEdit = me.role === "super_admin" || (me.role === "pro" && lead.assigned_pro_id === me.id);
  const canVerify = me.role === "admin" || me.role === "super_admin";
  const latest = (t: PaymentType) => payments.find((p) => p.payment_type === t);
  const mapQuery = encodeURIComponent(lead.student_location);
  const pending = follow_ups.filter((f) => f.status === "pending");

  return (
    <div>
      <button onClick={() => navigate(-1)} className="text-sm text-slate-500 hover:text-slate-800 inline-flex items-center gap-1 mb-3" data-testid="lead-detail-back-link">
        <ArrowLeft className="size-4" /> Back
      </button>

      <div className="bg-white border border-slate-200 rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.06)] p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl sm:text-[28px] font-bold text-slate-900" data-testid="lead-detail-student-name">{lead.student_name}</h1>
              <StatusBadge status={lead.status} testid="lead-detail-status-badge" />
            </div>
            <p className="text-sm text-slate-500 mt-1">
              {lead.interested_class} · {lead.institution_name} · {lead.academic_year}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {canEdit && (
              <Button
                variant="outline"
                onClick={() => {
                  setEdit({
                    student_name: lead.student_name,
                    student_phone: lead.student_phone,
                    parent_name: lead.parent_name,
                    parent_phone: lead.parent_phone,
                    student_location: lead.student_location,
                    interested_class: lead.interested_class,
                    remarks: lead.remarks,
                  });
                  setEditOpen(true);
                }}
                data-testid="lead-edit-button"
              >
                <Pencil className="size-4" /> Edit
              </Button>
            )}
            <Button variant="outline" onClick={() => setFuOpen(true)} data-testid="lead-add-followup-button">
              <CalendarPlus className="size-4" /> Add follow-up
            </Button>
            {(canEdit || canVerify) && lead.status !== "final_payment_done" && (
              <Button variant="outline" onClick={() => { setPayType(lead.initial_payment_status === "verified" ? "final" : "initial"); setPayOpen(true); }} data-testid="lead-record-payment-button">
                <CreditCard className="size-4" /> Record payment
              </Button>
            )}
            <Button onClick={() => setStatusOpen(true)} className="bg-blue-800 hover:bg-blue-900" data-testid="lead-update-status-button">
              <RefreshCcw className="size-4" /> Update status
            </Button>
          </div>
        </div>
        <div className="mt-6 max-w-3xl">
          <StatusTracker status={lead.status} testid="lead-detail-tracker" />
        </div>
      </div>

      <div className="mt-5 grid grid-cols-1 xl:grid-cols-[1.35fr_1fr] gap-5">
        <div className="space-y-5">
          <Panel title="Student profile" testid="lead-profile-panel">
            <dl className="grid grid-cols-2 md:grid-cols-3 gap-4">
              <Item label="Student name" value={lead.student_name} />
              <Item label="Parent name" value={lead.parent_name} testid="lead-detail-parent-name" />
              <Item label="Interested class / course" value={lead.interested_class} />
              <Item label="Student phone" value={<a href={`tel:${lead.student_phone}`} className="text-blue-700 hover:underline">{lead.student_phone}</a>} testid="lead-detail-student-phone" />
              <Item label="Parent phone" value={<a href={`tel:${lead.parent_phone}`} className="text-blue-700 hover:underline">{lead.parent_phone}</a>} />
              <Item label="Academic year" value={lead.academic_year} />
              <Item label="Institution" value={lead.institution_name} />
              <Item label="Zone" value={lead.zone_name} />
              <Item label="Lead source" value={SOURCE_LABELS[lead.lead_source]} />
              <div className="col-span-2 md:col-span-3"><Item label="Location" value={lead.student_location} testid="lead-detail-location" /></div>
              {lead.remarks && <div className="col-span-2 md:col-span-3"><Item label="Remarks" value={lead.remarks} /></div>}
            </dl>
          </Panel>

          <Panel
            title="Lead location"
            subtitle="Student address on OpenStreetMap"
            testid="lead-map-panel"
            actions={
              <a href={`https://www.openstreetmap.org/search?query=${mapQuery}`} target="_blank" rel="noopener noreferrer" className="text-xs font-medium text-blue-700 hover:underline inline-flex items-center gap-1" data-testid="lead-open-osm-link">
                Open in OpenStreetMap <ExternalLink className="size-3" />
              </a>
            }
          >
            <p className="text-sm text-slate-700 flex items-start gap-1.5 mb-3"><MapPin className="size-4 text-red-600 mt-0.5 shrink-0" /> {lead.student_location}</p>
            <LeadLocationMap leadId={lead.id} label={lead.student_location} />
          </Panel>

          <Panel title="Payment details" subtitle="Only verified payments complete admission stages" testid="lead-payments-panel">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {(["initial", "final"] as PaymentType[]).map((t) => (
                <PaymentStage key={t} type={t} payment={latest(t)} canVerify={canVerify} onVerify={(pid) => verify.mutate(pid)} onReject={(pid) => setRejectId(pid)} verifying={verify.isPending} />
              ))}
            </div>
            {payments.length > 2 && (
              <p className="text-xs text-slate-500 mt-3">{payments.length} payment records on file (including rejected attempts).</p>
            )}
          </Panel>
        </div>

        <div className="space-y-5">
          <Panel title="Admission details" testid="lead-admission-panel">
            <dl className="grid grid-cols-2 gap-4">
              <Item label="Current status" value={STATUS_LABELS[lead.status]} testid="lead-detail-current-status" />
              <Item label="Assigned PRO" value={lead.assigned_pro_name} testid="lead-detail-assigned-pro" />
              <Item label="Lead created" value={formatDate(lead.created_at)} />
              <Item label="Last updated" value={formatDateTime(lead.updated_at)} />
              <Item label="Enquiry date" value={formatDate(lead.enquiry_date)} />
              <Item label="Next follow-up" value={formatDate(lead.next_followup_date)} />
            </dl>
          </Panel>

          <Panel title="Admission progress" subtitle="Full status timeline" testid="lead-timeline-panel">
            <ol className="relative ml-2" data-testid="lead-status-timeline">
              {[...history].reverse().map((h, i) => {
                const st = (h.new_status in STATUS_LABELS ? h.new_status : "not_initiated") as LeadStatus;
                return (
                  <li key={h.id} className="relative pl-6 pb-5 last:pb-0" data-testid={`timeline-entry-${i}`}>
                    <span className="absolute left-0 top-1.5 bottom-0 w-px bg-slate-200 last:hidden" />
                    <span className={cn("absolute -left-[5px] top-1 size-[11px] rounded-full ring-4 ring-white", STATUS_DOT[st])} />
                    <p className="text-sm font-semibold text-slate-900">
                      {h.previous_status && h.previous_status in STATUS_LABELS ? `${STATUS_LABELS[h.previous_status as LeadStatus]} → ` : ""}
                      {STATUS_LABELS[st]}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {formatDateTime(h.created_at)} · {h.changed_by_name} ({ROLE_LABELS[h.changed_by_role as Role] ?? h.changed_by_role})
                    </p>
                    {h.remark && <p className="text-sm text-slate-600 mt-1 bg-slate-50 rounded-md px-2.5 py-1.5">{h.remark}</p>}
                  </li>
                );
              })}
            </ol>
          </Panel>

          <Panel
            title="Follow-up activity"
            subtitle={`${pending.length} pending · ${follow_ups.length - pending.length} completed`}
            testid="lead-followups-panel"
            actions={<Button size="sm" variant="outline" onClick={() => setFuOpen(true)} data-testid="lead-followups-add-button"><CalendarPlus className="size-3.5" /> Add</Button>}
          >
            {follow_ups.length === 0 ? (
              <p className="text-sm text-slate-500" data-testid="lead-followups-empty">No follow-ups recorded yet.</p>
            ) : (
              <ul className="space-y-3">
                {follow_ups.map((f) => {
                  const overdue = f.status === "pending" && f.followup_date < today;
                  return (
                    <li key={f.id} className={cn("rounded-lg border p-3", overdue ? "border-red-200 bg-red-50/60" : "border-slate-200")} data-testid={`lead-followup-${f.id}`}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm text-slate-800">{f.note}</p>
                          <p className="text-xs text-slate-500 mt-1">
                            {formatDate(f.followup_date)} · {CONTACT_LABELS[f.contact_method]} · by {f.created_by_name}
                          </p>
                        </div>
                        {f.status === "completed" ? (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 shrink-0"><CheckCircle2 className="size-3.5" /> Done</span>
                        ) : (
                          <Button size="xs" variant="outline" onClick={() => complete.mutate(f.id)} disabled={complete.isPending} data-testid={`lead-followup-complete-${f.id}`} className={overdue ? "border-red-300 text-red-700" : ""}>
                            <CircleDot className="size-3" /> {overdue ? "Overdue · Complete" : "Complete"}
                          </Button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
        </div>
      </div>

      <StatusUpdateDialog lead={lead} open={statusOpen} onOpenChange={setStatusOpen} onRecordPayment={(t) => { setPayType(t); setPayOpen(true); }} />
      <PaymentDialog key={payType} leadId={lead.id} leadName={lead.student_name} open={payOpen} onOpenChange={setPayOpen} defaultType={payType} today={today} />
      <FollowUpDialog leadId={lead.id} leadName={lead.student_name} open={fuOpen} onOpenChange={setFuOpen} today={today} />
      <ReasonDialog
        open={rejectId !== null}
        onOpenChange={(o) => !o && setRejectId(null)}
        title="Reject payment"
        description="The PRO will be notified with this reason and can record a corrected payment."
        confirmLabel="Reject payment"
        pending={reject.isPending}
        onConfirm={(reason) => rejectId && reject.mutate({ pid: rejectId, reason })}
        testid="reject-payment-dialog"
      />
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="sm:max-w-lg" data-testid="edit-lead-dialog">
          <DialogHeader><DialogTitle>Edit lead details</DialogTitle></DialogHeader>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {([
              ["student_name", "Student name"],
              ["student_phone", "Student phone"],
              ["parent_name", "Parent name"],
              ["parent_phone", "Parent phone"],
              ["interested_class", "Class / course"],
              ["student_location", "Location"],
            ] as const).map(([k, label]) => (
              <div key={k} className={k === "student_location" ? "sm:col-span-2" : ""}>
                <Label className="mb-1.5">{label}</Label>
                <Input value={edit[k] ?? ""} onChange={(e) => setEdit({ ...edit, [k]: e.target.value })} data-testid={`edit-lead-${k.replace(/_/g, "-")}-input`} />
              </div>
            ))}
            <div className="sm:col-span-2">
              <Label className="mb-1.5">Remarks</Label>
              <Textarea rows={2} value={edit.remarks ?? ""} onChange={(e) => setEdit({ ...edit, remarks: e.target.value })} data-testid="edit-lead-remarks-input" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditOpen(false)} data-testid="edit-lead-cancel-button">Cancel</Button>
            <Button onClick={() => save.mutate(edit)} disabled={save.isPending} className="bg-blue-800 hover:bg-blue-900" data-testid="edit-lead-save-button">
              {save.isPending && <Loader2 className="size-4 animate-spin" />} Save changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <p className="sr-only"><Link to="/">home</Link></p>
    </div>
  );
}

/** The lead's student_location, geocoded by the backend (OpenStreetMap) and pinned on a Leaflet map. */
function LeadLocationMap({ leadId, label }: { leadId: string; label: string }) {
  const loc = useQuery({
    queryKey: ["lead-location", leadId, label],
    queryFn: () => apiGet<{ lat: number; lng: number } | null>(`/leads/${leadId}/location`),
    staleTime: Infinity,
  });
  const point: [number, number] | null = loc.data ? [loc.data.lat, loc.data.lng] : null;
  return (
    <div className="relative rounded-lg overflow-hidden border border-slate-200 bg-slate-100 aspect-[16/9]" data-testid="lead-osm-map">
      {point ? (
        <OsmMap>
          <FitBounds points={[point]} fitKey={point.join(",")} maxZoom={14} />
          <CircleMarker center={point} radius={9} pathOptions={{ color: "#fff", weight: 2, fillColor: "#DC2626", fillOpacity: 1 }}>
            <Tooltip>{label}</Tooltip>
          </CircleMarker>
        </OsmMap>
      ) : (
        <div className="absolute inset-0 grid place-items-center p-4 text-center text-sm text-slate-500">
          {loc.isLoading ? "Finding this address on the map…" : loc.isError ? errorMessage(loc.error) : "OpenStreetMap couldn't find this address. Try a more specific location."}
        </div>
      )}
    </div>
  );
}
