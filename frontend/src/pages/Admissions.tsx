import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Check, Search, X } from "lucide-react";
import { apiGet, apiPost } from "@/lib/api";
import { qs } from "@/lib/hooks";
import { MODE_LABELS, STAGES, STATUS_LABELS, errorMessage, formatDate, formatINR } from "@/lib/constants";
import type { DashboardAdmin, LeadOut, Paged, PaymentOut } from "@/lib/types";
import { EmptyState, PageHeader, Pagination, StatusBadge, UserStatusBadge, useCurrentUser } from "@/components/common";
import { ReasonDialog, useInvalidateLeads } from "@/components/dialogs";
import { ALL, SimpleSelect } from "@/components/SimpleSelect";
import ExportButtons from "@/components/ExportButtons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

export function PaymentsTable({ defaultStatus = "" }: { defaultStatus?: string }) {
  const navigate = useNavigate();
  const me = useCurrentUser();
  const invalidate = useInvalidateLeads();
  const [status, setStatus] = useState(defaultStatus);
  const [ptype, setPtype] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [rejectId, setRejectId] = useState<string | null>(null);
  const { data, isLoading } = useQuery({
    queryKey: ["payments", status, ptype, search, page],
    queryFn: () => apiGet<Paged<PaymentOut>>(`/payments${qs({ verification_status: status, payment_type: ptype, search, page, page_size: 15 })}`),
  });
  const verify = useMutation({
    mutationFn: (id: string) => apiPost<PaymentOut>(`/payments/${id}/verify`),
    onSuccess: (p) => { toast.success(`Verified ${formatINR(p.amount)} for ${p.lead_name}`); invalidate(); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const reject = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => apiPost<PaymentOut>(`/payments/${id}/reject`, { reason }),
    onSuccess: () => { toast.success("Payment rejected"); setRejectId(null); invalidate(); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const canVerify = me.role !== "pro";
  return (
    <div>
      <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col md:flex-row gap-3 mb-4">
        <div className="relative flex-1">
          <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search student or reference number" className="pl-9" data-testid="payments-search-input" />
        </div>
        <SimpleSelect value={status || ALL} onChange={(v) => { setStatus(v === ALL ? "" : v); setPage(1); }} className="md:w-48" testid="payments-status-filter"
          options={[{ value: ALL, label: "All verification" }, { value: "pending", label: "Pending" }, { value: "verified", label: "Verified" }, { value: "rejected", label: "Rejected" }]} />
        <SimpleSelect value={ptype || ALL} onChange={(v) => { setPtype(v === ALL ? "" : v); setPage(1); }} className="md:w-44" testid="payments-type-filter"
          options={[{ value: ALL, label: "All types" }, { value: "initial", label: "Initial" }, { value: "final", label: "Final" }]} />
      </div>
      {isLoading ? <div className="h-48 bg-white border rounded-xl animate-pulse" /> : !data || data.items.length === 0 ? (
        <EmptyState title="No payments found" testid="payments-empty-state" />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <Table data-testid="payments-table">
            <TableHeader className="bg-slate-50"><TableRow>
              <TableHead>Student</TableHead><TableHead>Type</TableHead><TableHead className="text-right">Amount</TableHead><TableHead>Date</TableHead><TableHead>Reference / Mode</TableHead><TableHead>Verification</TableHead><TableHead>Recorded by</TableHead><TableHead className="text-right">Actions</TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {data.items.map((p) => (
                <TableRow key={p.id} data-testid={`payment-row-${p.id}`} className={cn(p.verification_status === "pending" && "bg-orange-50/40")}>
                  <TableCell><button className="font-medium text-blue-800 hover:underline" onClick={() => navigate(`/leads/${p.lead_id}`)}>{p.lead_name}</button></TableCell>
                  <TableCell className="capitalize">{p.payment_type}</TableCell>
                  <TableCell className="text-right tabular-nums font-semibold">{formatINR(p.amount)}</TableCell>
                  <TableCell>{formatDate(p.payment_date)}</TableCell>
                  <TableCell><p className="font-mono text-xs">{p.reference_number}</p><p className="text-xs text-slate-500">{MODE_LABELS[p.payment_mode]}</p></TableCell>
                  <TableCell>
                    <UserStatusBadge status={p.verification_status} testid={`payment-status-${p.id}`} />
                    {p.verified_by_name && <p className="text-[11px] text-slate-500 mt-1">{p.verified_by_name} · {formatDate(p.verification_date)}</p>}
                  </TableCell>
                  <TableCell className="text-sm">{p.created_by_name}</TableCell>
                  <TableCell className="text-right">
                    {canVerify && p.verification_status === "pending" ? (
                      <div className="inline-flex gap-1.5">
                        <Button size="sm" className="bg-emerald-600 hover:bg-emerald-700" disabled={verify.isPending} onClick={() => verify.mutate(p.id)} data-testid={`payment-verify-button-${p.id}`}><Check className="size-3.5" /> Verify</Button>
                        <Button size="sm" variant="outline" className="text-red-700 border-red-200" onClick={() => setRejectId(p.id)} data-testid={`payment-reject-button-${p.id}`}><X className="size-3.5" /> Reject</Button>
                      </div>
                    ) : <span className="text-xs text-slate-400">—</span>}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {data && <Pagination page={page} pageSize={15} total={data.total} onPage={setPage} testid="payments-pagination" />}
      <ReasonDialog open={rejectId !== null} onOpenChange={(o) => !o && setRejectId(null)} title="Reject payment" description="The PRO will be notified with this reason." confirmLabel="Reject payment" pending={reject.isPending} onConfirm={(reason) => rejectId && reject.mutate({ id: rejectId, reason })} testid="reject-payment-dialog" />
    </div>
  );
}

function Pipeline() {
  const navigate = useNavigate();
  const me = useCurrentUser();
  const [stage, setStage] = useState<string>("interested");
  const [page, setPage] = useState(1);
  const dash = useQuery({
    queryKey: ["dashboard", me.role === "super_admin" ? "super" : "admin"],
    queryFn: () => apiGet<DashboardAdmin>(me.role === "super_admin" ? "/dashboard/super" : "/dashboard/admin"),
  });
  const leads = useQuery({ queryKey: ["leads", "pipeline", stage, page], queryFn: () => apiGet<Paged<LeadOut>>(`/leads${qs({ status: stage, page, page_size: 12 })}`) });
  const counts: Record<string, number> = Object.fromEntries((dash.data?.status_distribution ?? []).map((s) => [s.name, s.count]));
  return (
    <div>
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        {[...STAGES, "lost" as const].map((s) => (
          <button key={s} onClick={() => { setStage(s); setPage(1); }} data-testid={`pipeline-stage-${s}`}
            className={cn("rounded-xl border bg-white p-4 text-left transition-[border-color,box-shadow] duration-150 hover:shadow-md", stage === s ? "border-blue-600 ring-2 ring-blue-100" : "border-slate-200")}>
            <p className="text-xs text-slate-500">{STATUS_LABELS[s]}</p>
            <p className="font-heading font-bold text-2xl mt-1 tabular-nums">{counts[STATUS_LABELS[s]] ?? 0}</p>
          </button>
        ))}
      </div>
      <div className="mt-4 bg-white border border-slate-200 rounded-xl overflow-hidden">
        <Table data-testid="pipeline-table">
          <TableHeader className="bg-slate-50"><TableRow><TableHead>Student</TableHead><TableHead>Institution</TableHead><TableHead>PRO</TableHead><TableHead>Status</TableHead><TableHead>Initial / Final payment</TableHead><TableHead>Next follow-up</TableHead><TableHead>Updated</TableHead></TableRow></TableHeader>
          <TableBody>
            {(leads.data?.items ?? []).length === 0 && <TableRow><TableCell colSpan={7} className="text-center py-8 text-slate-500">No leads at this stage.</TableCell></TableRow>}
            {(leads.data?.items ?? []).map((l) => (
              <TableRow key={l.id} className="cursor-pointer hover:bg-blue-50/50" onClick={() => navigate(`/leads/${l.id}`)} data-testid={`pipeline-row-${l.id}`}>
                <TableCell><p className="font-medium">{l.student_name}</p><p className="text-xs text-slate-500">{l.student_phone}</p></TableCell>
                <TableCell className="text-sm">{l.institution_name}</TableCell>
                <TableCell className="text-sm">{l.assigned_pro_name}</TableCell>
                <TableCell><StatusBadge status={l.status} /></TableCell>
                <TableCell className="text-xs capitalize">{l.initial_payment_status} / {l.final_payment_status}</TableCell>
                <TableCell className="text-sm">{formatDate(l.next_followup_date)}</TableCell>
                <TableCell className="text-sm">{formatDate(l.updated_at)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {leads.data && <Pagination page={page} pageSize={12} total={leads.data.total} onPage={setPage} testid="pipeline-pagination" />}
    </div>
  );
}

export function AdmissionTracking() {
  return (
    <div>
      <PageHeader title="Admission Tracking" subtitle="Monitor the admission pipeline and verify payments to complete stages." actions={<ExportButtons params={{ rtype: "pending_admissions" }} testid="admissions-export" />} />
      <Tabs defaultValue="pipeline">
        <TabsList>
          <TabsTrigger value="pipeline" data-testid="admissions-tab-pipeline">Pipeline</TabsTrigger>
          <TabsTrigger value="verification" data-testid="admissions-tab-verification">Payment verification</TabsTrigger>
        </TabsList>
        <TabsContent value="pipeline" className="mt-4"><Pipeline /></TabsContent>
        <TabsContent value="verification" className="mt-4"><PaymentsTable defaultStatus="pending" /></TabsContent>
      </Tabs>
    </div>
  );
}

export function PaymentsPage() {
  return (
    <div>
      <PageHeader title="Payment Management" subtitle="Initial and final payments across all institutions. Only verified payments count towards admissions." actions={<ExportButtons params={{ rtype: "payments" }} testid="payments-export" />} />
      <PaymentsTable />
    </div>
  );
}
