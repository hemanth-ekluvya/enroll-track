import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowUpDown,
  BadgeCheck,
  Building2,
  CircleDashed,
  CreditCard,
  Heart,
  IndianRupee,
  Map,
  PhoneCall,
  ShieldCheck,
  UserCheck,
  Users,
  UsersRound,
} from "lucide-react";
import { apiGet } from "@/lib/api";
import { DESIGNATION_LABELS, formatINR } from "@/lib/constants";
import type { DashboardAdmin, DashboardSuper, Designation, ProPerformanceRow } from "@/lib/types";
import { PageHeader, Panel, StatCard } from "@/components/common";
import { LeadsAdmissionsBar, ModeBarChart, MonthlyTrendChart, ProBarChart, StatusPieChart } from "@/components/charts";
import ExportButtons from "@/components/ExportButtons";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

type SortKey = keyof Pick<ProPerformanceRow, "pro_name" | "total_leads" | "interested" | "initial_payments" | "final_admissions" | "conversion_rate">;

export function ProPerformanceTable({ rows, base }: { rows: ProPerformanceRow[]; base: string }) {
  const navigate = useNavigate();
  const [sort, setSort] = useState<SortKey>("final_admissions");
  const [dir, setDir] = useState<1 | -1>(-1);
  const [q, setQ] = useState("");
  const sorted = useMemo(() => {
    const f = rows.filter((r) => !q || r.pro_name.toLowerCase().includes(q.toLowerCase()) || r.zone_name.toLowerCase().includes(q.toLowerCase()));
    return [...f].sort((a, b) => {
      const av = a[sort];
      const bv = b[sort];
      return (typeof av === "string" ? av.localeCompare(String(bv)) : Number(av) - Number(bv)) * dir;
    });
  }, [rows, sort, dir, q]);
  const head = (key: SortKey, label: string, right = false) => (
    <TableHead className={right ? "text-right" : ""}>
      <button
        className="inline-flex items-center gap-1 hover:text-slate-900"
        onClick={() => {
          if (sort === key) setDir((d) => (d === 1 ? -1 : 1));
          else {
            setSort(key);
            setDir(-1);
          }
        }}
        data-testid={`pro-table-sort-${key}`}
      >
        {label} <ArrowUpDown className="size-3" />
      </button>
    </TableHead>
  );
  return (
    <div>
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search PRO or zone" className="max-w-xs mb-3" data-testid="pro-table-search-input" />
      <div className="border border-slate-200 rounded-lg overflow-hidden">
        <Table data-testid="pro-performance-table">
          <TableHeader className="bg-slate-50">
            <TableRow>
              {head("pro_name", "PRO Name")}
              <TableHead>Designation</TableHead>
              <TableHead>Zone</TableHead>
              <TableHead>Institution</TableHead>
              {head("total_leads", "Total Leads", true)}
              {head("interested", "Interested", true)}
              {head("initial_payments", "Initial Payments", true)}
              {head("final_admissions", "Final Admissions", true)}
              {head("conversion_rate", "Conversion", true)}
            </TableRow>
          </TableHeader>
          <TableBody>
            {sorted.length === 0 && (
              <TableRow><TableCell colSpan={9} className="text-center text-slate-500 py-8">No PROs found.</TableCell></TableRow>
            )}
            {sorted.map((r) => (
              <TableRow key={r.pro_id} className="cursor-pointer hover:bg-blue-50/50" onClick={() => navigate(`${base}/${r.pro_id}`)} data-testid={`pro-row-${r.pro_id}`}>
                <TableCell className="font-medium text-blue-800">{r.pro_name}</TableCell>
                <TableCell>{DESIGNATION_LABELS[r.designation as Designation] ?? r.designation}</TableCell>
                <TableCell>{r.zone_name}</TableCell>
                <TableCell className="max-w-[220px] truncate" title={r.institution_names}>{r.institution_names}</TableCell>
                <TableCell className="text-right tabular-nums">{r.total_leads}</TableCell>
                <TableCell className="text-right tabular-nums">{r.interested}</TableCell>
                <TableCell className="text-right tabular-nums">{r.initial_payments}</TableCell>
                <TableCell className="text-right tabular-nums font-semibold text-emerald-700">{r.final_admissions}</TableCell>
                <TableCell className="text-right tabular-nums">{r.conversion_rate}%</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

function Analytics({ d, base }: { d: DashboardAdmin; base: string }) {
  return (
    <>
      <div className="mt-5 grid grid-cols-1 xl:grid-cols-2 gap-4">
        <Panel title="PRO-wise admission performance" testid="chart-panel-pro"><ProBarChart data={d.pro_performance} testid="chart-pro-performance" /></Panel>
        <Panel title="Institution-wise admission performance" testid="chart-panel-institution"><LeadsAdmissionsBar data={d.institution_performance} testid="chart-institution-performance" /></Panel>
        <Panel title="Monthly lead generation & conversion" subtitle="Last 6 months" testid="chart-panel-monthly"><MonthlyTrendChart data={d.monthly} testid="chart-monthly" /></Panel>
        <Panel title="Admission status distribution" testid="chart-panel-status"><StatusPieChart data={d.status_distribution} testid="chart-status-distribution" /></Panel>
        <Panel title="Zone-wise lead performance" className="xl:col-span-2" testid="chart-panel-zone"><LeadsAdmissionsBar data={d.zone_performance} testid="chart-zone-performance" height={220} /></Panel>
      </div>
      <Panel title="PRO performance" subtitle="Click a PRO for their detailed performance" className="mt-5" testid="pro-performance-panel" actions={<ExportButtons params={{ rtype: "pro_wise" }} testid="pro-performance-export" />}>
        <ProPerformanceTable rows={d.pro_performance} base={base} />
      </Panel>
    </>
  );
}

export function AdminDashboard() {
  const navigate = useNavigate();
  const { data: d } = useQuery({ queryKey: ["dashboard", "admin"], queryFn: () => apiGet<DashboardAdmin>("/dashboard/admin") });
  const v = (n?: number) => (d ? n ?? 0 : "…");
  return (
    <div>
      <PageHeader title="Admin Dashboard" subtitle="Admissions across your assigned zone." />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4" data-testid="admin-summary-cards">
        <StatCard testid="stat-total-pros" title="Total PROs" value={v(d?.total_pros)} icon={Users} tone="navy" onClick={() => navigate("/admin/pros")} />
        <StatCard testid="stat-active-pros" title="Active PROs" value={v(d?.active_pros)} icon={UserCheck} tone="green" hint={d?.pending_approvals ? `${d.pending_approvals} pending approval` : "No pending approvals"} onClick={() => navigate("/admin/approvals")} />
        <StatCard testid="stat-total-leads" title="Total Student Leads" value={v(d?.total_leads)} icon={UsersRound} tone="total" onClick={() => navigate("/admin/leads")} />
        <StatCard testid="stat-not-initiated" title="Not Initiated" value={v(d?.not_initiated)} icon={CircleDashed} tone="slate" onClick={() => navigate("/admin/leads?status=not_initiated")} />
        <StatCard testid="stat-contacted" title="Contacted" value={v(d?.contacted)} icon={PhoneCall} tone="sky" onClick={() => navigate("/admin/leads?status=contacted")} />
        <StatCard testid="stat-interested" title="Interested" value={v(d?.interested)} icon={Heart} tone="violet" onClick={() => navigate("/admin/leads?status=interested")} />
        <StatCard testid="stat-initial-payments" title="Initial Payments" value={v(d?.initial_payments)} icon={CreditCard} tone="amber" hint={d?.pending_payments ? `${d.pending_payments} awaiting your verification` : undefined} onClick={() => navigate("/admin/admissions")} />
        <StatCard testid="stat-final-admissions" title="Final Admissions" value={v(d?.final_admissions)} icon={BadgeCheck} tone="green" />
      </div>
      {d && <Analytics d={d} base="/admin/pros" />}
    </div>
  );
}

export function SuperDashboard() {
  const navigate = useNavigate();
  const { data: d } = useQuery({ queryKey: ["dashboard", "super"], queryFn: () => apiGet<DashboardSuper>("/dashboard/super") });
  const v = (n?: number) => (d ? n ?? 0 : "…");
  const rate = d && d.total_leads ? ((d.initial_payments / d.total_leads) * 100).toFixed(1) : "0";
  return (
    <div>
      <PageHeader title="Super Admin Dashboard" subtitle="Organisation-wide admissions overview." />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4" data-testid="super-summary-cards">
        <StatCard testid="stat-total-institutions" title="Total Institutions" value={v(d?.total_institutions)} icon={Building2} tone="navy" onClick={() => navigate("/super/institutions")} />
        <StatCard testid="stat-total-zones" title="Total Zones" value={v(d?.total_zones)} icon={Map} tone="sky" onClick={() => navigate("/super/zones")} />
        <StatCard testid="stat-total-admins" title="Total Admins" value={v(d?.total_admins)} icon={ShieldCheck} tone="violet" onClick={() => navigate("/super/admins")} />
        <StatCard testid="stat-total-pros" title="Total PROs" value={v(d?.total_pros)} icon={Users} tone="navy" hint={d?.pending_approvals ? `${d.pending_approvals} pending approval` : undefined} onClick={() => navigate("/super/pros")} />
        <StatCard testid="stat-total-leads" title="Total Leads" value={v(d?.total_leads)} icon={UsersRound} tone="total" onClick={() => navigate("/super/leads")} />
        <StatCard testid="stat-interested" title="Interested Students" value={v(d?.interested)} icon={Heart} tone="violet" />
        <StatCard testid="stat-initial-payments" title="Initial Payments" value={v(d?.initial_payments)} icon={CreditCard} tone="amber" hint={`Conversion rate ${rate}%`} />
        <StatCard testid="stat-final-admissions" title="Final Admissions" value={v(d?.final_admissions)} icon={BadgeCheck} tone="green" />
      </div>
      {d && (
        <div className="mt-5 grid grid-cols-1 lg:grid-cols-[1fr_1fr_1.2fr] gap-4">
          <StatCard testid="stat-verified-collection" title="Verified collection" value={formatINR(d.payment_summary.verified_amount)} icon={IndianRupee} tone="green" hint={`${d.payment_summary.verified_count} verified payments`} />
          <StatCard testid="stat-pending-collection" title="Pending verification" value={formatINR(d.payment_summary.pending_amount)} icon={CreditCard} tone="orange" hint={`${d.payment_summary.pending_count} payments awaiting review · ${d.payment_summary.rejected_count} rejected`} onClick={() => navigate("/super/payments")} />
          <Panel title="Payments by mode" testid="chart-panel-payment-mode"><ModeBarChart data={d.payment_summary.by_mode} testid="chart-payment-mode" /></Panel>
        </div>
      )}
      {d && <Analytics d={d} base="/super/pros" />}
    </div>
  );
}
