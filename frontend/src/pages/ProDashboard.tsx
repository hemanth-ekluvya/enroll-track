import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AlarmClock, BadgeCheck, CircleDashed, CreditCard, Heart, PhoneCall, Plus, UsersRound } from "lucide-react";
import { apiGet } from "@/lib/api";
import type { DashboardPro } from "@/lib/types";
import { PageHeader, Panel, StatCard, useCurrentUser } from "@/components/common";
import { MonthlyTrendChart, StatusPieChart } from "@/components/charts";
import { LeadsBrowser } from "@/pages/Leads";
import { Button } from "@/components/ui/button";

export default function ProDashboard() {
  const me = useCurrentUser();
  const navigate = useNavigate();
  const { data, isError } = useQuery({ queryKey: ["dashboard", "pro"], queryFn: () => apiGet<DashboardPro>("/dashboard/pro") });
  const total = data?.total ?? 0;
  const pct = (n: number) => (total ? (n / total) * 100 : 0);
  const v = (n: number | undefined) => (data ? n ?? 0 : isError ? "—" : "…");

  return (
    <div>
      <PageHeader
        title={`Good day, ${me.full_name.split(" ")[0]}`}
        subtitle={`${me.institution_names.join(" · ") || "No institution assigned"}`}
        actions={
          <Button onClick={() => navigate("/pro/leads/new")} className="bg-primary hover:bg-primary/90" data-testid="dashboard-add-lead-button">
            <Plus className="size-4" /> Add New Lead
          </Button>
        }
      />

      {data && (data.overdue_followups > 0 || data.today_followups > 0) && (
        <button
          onClick={() => navigate("/pro/follow-ups")}
          data-testid="dashboard-followup-alert"
          className="w-full mb-5 text-left rounded-xl border border-orange-200 bg-gradient-to-r from-orange-50 to-white px-4 py-3 flex items-center gap-3 hover:border-orange-300 transition-colors"
        >
          <span className="size-9 rounded-lg bg-orange-100 text-orange-700 grid place-items-center shrink-0"><AlarmClock className="size-5" /></span>
          <span className="text-sm text-slate-700">
            You have <b className="text-orange-700">{data.today_followups} follow-up{data.today_followups === 1 ? "" : "s"} due today</b>
            {data.overdue_followups > 0 && (
              <> and <b className="text-red-700">{data.overdue_followups} overdue</b></>
            )}
            . Open follow-ups →
          </span>
        </button>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3 sm:gap-4" data-testid="pro-summary-cards">
        <StatCard testid="stat-total-leads" title="Total Leads" value={v(data?.total)} icon={UsersRound} tone="total" hint={data ? `${data.lost} marked lost` : undefined} />
        <StatCard testid="stat-not-initiated" title="Not Initiated" value={v(data?.not_initiated)} icon={CircleDashed} tone="slate" share={pct(data?.not_initiated ?? 0)} onClick={() => navigate("/pro/leads?status=not_initiated")} />
        <StatCard testid="stat-contacted" title="Contacted" value={v(data?.contacted)} icon={PhoneCall} tone="sky" share={pct(data?.contacted ?? 0)} onClick={() => navigate("/pro/leads?status=contacted")} />
        <StatCard testid="stat-interested" title="Interested" value={v(data?.interested)} icon={Heart} tone="violet" share={pct(data?.interested ?? 0)} onClick={() => navigate("/pro/leads?status=interested")} />
        <StatCard testid="stat-initial-payment" title="Initial Payment Done" value={v(data?.initial_payments)} icon={CreditCard} tone="amber" share={pct(data?.initial_payments ?? 0)} hint={data?.pending_payments ? `${data.pending_payments} awaiting verification` : undefined} onClick={() => navigate("/pro/leads?status=initial_payment_done")} />
        <StatCard testid="stat-final-payment" title="Final Payment Done" value={v(data?.final_admissions)} icon={BadgeCheck} tone="green" share={pct(data?.final_admissions ?? 0)} onClick={() => navigate("/pro/leads?status=final_payment_done")} />
      </div>

      <div className="mt-5 grid grid-cols-1 xl:grid-cols-[1.6fr_1fr] gap-4">
        <Panel title="Monthly lead generation" subtitle="Last 6 months · leads created vs. initial payments verified" testid="pro-monthly-panel">
          <MonthlyTrendChart data={data?.monthly ?? []} testid="pro-monthly-chart" />
        </Panel>
        <Panel title="Status distribution" subtitle="Where your leads are right now" testid="pro-status-panel">
          <StatusPieChart data={data?.status_distribution ?? []} testid="pro-status-chart" />
        </Panel>
      </div>

      <div className="mt-8">
        <h2 className="text-lg font-bold text-slate-900 mb-3" data-testid="dashboard-leads-heading">My leads</h2>
        <LeadsBrowser embedded />
      </div>
    </div>
  );
}
