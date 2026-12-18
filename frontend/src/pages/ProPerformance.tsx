import { useParams, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AlarmClock, ArrowLeft, BadgeCheck, CreditCard, Heart, IndianRupee, Percent, UsersRound } from "lucide-react";
import { apiGet } from "@/lib/api";
import { DESIGNATION_LABELS, formatINR } from "@/lib/constants";
import type { ProPerformanceDetail } from "@/lib/types";
import { EmptyState, PageHeader, Panel, StatCard, UserStatusBadge } from "@/components/common";
import { MonthlyTrendChart, StatusPieChart } from "@/components/charts";
import LeadCard from "@/components/LeadCard";
import ExportButtons from "@/components/ExportButtons";

export default function ProPerformance() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const { data: d, isLoading, isError } = useQuery({ queryKey: ["dashboard", "pro-perf", id], queryFn: () => apiGet<ProPerformanceDetail>(`/dashboard/pro-performance/${id}`) });
  if (isLoading) return <div className="h-96 bg-white border rounded-xl animate-pulse" />;
  if (isError || !d) return <EmptyState title="PRO not found" message="This PRO is outside your scope or does not exist." testid="pro-performance-not-found" />;
  const s = d.stats;
  return (
    <div>
      <button onClick={() => navigate(-1)} className="text-sm text-slate-500 hover:text-slate-800 inline-flex items-center gap-1 mb-3" data-testid="pro-performance-back-link">
        <ArrowLeft className="size-4" /> Back
      </button>
      <PageHeader
        title={d.pro.full_name}
        testid="pro-performance-name"
        subtitle={`${DESIGNATION_LABELS[d.pro.designation]} · ${d.pro.zone_names.join(", ")} · ${d.pro.institution_names.join(", ")}`}
        actions={<><UserStatusBadge status={d.pro.status} /><ExportButtons params={{ rtype: "leads_detailed", pro_id: d.pro.id }} testid="pro-performance-export" /></>}
      />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard testid="perf-total-leads" title="Total leads" value={s.total_leads} icon={UsersRound} tone="navy" hint={`${s.lost} lost`} />
        <StatCard testid="perf-interested" title="Interested" value={s.interested} icon={Heart} tone="violet" />
        <StatCard testid="perf-initial" title="Initial payments" value={s.initial_payments} icon={CreditCard} tone="amber" />
        <StatCard testid="perf-final" title="Final admissions" value={s.final_admissions} icon={BadgeCheck} tone="green" />
        <StatCard testid="perf-conversion" title="Conversion rate" value={`${s.conversion_rate}%`} icon={Percent} tone="sky" />
        <StatCard testid="perf-collection" title="Verified initial collection" value={formatINR(s.verified_amount)} icon={IndianRupee} tone="green" />
        <StatCard testid="perf-today-followups" title="Follow-ups today" value={s.today_followups} icon={AlarmClock} tone="orange" />
        <StatCard testid="perf-overdue-followups" title="Overdue follow-ups" value={s.overdue_followups} icon={AlarmClock} tone="red" />
      </div>
      <div className="mt-5 grid grid-cols-1 xl:grid-cols-[1.6fr_1fr] gap-4">
        <Panel title="Monthly performance"><MonthlyTrendChart data={d.monthly} testid="perf-monthly-chart" /></Panel>
        <Panel title="Status distribution"><StatusPieChart data={d.status_distribution} testid="perf-status-chart" /></Panel>
      </div>
      <h2 className="text-lg font-bold mt-8 mb-3">Recent leads</h2>
      {d.recent_leads.length === 0 ? (
        <EmptyState title="No leads yet" />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {d.recent_leads.map((l) => <LeadCard key={l.id} lead={l} />)}
        </div>
      )}
    </div>
  );
}
