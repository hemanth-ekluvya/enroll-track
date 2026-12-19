import { useState } from "react";
import { NavLink, Navigate, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BarChart3,
  Bell,
  Building2,
  CalendarClock,
  ChevronDown,
  ClipboardCheck,
  Clock,
  CreditCard,
  FileSearch,
  GraduationCap,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Map,
  MapPin,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  PlusCircle,
  Settings,
  ShieldCheck,
  User,
  UserCheck,
  Users,
  UsersRound,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { apiGet, apiPost } from "@/lib/api";
import { useMe } from "@/lib/hooks";
import { endSession } from "@/lib/session";
import { DESIGNATION_LABELS, ROLE_HOME, ROLE_LABELS, initials, timeAgo } from "@/lib/constants";
import type { NotificationsResponse, Role } from "@/lib/types";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { AttendanceTracker, CheckInPrompt, HeaderCheckIn } from "@/components/attendance";
import { ThemeToggle } from "@/components/ThemeToggle";
import { cn } from "@/lib/utils";

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  testid: string;
}

const NAV: Record<Role, NavItem[]> = {
  pro: [
    { to: "/pro/dashboard", label: "Dashboard", icon: LayoutDashboard, testid: "nav-dashboard" },
    { to: "/pro/leads", label: "My Leads", icon: UsersRound, testid: "nav-my-leads" },
    { to: "/pro/leads/new", label: "Add New Lead", icon: PlusCircle, testid: "nav-add-lead" },
    { to: "/pro/follow-ups", label: "Follow-ups", icon: CalendarClock, testid: "nav-follow-ups" },
    { to: "/pro/maps", label: "Maps", icon: MapPin, testid: "nav-maps" },
    { to: "/pro/attendance", label: "Check In/Out", icon: Clock, testid: "nav-check-in-out" },
    { to: "/pro/reports", label: "Reports", icon: BarChart3, testid: "nav-reports" },
    { to: "/profile", label: "My Profile", icon: User, testid: "nav-profile" },
  ],
  admin: [
    { to: "/admin/dashboard", label: "Dashboard", icon: LayoutDashboard, testid: "nav-dashboard" },
    { to: "/admin/pros", label: "PRO Management", icon: Users, testid: "nav-pro-management" },
    { to: "/admin/leads", label: "Student Leads", icon: UsersRound, testid: "nav-student-leads" },
    { to: "/admin/admissions", label: "Admission Tracking", icon: ClipboardCheck, testid: "nav-admission-tracking" },
    { to: "/admin/follow-ups", label: "Follow-ups", icon: CalendarClock, testid: "nav-follow-ups" },
    { to: "/admin/maps", label: "Maps", icon: MapPin, testid: "nav-maps" },
    { to: "/admin/attendance", label: "Attendance / Tracking", icon: Clock, testid: "nav-attendance" },
    { to: "/admin/institution-reports", label: "Institution Reports", icon: Building2, testid: "nav-institution-reports" },
    { to: "/admin/zone-reports", label: "Zone Reports", icon: Map, testid: "nav-zone-reports" },
    { to: "/admin/approvals", label: "User Approvals", icon: UserCheck, testid: "nav-user-approvals" },
    { to: "/profile", label: "Profile", icon: User, testid: "nav-profile" },
  ],
  super_admin: [
    { to: "/super/dashboard", label: "Dashboard", icon: LayoutDashboard, testid: "nav-dashboard" },
    { to: "/super/users", label: "User Management", icon: Users, testid: "nav-user-management" },
    { to: "/super/pros", label: "PRO Management", icon: UsersRound, testid: "nav-pro-management" },
    { to: "/super/admins", label: "Admin Management", icon: ShieldCheck, testid: "nav-admin-management" },
    { to: "/super/institutions", label: "Institution Management", icon: Building2, testid: "nav-institution-management" },
    { to: "/super/zones", label: "Zone Management", icon: Map, testid: "nav-zone-management" },
    { to: "/super/leads", label: "Student Leads", icon: GraduationCap, testid: "nav-student-leads" },
    { to: "/super/admissions", label: "Admission Tracking", icon: ClipboardCheck, testid: "nav-admission-tracking" },
    { to: "/super/maps", label: "Maps", icon: MapPin, testid: "nav-maps" },
    { to: "/super/attendance", label: "Attendance / Tracking", icon: Clock, testid: "nav-attendance" },
    { to: "/super/payments", label: "Payment Management", icon: CreditCard, testid: "nav-payment-management" },
    { to: "/super/reports", label: "Reports & Analytics", icon: BarChart3, testid: "nav-reports" },
    { to: "/super/settings", label: "System Settings", icon: Settings, testid: "nav-system-settings" },
    { to: "/super/audit", label: "Audit Logs", icon: FileSearch, testid: "nav-audit-logs" },
  ],
};

function Brand({ collapsed }: { collapsed?: boolean }) {
  return (
    <div className="flex items-center gap-3 px-4 h-16 border-b border-sidebar-border shrink-0">
      <img src="/logo.svg" alt="AdmitPulse" className="size-9 rounded-lg shrink-0 shadow-md shadow-black/30" />
      {!collapsed && (
        <div className="min-w-0">
          <p className="font-heading font-extrabold text-white leading-tight tracking-tight">
            Admit<span className="text-amber-500">Pulse</span>
          </p>
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-sidebar-label leading-tight mt-0.5">Admissions CRM</p>
        </div>
      )}
    </div>
  );
}

function SideNav({ role, collapsed, onNavigate }: { role: Role; collapsed?: boolean; onNavigate?: () => void }) {
  return (
    <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" data-testid="sidebar-nav">
      {NAV[role].map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.to.endsWith("/leads")}
          onClick={onNavigate}
          data-testid={item.testid}
          title={collapsed ? item.label : undefined}
          className={({ isActive }) =>
            cn(
              "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors duration-150",
              collapsed && "justify-center px-2",
              isActive
                ? "bg-amber-500 text-on-amber font-semibold shadow-sm shadow-black/30"
                : "text-sidebar-foreground hover:text-white hover:bg-sidebar-box",
            )
          }
        >
          <item.icon className="size-[18px] shrink-0" />
          {!collapsed && <span className="truncate">{item.label}</span>}
        </NavLink>
      ))}
    </nav>
  );
}

function NotificationBell() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const { data } = useQuery({
    queryKey: ["notifications"],
    queryFn: () => apiGet<NotificationsResponse>("/notifications"),
    refetchInterval: 60_000,
  });
  const readOne = useMutation({
    mutationFn: (id: string) => apiPost(`/notifications/${id}/read`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["notifications"] }),
  });
  const readAll = useMutation({
    mutationFn: () => apiPost("/notifications/read-all"),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["notifications"] }),
  });
  const unread = data?.unread_count ?? 0;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        data-testid="notification-bell-button"
        className="relative size-10 grid place-items-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors"
        aria-label="Notifications"
      >
        <Bell className="size-5" />
        {unread > 0 && (
          <span
            data-testid="notification-unread-count"
            className="absolute top-1.5 right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-amber-500 text-on-amber text-[10px] font-bold grid place-items-center ring-2 ring-card"
          >
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[360px] max-w-[calc(100vw-24px)] p-0" data-testid="notification-panel">
        <div className="flex items-center justify-between px-4 py-3 border-b">
          <p className="font-heading font-semibold text-sm">Notifications</p>
          {unread > 0 && (
            <button
              data-testid="notification-mark-all-read-button"
              onClick={() => readAll.mutate()}
              className="text-xs font-medium text-blue-700 hover:underline"
            >
              Mark all as read
            </button>
          )}
        </div>
        <div className="max-h-[400px] overflow-y-auto">
          {(data?.items ?? []).length === 0 && (
            <p className="px-4 py-8 text-center text-sm text-muted-foreground">You're all caught up.</p>
          )}
          {(data?.items ?? []).map((n) => (
            <button
              key={n.id}
              data-testid={`notification-item-${n.id}`}
              onClick={() => {
                if (!n.is_read) readOne.mutate(n.id);
                setOpen(false);
                if (n.link && n.link !== "/login") navigate(n.link);
              }}
              className={cn(
                "w-full text-left px-4 py-3 border-b last:border-b-0 hover:bg-slate-50 transition-colors flex gap-3",
                !n.is_read && "bg-blue-50/60",
              )}
            >
              <span className={cn("mt-1.5 size-2 rounded-full shrink-0", n.is_read ? "bg-transparent" : "bg-blue-600")} />
              <span className="min-w-0">
                <span className="block text-sm font-medium text-slate-900">{n.title}</span>
                <span className="block text-xs text-slate-600 mt-0.5 line-clamp-2">{n.message}</span>
                <span className="block text-[11px] text-slate-400 mt-1">{timeAgo(n.created_at)}</span>
              </span>
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

export default function AppShell({ allow }: { allow?: Role[] }) {
  const { data: me, isLoading, isError } = useMe();
  const location = useLocation();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  if (isLoading) {
    return (
      <div className="min-h-svh grid place-items-center bg-slate-50" data-testid="app-loading">
        <div className="flex flex-col items-center gap-3 text-slate-500">
          <div className="size-10 rounded-full border-4 border-blue-200 border-t-blue-700 animate-spin" />
          <p className="text-sm">Loading your workspace…</p>
        </div>
      </div>
    );
  }
  if (isError || !me) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (allow && !allow.includes(me.role)) return <Navigate to={ROLE_HOME[me.role]} replace />;

  return (
    <div className="flex h-svh bg-background overflow-hidden text-foreground">
      <aside
        data-testid="app-sidebar"
        className={cn(
          "hidden lg:flex bg-sidebar text-sidebar-foreground flex-col shrink-0 border-r border-sidebar-border transition-[width] duration-300",
          collapsed ? "w-[76px]" : "w-64",
        )}
      >
        <Brand collapsed={collapsed} />
        <SideNav role={me.role} collapsed={collapsed} />
        <div className="p-3 border-t border-sidebar-border">
          <button
            data-testid="sidebar-collapse-toggle"
            onClick={() => setCollapsed((c) => !c)}
            className={cn(
              "w-full flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-sidebar-label hover:text-white hover:bg-sidebar-box transition-colors",
              collapsed && "justify-center",
            )}
          >
            {collapsed ? <PanelLeftOpen className="size-[18px]" /> : <PanelLeftClose className="size-[18px]" />}
            {!collapsed && "Collapse sidebar"}
          </button>
        </div>
      </aside>

      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="w-72 p-0 bg-sidebar text-sidebar-foreground border-sidebar-border" showCloseButton={false}>
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <div className="flex flex-col h-full">
            <Brand />
            <SideNav role={me.role} onNavigate={() => setMobileOpen(false)} />
          </div>
        </SheetContent>
      </Sheet>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-card/90 backdrop-blur border-b border-slate-200 px-3 sm:px-6 flex items-center justify-between sticky top-0 z-30 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <button
              data-testid="mobile-menu-button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden size-10 grid place-items-center rounded-lg text-slate-600 hover:bg-slate-100"
              aria-label="Open menu"
            >
              <Menu className="size-5" />
            </button>
            <div className="min-w-0">
              <p className="text-xs text-slate-500 leading-tight hidden sm:block">{ROLE_LABELS[me.role]} workspace</p>
              <p className="font-heading font-semibold text-slate-900 truncate leading-tight">
                {me.zone_names.length ? me.zone_names.join(", ") : "All zones · Organisation-wide"}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-3">
            {me.role === "pro" && <HeaderCheckIn />}
            <ThemeToggle />
            <NotificationBell />
            <DropdownMenu>
              <DropdownMenuTrigger
                data-testid="profile-menu-trigger"
                className="flex items-center gap-2.5 rounded-lg pl-1.5 pr-2 py-1.5 hover:bg-slate-100 transition-colors"
              >
                <span className="size-9 rounded-full bg-blue-100 text-blue-800 font-semibold text-sm grid place-items-center">
                  {initials(me.full_name)}
                </span>
                <span className="hidden sm:block text-left">
                  <span className="block text-sm font-semibold leading-tight" data-testid="topbar-user-name">{me.full_name}</span>
                  <span className="block text-xs text-slate-500 leading-tight" data-testid="topbar-user-designation">
                    {DESIGNATION_LABELS[me.designation]} · {ROLE_LABELS[me.role]}
                  </span>
                </span>
                <ChevronDown className="size-4 text-slate-400 hidden sm:block" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuGroup>
                  <DropdownMenuLabel className="font-normal">
                    <p className="text-sm font-semibold">{me.full_name}</p>
                    <p className="text-xs text-muted-foreground">@{me.username}</p>
                  </DropdownMenuLabel>
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                <DropdownMenuItem data-testid="profile-menu-my-profile" onClick={() => navigate("/profile")}>
                  <User className="size-4" /> My Profile
                </DropdownMenuItem>
                <DropdownMenuItem data-testid="profile-menu-change-password" onClick={() => navigate("/profile?tab=password")}>
                  <KeyRound className="size-4" /> Change Password
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  data-testid="profile-menu-logout"
                  variant="destructive"
                  onClick={() => void endSession("/login")}
                >
                  <LogOut className="size-4" /> Logout
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>
        <main className="flex-1 overflow-y-auto" data-testid="app-main">
          <div className="mx-auto max-w-[1440px] px-3 sm:px-6 py-5 sm:py-7">
            {me.role === "pro" && (
              <>
                <AttendanceTracker />
                <CheckInPrompt />
              </>
            )}
            <Outlet context={me} />
          </div>
        </main>
      </div>
    </div>
  );
}

export function HomeRedirect() {
  const { data: me, isLoading, isError } = useMe();
  if (isLoading) return null;
  if (isError || !me) return <Navigate to="/login" replace />;
  return <Navigate to={ROLE_HOME[me.role]} replace />;
}
