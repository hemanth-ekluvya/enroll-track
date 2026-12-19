import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, CreditCard, Loader2 } from "lucide-react";
import { apiPost } from "@/lib/api";
import { CONTACT_LABELS, MODE_LABELS, STATUS_LABELS, errorMessage, formatINR } from "@/lib/constants";
import type {
  ContactMethod,
  FollowUpCreate,
  FollowUpOut,
  LeadOut,
  LeadStatus,
  PaymentCreate,
  PaymentMode,
  PaymentOut,
  PaymentType,
} from "@/lib/types";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { SimpleSelect } from "@/components/SimpleSelect";
import { FieldError } from "@/components/common";

/** Invalidate everything that derives from leads after a write. */
export function useInvalidateLeads() {
  const qc = useQueryClient();
  return () => {
    for (const key of ["leads", "lead", "dashboard", "follow-ups", "payments", "notifications", "report"]) {
      void qc.invalidateQueries({ queryKey: [key] });
    }
  };
}

const ALL_STATUSES: LeadStatus[] = [
  "not_initiated",
  "contacted",
  "interested",
  "initial_payment_done",
  "final_payment_done",
  "lost",
];

export function StatusUpdateDialog({
  lead,
  open,
  onOpenChange,
  onRecordPayment,
}: {
  lead: LeadOut | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onRecordPayment?: (type: PaymentType) => void;
}) {
  const invalidate = useInvalidateLeads();
  const [status, setStatus] = useState<string>("");
  const [remark, setRemark] = useState("");
  const [error, setError] = useState("");
  const mutation = useMutation({
    mutationFn: () => apiPost<LeadOut>(`/leads/${lead?.id}/status`, { new_status: status, remark }),
    onSuccess: (l) => {
      toast.success(`Status updated to "${STATUS_LABELS[l.status]}"`);
      invalidate();
      setRemark("");
      setStatus("");
      onOpenChange(false);
    },
    onError: (e) => setError(errorMessage(e)),
  });
  if (!lead) return null;
  const paymentStage = status === "initial_payment_done" || status === "final_payment_done";
  const ptype: PaymentType = status === "final_payment_done" ? "final" : "initial";
  const pstate = ptype === "initial" ? lead.initial_payment_status : lead.final_payment_status;
  const options = ALL_STATUSES.filter((s) => s !== lead.status).map((s) => ({ value: s, label: STATUS_LABELS[s] }));
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        if (!o) {
          setError("");
          setStatus("");
        }
      }}
    >
      <DialogContent className="sm:max-w-md" data-testid="status-update-dialog">
        <DialogHeader>
          <DialogTitle>Update admission status</DialogTitle>
          <DialogDescription>
            {lead.student_name} · currently <span className="font-medium text-slate-700">{STATUS_LABELS[lead.status]}</span>
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div>
            <Label className="mb-1.5">New status</Label>
            <SimpleSelect
              value={status}
              onChange={(v) => {
                setStatus(v);
                setError("");
              }}
              options={options}
              placeholder="Choose the new status"
              testid="status-update-select"
            />
          </div>
          {paymentStage && pstate !== "verified" && (
            <div className="rounded-lg border border-orange-200 bg-orange-50 p-3 text-sm text-orange-900 flex gap-2" data-testid="status-payment-required-note">
              <AlertTriangle className="size-4 mt-0.5 shrink-0" />
              <div>
                {pstate === "pending" ? (
                  <p>The {ptype} payment is recorded and awaiting admin verification. This stage unlocks automatically once it is verified.</p>
                ) : (
                  <>
                    <p>A verified {ptype} payment is required for this stage. Record the payment details first — the stage advances automatically after verification.</p>
                    {onRecordPayment && (
                      <Button
                        size="sm"
                        className="mt-2 bg-orange-600 hover:bg-orange-700"
                        data-testid="status-record-payment-button"
                        onClick={() => {
                          onOpenChange(false);
                          onRecordPayment(ptype);
                        }}
                      >
                        <CreditCard className="size-3.5" /> Record {ptype} payment
                      </Button>
                    )}
                  </>
                )}
              </div>
            </div>
          )}
          <div>
            <Label className="mb-1.5">
              Remark {status === "lost" ? <span className="text-red-600">*</span> : <span className="text-slate-400">(optional)</span>}
            </Label>
            <Textarea
              value={remark}
              onChange={(e) => setRemark(e.target.value)}
              placeholder={status === "lost" ? "Why is this lead lost?" : "What happened in this interaction?"}
              data-testid="status-update-remark-input"
              rows={3}
            />
          </div>
          <FieldError message={error} testid="status-update-error" />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} data-testid="status-update-cancel-button">
            Cancel
          </Button>
          <Button
            disabled={!status || mutation.isPending || (paymentStage && pstate !== "verified")}
            onClick={() => {
              setError("");
              mutation.mutate();
            }}
            data-testid="status-update-submit-button"
            className="bg-primary hover:bg-primary/90"
          >
            {mutation.isPending && <Loader2 className="size-4 animate-spin" />} Save status
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function PaymentDialog({
  leadId,
  leadName,
  open,
  onOpenChange,
  defaultType = "initial",
  today,
}: {
  leadId: string;
  leadName: string;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  defaultType?: PaymentType;
  today: string;
}) {
  const invalidate = useInvalidateLeads();
  const [form, setForm] = useState<PaymentCreate>({
    payment_type: defaultType,
    amount: 0,
    payment_date: today,
    reference_number: "",
    payment_mode: "upi",
    note: "",
  });
  const [amountText, setAmountText] = useState("");
  const [error, setError] = useState("");
  const mutation = useMutation({
    mutationFn: (body: PaymentCreate) => apiPost<PaymentOut>(`/leads/${leadId}/payments`, body),
    onSuccess: (p) => {
      toast.success(
        p.verification_status === "verified"
          ? `Payment of ${formatINR(p.amount)} recorded and verified`
          : `Payment of ${formatINR(p.amount)} recorded — awaiting admin verification`,
      );
      invalidate();
      setAmountText("");
      setForm((f) => ({ ...f, reference_number: "", note: "" }));
      onOpenChange(false);
    },
    onError: (e) => setError(errorMessage(e)),
  });
  const submit = () => {
    const amount = Number(amountText);
    if (!amount || amount <= 0) return setError("Enter a valid amount greater than 0.");
    if (!form.reference_number.trim()) return setError("Payment reference number is required.");
    if (!form.payment_date) return setError("Payment date is required.");
    setError("");
    mutation.mutate({ ...form, amount });
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        if (o) setForm((f) => ({ ...f, payment_type: defaultType }));
        else setError("");
      }}
    >
      <DialogContent className="sm:max-w-lg" data-testid="payment-dialog">
        <DialogHeader>
          <DialogTitle>Record payment</DialogTitle>
          <DialogDescription>
            {leadName} · Only verified payments count towards completed admission stages. Never enter card numbers, UPI PINs or banking passwords.
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <Label className="mb-1.5">Payment type</Label>
            <SimpleSelect
              value={form.payment_type}
              onChange={(v) => setForm({ ...form, payment_type: v as PaymentType })}
              options={[
                { value: "initial", label: "Initial Payment" },
                { value: "final", label: "Final Payment" },
              ]}
              testid="payment-type-select"
            />
          </div>
          <div>
            <Label className="mb-1.5">Amount (₹)</Label>
            <Input
              inputMode="decimal"
              value={amountText}
              onChange={(e) => setAmountText(e.target.value.replace(/[^0-9.]/g, ""))}
              placeholder="e.g. 25000"
              data-testid="payment-amount-input"
            />
          </div>
          <div>
            <Label className="mb-1.5">Payment date</Label>
            <Input
              type="date"
              value={form.payment_date}
              max={today}
              onChange={(e) => setForm({ ...form, payment_date: e.target.value })}
              data-testid="payment-date-input"
            />
          </div>
          <div>
            <Label className="mb-1.5">Payment mode</Label>
            <SimpleSelect
              value={form.payment_mode}
              onChange={(v) => setForm({ ...form, payment_mode: v as PaymentMode })}
              options={Object.entries(MODE_LABELS).map(([value, label]) => ({ value, label }))}
              testid="payment-mode-select"
            />
          </div>
          <div className="sm:col-span-2">
            <Label className="mb-1.5">Reference number</Label>
            <Input
              value={form.reference_number}
              onChange={(e) => setForm({ ...form, reference_number: e.target.value })}
              placeholder="UTR / transaction ID / receipt number"
              data-testid="payment-reference-input"
            />
          </div>
          <div className="sm:col-span-2">
            <Label className="mb-1.5">Note <span className="text-slate-400">(optional)</span></Label>
            <Input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} data-testid="payment-note-input" />
          </div>
        </div>
        <FieldError message={error} testid="payment-error" />
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} data-testid="payment-cancel-button">Cancel</Button>
          <Button onClick={submit} disabled={mutation.isPending} data-testid="payment-submit-button" className="bg-primary hover:bg-primary/90">
            {mutation.isPending && <Loader2 className="size-4 animate-spin" />} Record payment
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function FollowUpDialog({
  leadId,
  leadName,
  open,
  onOpenChange,
  today,
}: {
  leadId: string;
  leadName: string;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  today: string;
}) {
  const invalidate = useInvalidateLeads();
  const [form, setForm] = useState<FollowUpCreate>({ note: "", followup_date: today, contact_method: "phone_call", complete_now: false });
  const [error, setError] = useState("");
  const mutation = useMutation({
    mutationFn: (body: FollowUpCreate) => apiPost<FollowUpOut>(`/leads/${leadId}/follow-ups`, body),
    onSuccess: (f) => {
      toast.success(f.status === "completed" ? "Follow-up note saved" : `Follow-up scheduled for ${f.followup_date}`);
      invalidate();
      setForm({ note: "", followup_date: today, contact_method: "phone_call", complete_now: false });
      onOpenChange(false);
    },
    onError: (e) => setError(errorMessage(e)),
  });
  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) setError(""); }}>
      <DialogContent className="sm:max-w-md" data-testid="followup-dialog">
        <DialogHeader>
          <DialogTitle>Add follow-up</DialogTitle>
          <DialogDescription>{leadName} · log a conversation or schedule the next contact.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="mb-1.5">Follow-up date</Label>
              <Input type="date" value={form.followup_date} onChange={(e) => setForm({ ...form, followup_date: e.target.value })} data-testid="followup-date-input" />
            </div>
            <div>
              <Label className="mb-1.5">Contact method</Label>
              <SimpleSelect
                value={form.contact_method}
                onChange={(v) => setForm({ ...form, contact_method: v as ContactMethod })}
                options={Object.entries(CONTACT_LABELS).map(([value, label]) => ({ value, label }))}
                testid="followup-method-select"
              />
            </div>
          </div>
          <div>
            <Label className="mb-1.5">Note</Label>
            <Textarea rows={3} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="What was discussed / what to do next" data-testid="followup-note-input" />
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
            <Checkbox checked={form.complete_now} onCheckedChange={(c) => setForm({ ...form, complete_now: Boolean(c) })} data-testid="followup-complete-now-checkbox" />
            Already done — log it as a completed follow-up
          </label>
          <FieldError message={error} testid="followup-error" />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} data-testid="followup-cancel-button">Cancel</Button>
          <Button
            disabled={mutation.isPending}
            onClick={() => {
              if (!form.note.trim()) return setError("Please add a note.");
              if (!form.followup_date) return setError("Please choose a date.");
              mutation.mutate(form);
            }}
            data-testid="followup-submit-button"
            className="bg-primary hover:bg-primary/90"
          >
            {mutation.isPending && <Loader2 className="size-4 animate-spin" />} Save follow-up
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Reason prompt reused for rejecting payments and registrations. */
export function ReasonDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  pending,
  onConfirm,
  testid,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  description: string;
  confirmLabel: string;
  pending?: boolean;
  onConfirm: (reason: string) => void;
  testid: string;
}) {
  const [reason, setReason] = useState("");
  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) setReason(""); }}>
      <DialogContent className="sm:max-w-md" data-testid={testid}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <Textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (min. 3 characters)" data-testid={`${testid}-reason-input`} />
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} data-testid={`${testid}-cancel-button`}>Cancel</Button>
          <Button
            variant="destructive"
            disabled={reason.trim().length < 3 || pending}
            onClick={() => onConfirm(reason.trim())}
            data-testid={`${testid}-confirm-button`}
          >
            {pending && <Loader2 className="size-4 animate-spin" />} {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
