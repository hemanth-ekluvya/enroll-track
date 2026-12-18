import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2, Save, Search } from "lucide-react";
import { apiGet, apiPatch } from "@/lib/api";
import { qs } from "@/lib/hooks";
import { ROLE_LABELS, errorMessage, formatDateTime } from "@/lib/constants";
import type { AppSettings, AuditOut, Paged, Role } from "@/lib/types";
import { PageHeader, Pagination, Panel } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

function SettingsForm({ initial }: { initial: AppSettings }) {
  const qc = useQueryClient();
  const [s, setS] = useState(initial);
  const save = useMutation({
    mutationFn: () => apiPatch<AppSettings>("/settings", s),
    onSuccess: (r) => { qc.setQueryData(["settings"], r); void qc.invalidateQueries({ queryKey: ["org-public"] }); toast.success("Settings saved"); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <Panel title="Organisation" testid="settings-panel">
      <div className="space-y-5 max-w-xl">
        <div><Label className="mb-1.5">Organisation name</Label><Input value={s.org_name} onChange={(e) => setS({ ...s, org_name: e.target.value })} data-testid="settings-org-name-input" /></div>
        <label className="flex items-start gap-3 cursor-pointer">
          <Checkbox checked={s.payment_verification_required} onCheckedChange={(c) => setS({ ...s, payment_verification_required: Boolean(c) })} data-testid="settings-payment-verification-checkbox" />
          <span><span className="block text-sm font-medium">Require admin verification for PRO-recorded payments</span><span className="block text-xs text-slate-500">When on, payment stages complete only after an Admin verifies the payment.</span></span>
        </label>
        <label className="flex items-start gap-3 cursor-pointer">
          <Checkbox checked={s.registration_open} onCheckedChange={(c) => setS({ ...s, registration_open: Boolean(c) })} data-testid="settings-registration-open-checkbox" />
          <span><span className="block text-sm font-medium">Allow new user registrations</span><span className="block text-xs text-slate-500">The "Create New User" form on the login page.</span></span>
        </label>
        <Button className="bg-blue-800 hover:bg-blue-900" disabled={save.isPending} onClick={() => save.mutate()} data-testid="settings-save-button">
          {save.isPending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Save settings
        </Button>
      </div>
    </Panel>
  );
}

export function SettingsPage() {
  const { data } = useQuery({ queryKey: ["settings"], queryFn: () => apiGet<AppSettings>("/settings") });
  return (
    <div>
      <PageHeader title="System Settings" subtitle="Organisation-wide configuration. Changes are audit-logged." />
      {data ? <SettingsForm initial={data} /> : <div className="h-64 bg-white border rounded-xl animate-pulse" />}
    </div>
  );
}

export function AuditLogsPage() {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const { data } = useQuery({ queryKey: ["audit", search, page], queryFn: () => apiGet<Paged<AuditOut>>(`/audit-logs${qs({ search, page, page_size: 25 })}`) });
  return (
    <div>
      <PageHeader title="Audit Logs" subtitle="Every sign-in, approval, status change, payment verification and export." />
      <div className="relative max-w-md mb-4">
        <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <Input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search user, action or details" className="pl-9 bg-white" data-testid="audit-search-input" />
      </div>
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <Table data-testid="audit-table">
          <TableHeader className="bg-slate-50"><TableRow><TableHead>When</TableHead><TableHead>User</TableHead><TableHead>Action</TableHead><TableHead>Details</TableHead><TableHead>IP</TableHead></TableRow></TableHeader>
          <TableBody>
            {(data?.items ?? []).map((a) => (
              <TableRow key={a.id}>
                <TableCell className="text-sm whitespace-nowrap">{formatDateTime(a.created_at)}</TableCell>
                <TableCell className="text-sm"><p className="font-medium">{a.actor_name}</p><p className="text-xs text-slate-500">{ROLE_LABELS[a.actor_role as Role] ?? a.actor_role}</p></TableCell>
                <TableCell><span className="font-mono text-xs bg-slate-100 rounded px-1.5 py-0.5">{a.action}</span></TableCell>
                <TableCell className="text-sm text-slate-700 max-w-[480px]">{a.details}</TableCell>
                <TableCell className="text-xs text-slate-500 font-mono">{a.ip || "—"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {data && <Pagination page={page} pageSize={25} total={data.total} onPage={setPage} testid="audit-pagination" />}
    </div>
  );
}
