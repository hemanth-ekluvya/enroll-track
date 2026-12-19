import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { KeyRound, Loader2, Save, UserRound } from "lucide-react";
import { apiPatch, apiPost } from "@/lib/api";
import { DESIGNATION_LABELS, PHONE_RE, ROLE_LABELS, errorMessage, formatDateTime, initials } from "@/lib/constants";
import type { MessageResponse, UserSelf } from "@/lib/types";
import { FieldError, PageHeader, Panel, UserStatusBadge, useCurrentUser } from "@/components/common";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function Profile() {
  const me = useCurrentUser();
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "password" ? "password" : "profile";
  const [name, setName] = useState(me.full_name);
  const [phone, setPhone] = useState(me.phone);
  const [pw, setPw] = useState({ current: "", next: "", confirm: "" });
  const [error, setError] = useState("");
  const [pwError, setPwError] = useState("");

  const saveProfile = useMutation({
    mutationFn: () => apiPatch<UserSelf>("/auth/profile", { full_name: name.trim(), phone: phone.trim() }),
    onSuccess: (u) => {
      qc.setQueryData(["me"], u);
      toast.success("Profile updated");
    },
    onError: (e) => setError(errorMessage(e)),
  });
  const changePw = useMutation({
    mutationFn: () => apiPost<MessageResponse>("/auth/change-password", { current_password: pw.current, new_password: pw.next }),
    onSuccess: (r) => {
      toast.success(r.message);
      setPw({ current: "", next: "", confirm: "" });
    },
    onError: (e) => setPwError(errorMessage(e)),
  });

  return (
    <div className="max-w-4xl">
      <PageHeader title="My Profile" subtitle="Your account details and security settings." />
      <div className="bg-card border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center gap-4 mb-5">
        <span className="size-16 rounded-full bg-blue-100 text-blue-800 font-heading font-bold text-xl grid place-items-center">{initials(me.full_name)}</span>
        <div className="flex-1 min-w-0">
          <p className="font-heading font-bold text-lg" data-testid="profile-name">{me.full_name}</p>
          <p className="text-sm text-slate-500">@{me.username} · {DESIGNATION_LABELS[me.designation]} · {ROLE_LABELS[me.role]}</p>
          <p className="text-xs text-slate-500 mt-1">
            {me.zone_names.join(", ") || "All zones"} {me.institution_names.length > 0 && `· ${me.institution_names.join(", ")}`}
          </p>
        </div>
        <div className="text-right">
          <UserStatusBadge status={me.status} testid="profile-status" />
          <p className="text-xs text-slate-400 mt-1">Last login {formatDateTime(me.last_login_at)}</p>
        </div>
      </div>
      <Tabs value={tab} onValueChange={(v) => setParams(v === "password" ? { tab: "password" } : {}, { replace: true })}>
        <TabsList>
          <TabsTrigger value="profile" data-testid="profile-tab-details"><UserRound className="size-4" /> Details</TabsTrigger>
          <TabsTrigger value="password" data-testid="profile-tab-password"><KeyRound className="size-4" /> Change password</TabsTrigger>
        </TabsList>
        <TabsContent value="profile" className="mt-4">
          <Panel>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label className="mb-1.5">Full name</Label>
                <Input value={name} onChange={(e) => setName(e.target.value)} data-testid="profile-full-name-input" />
              </div>
              <div>
                <Label className="mb-1.5">Phone</Label>
                <Input value={phone} onChange={(e) => setPhone(e.target.value)} data-testid="profile-phone-input" />
              </div>
              <div>
                <Label className="mb-1.5">Username</Label>
                <Input value={me.username} readOnly className="bg-slate-50" />
              </div>
              <div>
                <Label className="mb-1.5">System role</Label>
                <Input value={ROLE_LABELS[me.role]} readOnly className="bg-slate-50" />
              </div>
            </div>
            <FieldError message={error} testid="profile-error" />
            <div className="mt-5 flex justify-end">
              <Button
                className="bg-primary hover:bg-primary/90"
                disabled={saveProfile.isPending}
                data-testid="profile-save-button"
                onClick={() => {
                  setError("");
                  if (name.trim().length < 2) return setError("Name is too short.");
                  if (!PHONE_RE.test(phone.trim())) return setError("Enter a valid phone number.");
                  saveProfile.mutate();
                }}
              >
                {saveProfile.isPending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Save profile
              </Button>
            </div>
          </Panel>
        </TabsContent>
        <TabsContent value="password" className="mt-4">
          <Panel>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <Label className="mb-1.5">Current password</Label>
                <Input type="password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} data-testid="change-password-current-input" />
              </div>
              <div>
                <Label className="mb-1.5">New password</Label>
                <Input type="password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} data-testid="change-password-new-input" />
              </div>
              <div>
                <Label className="mb-1.5">Confirm new password</Label>
                <Input type="password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} data-testid="change-password-confirm-input" />
              </div>
            </div>
            <FieldError message={pwError} testid="change-password-error" />
            <div className="mt-5 flex justify-end">
              <Button
                className="bg-primary hover:bg-primary/90"
                disabled={changePw.isPending}
                data-testid="change-password-submit-button"
                onClick={() => {
                  setPwError("");
                  if (!pw.current) return setPwError("Enter your current password.");
                  if (pw.next.length < 6) return setPwError("New password must be at least 6 characters.");
                  if (pw.next !== pw.confirm) return setPwError("Passwords do not match.");
                  changePw.mutate();
                }}
              >
                {changePw.isPending ? <Loader2 className="size-4 animate-spin" /> : <KeyRound className="size-4" />} Update password
              </Button>
            </div>
          </Panel>
        </TabsContent>
      </Tabs>
    </div>
  );
}
