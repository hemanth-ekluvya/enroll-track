import { useState } from "react";
import type { FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { Eye, EyeOff, GraduationCap, Loader2, LogIn, ShieldCheck, UserPlus } from "lucide-react";
import { apiPost } from "@/lib/api";
import { beginSession } from "@/lib/session";
import { ROLE_HOME, errorMessage } from "@/lib/constants";
import { usePublicOrg } from "@/lib/hooks";
import type { MessageResponse, UserSelf } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { queryClient } from "@/lib/queryClient";

const CAMPUS_IMG =
  "https://images.pexels.com/photos/39972075/pexels-photo-39972075.jpeg?auto=compress&cs=tinysrgb&dpr=2&h=650&w=940";

// Demo usernames only — passwords are never shipped in frontend code (see README).
const DEMO_USERS = [
  { label: "Super Admin", username: "super@123" },
  { label: "Admin", username: "admin@123" },
  { label: "PRO", username: "pro@123" },
];

export function AuthBrand({ orgName }: { orgName?: string }) {
  return (
    <div className="flex items-center gap-3">
      <div className="size-11 rounded-xl bg-gradient-to-br from-blue-600 to-blue-900 grid place-items-center shadow-lg shadow-blue-900/30">
        <GraduationCap className="size-6 text-white" />
      </div>
      <div>
        <p className="font-heading font-extrabold text-slate-900 text-lg leading-tight" data-testid="brand-name">Educare AMS</p>
        <p className="text-xs text-slate-500 leading-tight">{orgName ?? "Educare Group of Institutions"}</p>
      </div>
    </div>
  );
}

export default function Login() {
  const navigate = useNavigate();
  const { data: org } = usePublicOrg();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotUser, setForgotUser] = useState("");

  const login = useMutation({
    mutationFn: () => apiPost<UserSelf>("/auth/login", { username: username.trim(), password }),
    onSuccess: (me) => {
      beginSession();
      queryClient.setQueryData(["me"], me);
      toast.success(`Welcome back, ${me.full_name.split(" ")[0]}!`);
      navigate(ROLE_HOME[me.role], { replace: true });
    },
    onError: (e) => setError(errorMessage(e, "Unable to sign in. Please try again.")),
  });
  const forgot = useMutation({
    mutationFn: () => apiPost<MessageResponse>("/auth/forgot-password", { username: forgotUser.trim() }),
    onSuccess: (r) => {
      toast.success(r.message);
      setForgotOpen(false);
      setForgotUser("");
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) {
      setError("Please enter your username and password.");
      return;
    }
    setError("");
    login.mutate();
  };

  return (
    <div className="min-h-svh grid lg:grid-cols-[1.1fr_1fr] bg-slate-50">
      <div className="relative hidden lg:block overflow-hidden">
        <img src={CAMPUS_IMG} alt="Campus" className="absolute inset-0 size-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-br from-[#0B192C]/95 via-[#1E3A8A]/85 to-[#0B192C]/80" />
        <div className="relative z-10 h-full flex flex-col justify-between p-12 text-white">
          <div className="flex items-center gap-3">
            <div className="size-11 rounded-xl bg-white/10 border border-white/20 backdrop-blur grid place-items-center">
              <GraduationCap className="size-6" />
            </div>
            <p className="font-heading font-bold text-lg">{org?.org_name ?? "Educare Group of Institutions"}</p>
          </div>
          <div className="max-w-lg">
            <p className="text-blue-200 text-sm font-medium tracking-wide uppercase">Admission Management System</p>
            <h1 className="mt-3 text-4xl xl:text-5xl font-extrabold leading-[1.1] tracking-tight">
              Every enquiry, every follow-up, every admission — in one place.
            </h1>
            <p className="mt-5 text-blue-100/90 leading-relaxed">
              PROs track leads from first call to final payment. Zone admins see live conversion across every school and college.
            </p>
          </div>
          <div className="grid grid-cols-3 gap-4 max-w-lg">
            {[
              ["5-stage", "admission pipeline"],
              ["Verified", "payment tracking"],
              ["Role-based", "secure access"],
            ].map(([a, b]) => (
              <div key={a} className="rounded-xl bg-white/10 border border-white/15 backdrop-blur px-4 py-3">
                <p className="font-heading font-bold">{a}</p>
                <p className="text-xs text-blue-100/80">{b}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="flex items-center justify-center p-5 sm:p-10">
        <div className="w-full max-w-[420px]">
          <AuthBrand orgName={org?.org_name} />
          <div className="mt-8 bg-white border border-slate-200 rounded-2xl shadow-[0_10px_40px_-12px_rgba(15,23,42,0.18)] p-6 sm:p-8 animate-fade-up">
            <h2 className="text-2xl font-bold text-slate-900" data-testid="login-title">Sign in to your account</h2>
            <p className="text-sm text-slate-500 mt-1">Use the credentials issued by your administrator.</p>

            <form onSubmit={submit} className="mt-6 space-y-4" data-testid="login-form" noValidate>
              <div>
                <Label htmlFor="username" className="mb-1.5">Username</Label>
                <Input
                  id="username"
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Enter your username"
                  className="h-11"
                  data-testid="login-username-input"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <Label htmlFor="password">Password</Label>
                  <button
                    type="button"
                    onClick={() => {
                      setForgotUser(username);
                      setForgotOpen(true);
                    }}
                    className="text-xs font-medium text-blue-700 hover:underline"
                    data-testid="login-forgot-password-link"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <Input
                    id="password"
                    type={show ? "text" : "password"}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="h-11 pr-11"
                    data-testid="login-password-input"
                  />
                  <button
                    type="button"
                    onClick={() => setShow((s) => !s)}
                    className="absolute right-1 top-1/2 -translate-y-1/2 size-9 grid place-items-center rounded-md text-slate-500 hover:text-slate-800 hover:bg-slate-100"
                    aria-label={show ? "Hide password" : "Show password"}
                    data-testid="login-toggle-password-visibility"
                  >
                    {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
              </div>
              {error && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700" data-testid="login-error-message" role="alert">
                  {error}
                </div>
              )}
              <Button type="submit" disabled={login.isPending} className="w-full h-11 bg-blue-800 hover:bg-blue-900 text-[15px]" data-testid="login-submit-button">
                {login.isPending ? <Loader2 className="size-4 animate-spin" /> : <LogIn className="size-4" />}
                Sign in
              </Button>
            </form>

            <div className="mt-5">
              <p className="text-[11px] uppercase tracking-wider text-slate-400 font-medium mb-2 flex items-center gap-1">
                <ShieldCheck className="size-3" /> Demo accounts (fills username)
              </p>
              <div className="flex flex-wrap gap-2">
                {DEMO_USERS.map((d) => (
                  <button
                    key={d.username}
                    type="button"
                    onClick={() => {
                      setUsername(d.username);
                      setError("");
                    }}
                    className="rounded-full border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-200 hover:text-blue-800 px-3 py-1 text-xs font-medium text-slate-600 transition-colors"
                    data-testid={`login-demo-${d.label.toLowerCase().replace(" ", "-")}`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-6 pt-6 border-t border-slate-100">
              <p className="text-sm text-slate-500 text-center mb-3">New PRO or staff member?</p>
              <Button
                variant="outline"
                className="w-full h-11 border-blue-200 text-blue-800 hover:bg-blue-50"
                onClick={() => navigate("/register")}
                data-testid="login-create-user-button"
              >
                <UserPlus className="size-4" /> Create New User
              </Button>
            </div>
          </div>
          <p className="text-center text-xs text-slate-400 mt-6">
            Protected system · All activity is audit-logged ·{" "}
            <Link to="/register" className="hover:underline">Request access</Link>
          </p>
        </div>
      </div>

      <Dialog open={forgotOpen} onOpenChange={setForgotOpen}>
        <DialogContent className="sm:max-w-md" data-testid="forgot-password-dialog">
          <DialogHeader>
            <DialogTitle>Reset your password</DialogTitle>
            <DialogDescription>
              Enter your username. A Super Admin will be notified, verify your identity and issue a temporary password.
            </DialogDescription>
          </DialogHeader>
          <Input value={forgotUser} onChange={(e) => setForgotUser(e.target.value)} placeholder="Your username" data-testid="forgot-password-username-input" />
          <DialogFooter>
            <Button variant="outline" onClick={() => setForgotOpen(false)} data-testid="forgot-password-cancel-button">Cancel</Button>
            <Button
              disabled={!forgotUser.trim() || forgot.isPending}
              onClick={() => forgot.mutate()}
              className="bg-blue-800 hover:bg-blue-900"
              data-testid="forgot-password-submit-button"
            >
              {forgot.isPending && <Loader2 className="size-4 animate-spin" />} Send reset request
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
