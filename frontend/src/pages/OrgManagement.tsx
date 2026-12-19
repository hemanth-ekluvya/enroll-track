import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Building2, Loader2, Map, Pencil, Plus } from "lucide-react";
import { apiGet, apiPatch, apiPost } from "@/lib/api";
import { errorMessage, formatDate } from "@/lib/constants";
import type { DashboardSuper, InstitutionOut, ZoneOut } from "@/lib/types";
import { FieldError, PageHeader, UserStatusBadge } from "@/components/common";
import { SimpleSelect } from "@/components/SimpleSelect";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

function useOrgInvalidate() {
  const qc = useQueryClient();
  return () => {
    for (const k of ["institutions", "zones", "org-public", "dashboard"]) void qc.invalidateQueries({ queryKey: [k] });
  };
}

export function InstitutionsPage() {
  const invalidate = useOrgInvalidate();
  const { data } = useQuery({ queryKey: ["institutions", "all"], queryFn: () => apiGet<InstitutionOut[]>("/institutions?include_inactive=true") });
  const zones = useQuery({ queryKey: ["zones"], queryFn: () => apiGet<ZoneOut[]>("/zones") });
  const [edit, setEdit] = useState<InstitutionOut | null>(null);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: "", type: "school", location: "", zone_id: "" });
  const [error, setError] = useState("");
  const save = useMutation({
    mutationFn: () => (edit ? apiPatch(`/institutions/${edit.id}`, f) : apiPost("/institutions", f)),
    onSuccess: () => {
      toast.success(edit ? "Institution updated" : "Institution added");
      setOpen(false);
      invalidate();
    },
    onError: (e) => setError(errorMessage(e)),
  });
  const toggle = useMutation({
    mutationFn: (i: InstitutionOut) => apiPatch(`/institutions/${i.id}`, { is_active: !i.is_active }),
    onSuccess: () => { toast.success("Institution status updated"); invalidate(); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const openForm = (i: InstitutionOut | null) => {
    setEdit(i);
    setF(i ? { name: i.name, type: i.type, location: i.location, zone_id: i.zone_id } : { name: "", type: "school", location: "", zone_id: "" });
    setError("");
    setOpen(true);
  };
  return (
    <div>
      <PageHeader title="Institution Management" subtitle="Schools and colleges, their location and zone." actions={<Button className="bg-primary hover:bg-primary/90" onClick={() => openForm(null)} data-testid="institution-add-button"><Plus className="size-4" /> Add institution</Button>} />
      <div className="bg-card border border-slate-200 rounded-xl overflow-hidden">
        <Table data-testid="institutions-table">
          <TableHeader className="bg-slate-50"><TableRow><TableHead>Institution</TableHead><TableHead>Type</TableHead><TableHead>Location</TableHead><TableHead>Zone</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader>
          <TableBody>
            {(data ?? []).map((i) => (
              <TableRow key={i.id} data-testid={`institution-row-${i.id}`}>
                <TableCell className="font-medium"><span className="inline-flex items-center gap-2"><Building2 className="size-4 text-slate-400" />{i.name}</span></TableCell>
                <TableCell className="capitalize">{i.type}</TableCell>
                <TableCell className="text-sm text-slate-600">{i.location}</TableCell>
                <TableCell>{i.zone_name}</TableCell>
                <TableCell><UserStatusBadge status={i.is_active ? "active" : "deactivated"} /></TableCell>
                <TableCell className="text-right space-x-1.5">
                  <Button size="sm" variant="outline" onClick={() => openForm(i)} data-testid={`institution-edit-${i.id}`}><Pencil className="size-3.5" /> Edit</Button>
                  <Button size="sm" variant="outline" onClick={() => toggle.mutate(i)} data-testid={`institution-toggle-${i.id}`}>{i.is_active ? "Deactivate" : "Activate"}</Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg" data-testid="institution-form-dialog">
          <DialogHeader><DialogTitle>{edit ? "Edit institution" : "Add institution"}</DialogTitle></DialogHeader>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2"><Label className="mb-1.5">Name</Label><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} data-testid="institution-name-input" /></div>
            <div><Label className="mb-1.5">Type</Label><SimpleSelect value={f.type} onChange={(v) => setF({ ...f, type: v })} options={[{ value: "school", label: "School" }, { value: "college", label: "College" }]} testid="institution-type-select" /></div>
            <div><Label className="mb-1.5">Zone</Label><SimpleSelect value={f.zone_id} onChange={(v) => setF({ ...f, zone_id: v })} options={(zones.data ?? []).map((z) => ({ value: z.id, label: z.name }))} placeholder="Select zone" testid="institution-zone-select" /></div>
            <div className="sm:col-span-2"><Label className="mb-1.5">Location</Label><Input value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} data-testid="institution-location-input" /></div>
          </div>
          <FieldError message={error} testid="institution-form-error" />
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} data-testid="institution-cancel-button">Cancel</Button>
            <Button className="bg-primary hover:bg-primary/90" disabled={save.isPending} onClick={() => { if (!f.name.trim() || !f.location.trim() || !f.zone_id) return setError("Name, location and zone are required."); save.mutate(); }} data-testid="institution-save-button">
              {save.isPending && <Loader2 className="size-4 animate-spin" />} Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function ZonesPage() {
  const invalidate = useOrgInvalidate();
  const { data } = useQuery({ queryKey: ["zones", "all"], queryFn: () => apiGet<ZoneOut[]>("/zones?include_inactive=true") });
  const insts = useQuery({ queryKey: ["institutions", "all"], queryFn: () => apiGet<InstitutionOut[]>("/institutions?include_inactive=true") });
  const dash = useQuery({ queryKey: ["dashboard", "super"], queryFn: () => apiGet<DashboardSuper>("/dashboard/super") });
  const [edit, setEdit] = useState<ZoneOut | null>(null);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: "", description: "" });
  const [error, setError] = useState("");
  const save = useMutation({
    mutationFn: () => (edit ? apiPatch(`/zones/${edit.id}`, f) : apiPost("/zones", f)),
    onSuccess: () => { toast.success(edit ? "Zone updated" : "Zone created"); setOpen(false); invalidate(); },
    onError: (e) => setError(errorMessage(e)),
  });
  const toggle = useMutation({
    mutationFn: (z: ZoneOut) => apiPatch(`/zones/${z.id}`, { is_active: !z.is_active }),
    onSuccess: () => { toast.success("Zone status updated"); invalidate(); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const perf = Object.fromEntries((dash.data?.zone_performance ?? []).map((z) => [z.name, z]));
  return (
    <div>
      <PageHeader title="Zone Management" subtitle="Zones group institutions, admins and PROs. Assign admins to zones from Admin Management." actions={<Button className="bg-primary hover:bg-primary/90" onClick={() => { setEdit(null); setF({ name: "", description: "" }); setError(""); setOpen(true); }} data-testid="zone-add-button"><Plus className="size-4" /> Create zone</Button>} />
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {(data ?? []).map((z) => {
          const zi = (insts.data ?? []).filter((i) => i.zone_id === z.id);
          const p = perf[z.name];
          return (
            <div key={z.id} className="bg-card border border-slate-200 rounded-xl p-5 shadow-[0_1px_3px_rgba(15,23,42,0.06)]" data-testid={`zone-card-${z.id}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-3">
                  <span className="size-10 rounded-lg bg-blue-50 text-blue-800 grid place-items-center"><Map className="size-5" /></span>
                  <div><p className="font-heading font-bold">{z.name}</p><p className="text-xs text-slate-500">{z.description || "No description"}</p></div>
                </div>
                <UserStatusBadge status={z.is_active ? "active" : "deactivated"} />
              </div>
              <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg bg-slate-50 py-2"><p className="font-heading font-bold">{zi.length}</p><p className="text-[11px] text-slate-500">Institutions</p></div>
                <div className="rounded-lg bg-slate-50 py-2"><p className="font-heading font-bold">{p?.leads ?? 0}</p><p className="text-[11px] text-slate-500">Leads</p></div>
                <div className="rounded-lg bg-emerald-50 py-2"><p className="font-heading font-bold text-emerald-700">{p?.admissions ?? 0}</p><p className="text-[11px] text-slate-500">Admissions</p></div>
              </div>
              <ul className="mt-3 text-xs text-slate-600 space-y-1">{zi.map((i) => <li key={i.id} className="truncate">• {i.name}</li>)}</ul>
              <div className="mt-4 flex gap-2">
                <Button size="sm" variant="outline" onClick={() => { setEdit(z); setF({ name: z.name, description: z.description }); setError(""); setOpen(true); }} data-testid={`zone-edit-${z.id}`}><Pencil className="size-3.5" /> Edit</Button>
                <Button size="sm" variant="outline" onClick={() => toggle.mutate(z)} data-testid={`zone-toggle-${z.id}`}>{z.is_active ? "Deactivate" : "Activate"}</Button>
              </div>
              <p className="text-[11px] text-slate-400 mt-3">Created {formatDate(z.created_at)}</p>
            </div>
          );
        })}
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md" data-testid="zone-form-dialog">
          <DialogHeader><DialogTitle>{edit ? "Edit zone" : "Create zone"}</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div><Label className="mb-1.5">Zone name</Label><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} data-testid="zone-name-input" /></div>
            <div><Label className="mb-1.5">Description</Label><Input value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} data-testid="zone-description-input" /></div>
          </div>
          <FieldError message={error} testid="zone-form-error" />
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} data-testid="zone-cancel-button">Cancel</Button>
            <Button className="bg-primary hover:bg-primary/90" disabled={save.isPending} onClick={() => { if (f.name.trim().length < 2) return setError("Zone name is required."); save.mutate(); }} data-testid="zone-save-button">
              {save.isPending && <Loader2 className="size-4 animate-spin" />} Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
