import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiGet } from "@/lib/api";
import { qs } from "@/lib/hooks";
import type { InstitutionOut, ReportTable, ZoneOut } from "@/lib/types";
import { EmptyState, PageHeader, useCurrentUser } from "@/components/common";
import { ALL, SimpleSelect } from "@/components/SimpleSelect";
import ExportButtons from "@/components/ExportButtons";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

const REPORTS = [
  { value: "leads_detailed", label: "Leads (daily / weekly / monthly / yearly)" },
  { value: "pro_wise", label: "PRO-wise admissions" },
  { value: "school_wise", label: "School-wise admissions" },
  { value: "college_wise", label: "College-wise admissions" },
  { value: "zone_wise", label: "Zone-wise admissions" },
  { value: "conversion", label: "Admission conversion rate" },
  { value: "payments", label: "Payment collection" },
  { value: "pending_admissions", label: "Pending admissions" },
  { value: "lost_leads", label: "Lost leads" },
];
const PRO_REPORTS = ["leads_detailed", "conversion", "payments", "pending_admissions", "lost_leads"];

const PERIODS = [
  { value: "all", label: "All time" },
  { value: "today", label: "Today (daily)" },
  { value: "week", label: "Last 7 days (weekly)" },
  { value: "month", label: "This month (monthly)" },
  { value: "year", label: "This year (yearly)" },
  { value: "custom", label: "Custom range" },
];

export default function Reports({ preset, title }: { preset?: string; title?: string }) {
  const me = useCurrentUser();
  const [rtype, setRtype] = useState(preset ?? (me.role === "pro" ? "leads_detailed" : "pro_wise"));
  const [period, setPeriod] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [zone, setZone] = useState("");
  const [inst, setInst] = useState("");
  const zones = useQuery({ queryKey: ["zones"], queryFn: () => apiGet<ZoneOut[]>("/zones") });
  const insts = useQuery({ queryKey: ["institutions"], queryFn: () => apiGet<InstitutionOut[]>("/institutions") });
  const params = { rtype, period, date_from: period === "custom" ? from : "", date_to: period === "custom" ? to : "", zone_id: zone, institution_id: inst };
  const { data, isLoading } = useQuery({ queryKey: ["report", params], queryFn: () => apiGet<ReportTable>(`/reports/table${qs(params)}`) });
  const options = REPORTS.filter((r) => me.role !== "pro" || PRO_REPORTS.includes(r.value));
  const scopedZones = (zones.data ?? []).filter((z) => me.role === "super_admin" || me.zone_ids.includes(z.id));
  const scopedInsts = (insts.data ?? []).filter((i) => (me.role === "super_admin" || (me.role === "pro" ? me.institution_ids.includes(i.id) : me.zone_ids.includes(i.zone_id))) && (!zone || i.zone_id === zone));

  return (
    <div>
      <PageHeader title={title ?? "Reports & Analytics"} subtitle="Generated live from database records within your access scope." actions={<ExportButtons params={params} testid="report-export" />} />
      <div className="bg-white border border-slate-200 rounded-xl p-3 sm:p-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3" data-testid="report-filters">
        <SimpleSelect value={rtype} onChange={setRtype} options={options} testid="report-type-select" disabled={Boolean(preset)} />
        <SimpleSelect value={period} onChange={setPeriod} options={PERIODS} testid="report-period-select" disabled={rtype !== "leads_detailed"} />
        <SimpleSelect value={zone || ALL} onChange={(v) => { setZone(v === ALL ? "" : v); setInst(""); }} options={[{ value: ALL, label: "All zones" }, ...scopedZones.map((z) => ({ value: z.id, label: z.name }))]} testid="report-zone-filter" />
        <SimpleSelect value={inst || ALL} onChange={(v) => setInst(v === ALL ? "" : v)} options={[{ value: ALL, label: "All institutions" }, ...scopedInsts.map((i) => ({ value: i.id, label: i.name }))]} testid="report-institution-filter" />
        {period === "custom" && rtype === "leads_detailed" && (
          <div className="md:col-span-2 flex items-center gap-2">
            <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} data-testid="report-date-from-input" />
            <span className="text-xs text-slate-400">to</span>
            <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} data-testid="report-date-to-input" />
          </div>
        )}
      </div>
      <div className="mt-4 bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3 border-b flex items-center justify-between">
          <p className="font-heading font-semibold" data-testid="report-title">{data?.title ?? "Report"}</p>
          <p className="text-sm text-slate-500" data-testid="report-row-count">{data ? `${data.rows.length} rows` : ""}</p>
        </div>
        {isLoading ? <div className="h-48 animate-pulse" /> : !data || data.rows.length === 0 ? (
          <div className="p-4"><EmptyState title="No records for these filters" testid="report-empty-state" /></div>
        ) : (
          <Table data-testid="report-table">
            <TableHeader className="bg-slate-50"><TableRow>{data.columns.map((c) => <TableHead key={c.key}>{c.label}</TableHead>)}</TableRow></TableHeader>
            <TableBody>
              {data.rows.slice(0, 200).map((r, i) => (
                <TableRow key={i} className={cn(String(r.stage ?? "").startsWith("Final Conversion") && "bg-emerald-50 font-semibold")}>
                  {data.columns.map((c) => <TableCell key={c.key} className="text-sm whitespace-nowrap">{r[c.key]}</TableCell>)}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        {data && data.rows.length > 200 && <p className="px-5 py-3 text-xs text-slate-500">Showing first 200 rows — export for the full report.</p>}
      </div>
    </div>
  );
}
