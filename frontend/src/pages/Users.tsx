import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Ban, BarChart3, Check, KeyRound, Loader2, MoreHorizontal, Pencil, Plus, Power, Search, UserCheck, X } from "lucide-react";
import { apiGet, apiPatch, apiPost } from "@/lib/api";
import { qs } from "@/lib/hooks";
import { DESIGNATION_LABELS, PHONE_RE, ROLE_LABELS, errorMessage, formatDate } from "@/lib/constants";
import type {
  CreateUserRequest,
  Designation,
  InstitutionOut,
  MessageResponse,
  Paged,
  ResetPasswordResponse,
  UserOut,
  ZoneOut,
} from "@/lib/types";
import { EmptyState, FieldError, PageHeader, Pagination, UserStatusBadge, useCurrentUser } from "@/components/common";
import { ReasonDialog } from "@/components/dialogs";
import { ALL, SimpleSelect } from "@/components/SimpleSelect";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

type Mode = "all" | "pros" | "admins" | "approvals";

const TITLES: Record<Mode, [string, string]> = {
  all: ["User Management", "Create, edit, activate and suspend accounts; assign roles, zones and institutions."],
  pros: ["PRO Management", "Public Relations Officers and their lead ownership."],
  admins: ["Admin Management", "Zone administrators and their assigned zones."],
  approvals: ["User Approvals", "Review new registrations. Approved accounts can sign in immediately."],
};

function UserFormDialog({ open, onOpenChange, user, defaultRole }: { open: boolean; onOpenChange: (o: boolean) => void; user: UserOut | null; defaultRole: "admin" | "pro" }) {
  const qc = useQueryClient();
  const zones = useQuery({ queryKey: ["zones"], queryFn: () => apiGet<ZoneOut[]>("/zones") });
  const insts = useQuery({ queryKey: ["institutions"], queryFn: () => apiGet<InstitutionOut[]>("/institutions") });
  const [f, setF] = useState<CreateUserRequest>(() => ({
    full_name: user?.full_name ?? "",
    phone: user?.phone ?? "",
    designation: user?.designation ?? (defaultRole === "admin" ? "zonal" : "pro"),
    role: user?.role === "admin" ? "admin" : user?.role === "pro" ? "pro" : defaultRole,
    username: user?.username ?? "",
    password: "",
    zone_ids: user?.zone_ids ?? [],
    institution_ids: user?.institution_ids ?? [],
  }));
  const [error, setError] = useState("");
  const save = useMutation({
    mutationFn: () =>
      user
        ? apiPatch<UserOut>(`/users/${user.id}`, { full_name: f.full_name, phone: f.phone, designation: f.designation, role: f.role, zone_ids: f.zone_ids, institution_ids: f.institution_ids })
        : apiPost<UserOut>("/users", f),
    onSuccess: () => {
      toast.success(user ? "User updated" : "User created");
      void qc.invalidateQueries({ queryKey: ["users"] });
      void qc.invalidateQueries({ queryKey: ["dashboard"] });
      onOpenChange(false);
    },
    onError: (e) => setError(errorMessage(e)),
  });
  const toggle = (key: "zone_ids" | "institution_ids", id: string) =>
    setF((s) => ({ ...s, [key]: s[key].includes(id) ? s[key].filter((x) => x !== id) : [...s[key], id] }));
  const availInsts = (insts.data ?? []).filter((i) => f.zone_ids.length === 0 || f.zone_ids.includes(i.zone_id));
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl max-h-[90svh] overflow-y-auto" data-testid="user-form-dialog">
        <DialogHeader>
          <DialogTitle>{user ? `Edit ${user.full_name}` : "Create user"}</DialogTitle>
          <DialogDescription>System role controls access; designation is the job title only.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div><Label className="mb-1.5">Full name</Label><Input value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} data-testid="user-form-full-name-input" /></div>
          <div><Label className="mb-1.5">Phone</Label><Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} data-testid="user-form-phone-input" /></div>
          <div>
            <Label className="mb-1.5">System role</Label>
            <SimpleSelect value={f.role} onChange={(v) => setF({ ...f, role: v as "admin" | "pro" })} options={[{ value: "pro", label: "PRO" }, { value: "admin", label: "Admin" }]} testid="user-form-role-select" />
          </div>
          <div>
            <Label className="mb-1.5">Designation</Label>
            <SimpleSelect value={f.designation} onChange={(v) => setF({ ...f, designation: v as Designation })} options={Object.entries(DESIGNATION_LABELS).map(([value, label]) => ({ value, label }))} testid="user-form-designation-select" />
          </div>
          {!user && (
            <>
              <div><Label className="mb-1.5">Username</Label><Input value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} data-testid="user-form-username-input" /></div>
              <div><Label className="mb-1.5">Initial password</Label><Input type="password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} data-testid="user-form-password-input" /></div>
            </>
          )}
          <div className="sm:col-span-2">
            <Label className="mb-2">Assigned zones</Label>
            <div className="flex flex-wrap gap-3">
              {(zones.data ?? []).map((z) => (
                <label key={z.id} className="flex items-center gap-2 text-sm rounded-lg border px-3 py-2 cursor-pointer hover:bg-slate-50">
                  <Checkbox checked={f.zone_ids.includes(z.id)} onCheckedChange={() => toggle("zone_ids", z.id)} data-testid={`user-form-zone-${z.id}`} /> {z.name}
                </label>
              ))}
            </div>
          </div>
          <div className="sm:col-span-2">
            <Label className="mb-2">Assigned institutions</Label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {availInsts.map((i) => (
                <label key={i.id} className="flex items-center gap-2 text-sm rounded-lg border px-3 py-2 cursor-pointer hover:bg-slate-50">
                  <Checkbox checked={f.institution_ids.includes(i.id)} onCheckedChange={() => toggle("institution_ids", i.id)} data-testid={`user-form-institution-${i.id}`} />
                  <span className="truncate">{i.name}</span>
                </label>
              ))}
            </div>
          </div>
        </div>
        <FieldError message={error} testid="user-form-error" />
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} data-testid="user-form-cancel-button">Cancel</Button>
          <Button
            className="bg-blue-800 hover:bg-blue-900"
            disabled={save.isPending}
            data-testid="user-form-save-button"
            onClick={() => {
              setError("");
              if (f.full_name.trim().length < 2) return setError("Full name is required.");
              if (!PHONE_RE.test(f.phone.trim())) return setError("Enter a valid phone number.");
              if (!user && f.username.trim().length < 3) return setError("Username must be at least 3 characters.");
              if (!user && f.password.length < 6) return setError("Password must be at least 6 characters.");
              if (f.zone_ids.length === 0) return setError("Assign at least one zone.");
              save.mutate();
            }}
          >
            {save.isPending && <Loader2 className="size-4 animate-spin" />} {user ? "Save changes" : "Create user"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function UsersPage({ mode }: { mode: Mode }) {
  const me = useCurrentUser();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const isSuper = me.role === "super_admin";
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState(mode === "approvals" ? "pending" : "");
  const [roleFilter, setRoleFilter] = useState("");
  const [page, setPage] = useState(1);
  const [form, setForm] = useState<{ open: boolean; user: UserOut | null }>({ open: false, user: null });
  const [rejecting, setRejecting] = useState<UserOut | null>(null);
  const [tempPw, setTempPw] = useState<{ name: string; pw: string } | null>(null);
  const role = mode === "pros" ? "pro" : mode === "admins" ? "admin" : roleFilter;
  const effStatus = mode === "approvals" ? "pending" : status;
  const { data, isLoading } = useQuery({
    queryKey: ["users", mode, role, effStatus, search, page],
    queryFn: () => apiGet<Paged<UserOut>>(`/users${qs({ role, status: effStatus, search, page, page_size: 15 })}`),
  });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["users"] });
    void qc.invalidateQueries({ queryKey: ["dashboard"] });
    void qc.invalidateQueries({ queryKey: ["notifications"] });
  };
  const act = useMutation({
    mutationFn: ({ path, body }: { path: string; body?: unknown }) => apiPost<MessageResponse>(path, body),
    onSuccess: (r) => {
      toast.success(r.message);
      setRejecting(null);
      refresh();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const reset = useMutation({
    mutationFn: (u: UserOut) => apiPost<ResetPasswordResponse>(`/users/${u.id}/reset-password`, {}),
    onSuccess: (r, u) => setTempPw({ name: u.full_name, pw: r.temporary_password }),
    onError: (e) => toast.error(errorMessage(e)),
  });
  const [title, subtitle] = TITLES[mode];
  const perfBase = isSuper ? "/super/pros" : "/admin/pros";

  return (
    <div>
      <PageHeader
        title={title}
        subtitle={subtitle}
        actions={
          isSuper && mode !== "approvals" ? (
            <Button className="bg-blue-800 hover:bg-blue-900" onClick={() => setForm({ open: true, user: null })} data-testid="users-create-button">
              <Plus className="size-4" /> Create {mode === "admins" ? "Admin" : mode === "pros" ? "PRO" : "User"}
            </Button>
          ) : undefined
        }
      />
      <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col sm:flex-row gap-3 mb-4">
        <div className="relative flex-1">
          <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search name, username or phone" className="pl-9" data-testid="users-search-input" />
        </div>
        {mode !== "approvals" && (
          <SimpleSelect value={status || ALL} onChange={(v) => { setStatus(v === ALL ? "" : v); setPage(1); }} className="sm:w-48" testid="users-status-filter"
            options={[{ value: ALL, label: "All statuses" }, ...["active", "pending", "suspended", "deactivated", "rejected"].map((s) => ({ value: s, label: s[0].toUpperCase() + s.slice(1) }))]} />
        )}
        {mode === "all" && (
          <SimpleSelect value={roleFilter || ALL} onChange={(v) => { setRoleFilter(v === ALL ? "" : v); setPage(1); }} className="sm:w-44" testid="users-role-filter"
            options={[{ value: ALL, label: "All roles" }, { value: "pro", label: "PRO" }, { value: "admin", label: "Admin" }, { value: "super_admin", label: "Super Admin" }]} />
        )}
      </div>

      {isLoading ? (
        <div className="h-64 bg-white border rounded-xl animate-pulse" />
      ) : !data || data.items.length === 0 ? (
        <EmptyState title={mode === "approvals" ? "No pending registrations" : "No users found"} icon={UserCheck} testid="users-empty-state" />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <Table data-testid="users-table">
            <TableHeader className="bg-slate-50">
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Role / Designation</TableHead>
                <TableHead>Zone</TableHead>
                <TableHead>Institution</TableHead>
                {mode !== "approvals" && <TableHead className="text-right">Leads</TableHead>}
                <TableHead>Status</TableHead>
                <TableHead>{mode === "approvals" ? "Registered" : "Created"}</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.items.map((u) => (
                <TableRow key={u.id} data-testid={`user-row-${u.username}`}>
                  <TableCell>
                    <p className="font-medium text-slate-900">{u.full_name}</p>
                    <p className="text-xs text-slate-500">@{u.username} · {u.phone}</p>
                  </TableCell>
                  <TableCell>
                    <p className="text-sm">{ROLE_LABELS[u.role]}</p>
                    <p className="text-xs text-slate-500">{DESIGNATION_LABELS[u.designation]}</p>
                  </TableCell>
                  <TableCell className="text-sm">{u.zone_names.join(", ") || "—"}</TableCell>
                  <TableCell className="text-sm max-w-[220px] truncate" title={u.institution_names.join(", ")}>{u.institution_names.join(", ") || "—"}</TableCell>
                  {mode !== "approvals" && <TableCell className="text-right tabular-nums">{u.role === "pro" ? u.lead_count : "—"}</TableCell>}
                  <TableCell><UserStatusBadge status={u.status} testid={`user-status-${u.username}`} /></TableCell>
                  <TableCell className="text-sm text-slate-600">{formatDate(u.created_at)}</TableCell>
                  <TableCell className="text-right">
                    {u.status === "pending" ? (
                      <div className="inline-flex gap-1.5">
                        <Button size="sm" className="bg-emerald-600 hover:bg-emerald-700" disabled={act.isPending} onClick={() => act.mutate({ path: `/users/${u.id}/approve` })} data-testid={`user-approve-button-${u.username}`}>
                          <Check className="size-3.5" /> Approve
                        </Button>
                        <Button size="sm" variant="outline" className="text-red-700 border-red-200" onClick={() => setRejecting(u)} data-testid={`user-reject-button-${u.username}`}>
                          <X className="size-3.5" /> Reject
                        </Button>
                      </div>
                    ) : (
                      <DropdownMenu>
                        <DropdownMenuTrigger className="size-8 inline-grid place-items-center rounded-md hover:bg-slate-100" data-testid={`user-actions-${u.username}`}>
                          <MoreHorizontal className="size-4" />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-52">
                          {u.role === "pro" && (
                            <DropdownMenuItem onClick={() => navigate(`${perfBase}/${u.id}`)} data-testid={`user-action-performance-${u.username}`}>
                              <BarChart3 className="size-4" /> View performance
                            </DropdownMenuItem>
                          )}
                          {isSuper && u.role !== "super_admin" && (
                            <>
                              <DropdownMenuItem onClick={() => setForm({ open: true, user: u })} data-testid={`user-action-edit-${u.username}`}><Pencil className="size-4" /> Edit & assign</DropdownMenuItem>
                              <DropdownMenuItem onClick={() => reset.mutate(u)} data-testid={`user-action-reset-password-${u.username}`}><KeyRound className="size-4" /> Reset password</DropdownMenuItem>
                              <DropdownMenuSeparator />
                              {u.status !== "active" && (
                                <DropdownMenuItem onClick={() => act.mutate({ path: `/users/${u.id}/status`, body: { status: "active" } })} data-testid={`user-action-activate-${u.username}`}><Power className="size-4" /> Activate</DropdownMenuItem>
                              )}
                              {u.status === "active" && (
                                <DropdownMenuItem onClick={() => act.mutate({ path: `/users/${u.id}/status`, body: { status: "suspended" } })} data-testid={`user-action-suspend-${u.username}`}><Ban className="size-4" /> Suspend</DropdownMenuItem>
                              )}
                              {u.status !== "deactivated" && (
                                <DropdownMenuItem variant="destructive" onClick={() => act.mutate({ path: `/users/${u.id}/status`, body: { status: "deactivated" } })} data-testid={`user-action-deactivate-${u.username}`}><Power className="size-4" /> Deactivate</DropdownMenuItem>
                              )}
                            </>
                          )}
                          {!isSuper && u.role !== "pro" && <DropdownMenuItem disabled>No actions</DropdownMenuItem>}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {data && <Pagination page={page} pageSize={15} total={data.total} onPage={setPage} testid="users-pagination" />}

      {form.open && <UserFormDialog open={form.open} onOpenChange={(o) => setForm({ open: o, user: o ? form.user : null })} user={form.user} defaultRole={mode === "admins" ? "admin" : "pro"} />}
      <ReasonDialog
        open={rejecting !== null}
        onOpenChange={(o) => !o && setRejecting(null)}
        title={`Reject ${rejecting?.full_name ?? ""}`}
        description="The applicant will see this reason. Rejected accounts cannot sign in."
        confirmLabel="Reject registration"
        pending={act.isPending}
        onConfirm={(reason) => rejecting && act.mutate({ path: `/users/${rejecting.id}/reject`, body: { reason } })}
        testid="reject-user-dialog"
      />
      <Dialog open={tempPw !== null} onOpenChange={(o) => !o && setTempPw(null)}>
        <DialogContent className="sm:max-w-md" data-testid="temp-password-dialog">
          <DialogHeader>
            <DialogTitle>Temporary password</DialogTitle>
            <DialogDescription>Share this securely with {tempPw?.name}. It is shown only once — ask them to change it after signing in.</DialogDescription>
          </DialogHeader>
          <p className="font-mono text-lg bg-slate-100 rounded-lg px-4 py-3 text-center select-all" data-testid="temp-password-value">{tempPw?.pw}</p>
          <DialogFooter><Button onClick={() => setTempPw(null)} data-testid="temp-password-close-button">Done</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
