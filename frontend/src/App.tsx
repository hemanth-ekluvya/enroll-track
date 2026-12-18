import { Navigate, Route, Routes } from "react-router-dom";
import AppShell, { HomeRedirect } from "@/components/AppShell";
import { Toaster } from "@/components/ui/sonner";
import Login from "@/pages/Login";
import Register from "@/pages/Register";
import ProDashboard from "@/pages/ProDashboard";
import LeadsPage from "@/pages/Leads";
import AddLead from "@/pages/AddLead";
import LeadDetail from "@/pages/LeadDetail";
import FollowUps from "@/pages/FollowUps";
import Profile from "@/pages/Profile";
import Reports from "@/pages/Reports";
import { AdminDashboard, SuperDashboard } from "@/pages/Dashboards";
import UsersPage from "@/pages/Users";
import ProPerformance from "@/pages/ProPerformance";
import { InstitutionsPage, ZonesPage } from "@/pages/OrgManagement";
import { AdmissionTracking, PaymentsPage } from "@/pages/Admissions";
import { AuditLogsPage, SettingsPage } from "@/pages/System";
import MapsPage from "@/pages/Maps";
import CheckInOut from "@/pages/CheckInOut";
import AttendancePage from "@/pages/Attendance";

// One <Route> per page; BrowserRouter already wraps this in main.tsx.
export default function App() {
  return (
    <>
      <Routes>
        <Route path="/" element={<HomeRedirect />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />

        <Route element={<AppShell allow={["pro"]} />}>
          <Route path="/pro/dashboard" element={<ProDashboard />} />
          <Route path="/pro/leads" element={<LeadsPage />} />
          <Route path="/pro/leads/new" element={<AddLead />} />
          <Route path="/pro/follow-ups" element={<FollowUps />} />
          <Route path="/pro/maps" element={<MapsPage />} />
          <Route path="/pro/attendance" element={<CheckInOut />} />
          <Route path="/pro/reports" element={<Reports title="My Reports" />} />
        </Route>

        <Route element={<AppShell allow={["admin"]} />}>
          <Route path="/admin/dashboard" element={<AdminDashboard />} />
          <Route path="/admin/pros" element={<UsersPage mode="pros" />} />
          <Route path="/admin/pros/:id" element={<ProPerformance />} />
          <Route path="/admin/leads" element={<LeadsPage />} />
          <Route path="/admin/admissions" element={<AdmissionTracking />} />
          <Route path="/admin/follow-ups" element={<FollowUps />} />
          <Route path="/admin/maps" element={<MapsPage />} />
          <Route path="/admin/attendance" element={<AttendancePage />} />
          <Route path="/admin/institution-reports" element={<Reports preset="school_wise" title="Institution Reports" key="inst" />} />
          <Route path="/admin/zone-reports" element={<Reports preset="zone_wise" title="Zone Reports" key="zone" />} />
          <Route path="/admin/approvals" element={<UsersPage mode="approvals" key="approvals" />} />
        </Route>

        <Route element={<AppShell allow={["super_admin"]} />}>
          <Route path="/super/dashboard" element={<SuperDashboard />} />
          <Route path="/super/users" element={<UsersPage mode="all" key="all" />} />
          <Route path="/super/pros" element={<UsersPage mode="pros" key="pros" />} />
          <Route path="/super/pros/:id" element={<ProPerformance />} />
          <Route path="/super/admins" element={<UsersPage mode="admins" key="admins" />} />
          <Route path="/super/approvals" element={<UsersPage mode="approvals" key="sapprovals" />} />
          <Route path="/super/institutions" element={<InstitutionsPage />} />
          <Route path="/super/zones" element={<ZonesPage />} />
          <Route path="/super/leads" element={<LeadsPage />} />
          <Route path="/super/admissions" element={<AdmissionTracking />} />
          <Route path="/super/maps" element={<MapsPage />} />
          <Route path="/super/attendance" element={<AttendancePage />} />
          <Route path="/super/payments" element={<PaymentsPage />} />
          <Route path="/super/reports" element={<Reports />} />
          <Route path="/super/settings" element={<SettingsPage />} />
          <Route path="/super/audit" element={<AuditLogsPage />} />
        </Route>

        <Route element={<AppShell />}>
          <Route path="/leads/:id" element={<LeadDetail />} />
          <Route path="/profile" element={<Profile />} />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <Toaster richColors position="bottom-right" />
    </>
  );
}
