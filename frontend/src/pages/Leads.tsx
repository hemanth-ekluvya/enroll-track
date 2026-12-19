import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Filter, Plus, Search, X } from "lucide-react";
import { apiGet } from "@/lib/api";
import { qs } from "@/lib/hooks";
import { STATUS_LABELS } from "@/lib/constants";
import type { InstitutionOut, LeadOut, LeadStatus, Paged, ZoneOut } from "@/lib/types";
import { EmptyState, PageHeader, Pagination, SkeletonGrid, useCurrentUser } from "@/components/common";
import LeadCard from "@/components/LeadCard";
import { StatusUpdateDialog } from "@/components/dialogs";
import { ALL, SimpleSelect } from "@/components/SimpleSelect";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import ExportButtons from "@/components/ExportButtons";

const PAGE_SIZE = 9;

export function LeadsBrowser({ embedded = false, title, subtitle }: { embedded?: boolean; title?: string; subtitle?: string }) {
  const me = useCurrentUser();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [searchText, setSearchText] = useState(params.get("search") ?? "");
  const [statusLead, setStatusLead] = useState<LeadOut | null>(null);
  const f = {
    search: params.get("search") ?? "",
    status: params.get("status") ?? "",
    institution_id: params.get("institution_id") ?? "",
    zone_id: params.get("zone_id") ?? "",
    date_from: params.get("date_from") ?? "",
    date_to: params.get("date_to") ?? "",
    sort: params.get("sort") ?? "created_desc",
    page: Number(params.get("page") ?? "1"),
  };
  const update = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v && v !== ALL) next.set(k, v);
      else next.delete(k);
    }
    if (!("page" in patch)) next.delete("page");
    setParams(next, { replace: true });
  };

  const leads = useQuery({
    queryKey: ["leads", f],
    queryFn: () => apiGet<Paged<LeadOut>>(`/leads${qs({ ...f, page_size: PAGE_SIZE })}`),
  });
  const zones = useQuery({ queryKey: ["zones"], queryFn: () => apiGet<ZoneOut[]>("/zones") });
  const insts = useQuery({ queryKey: ["institutions"], queryFn: () => apiGet<InstitutionOut[]>("/institutions") });

  const visibleZones = (zones.data ?? []).filter((z) => me.role === "super_admin" || me.zone_ids.includes(z.id));
  const visibleInsts = (insts.data ?? []).filter(
    (i) =>
      (me.role === "super_admin" || (me.role === "pro" ? me.institution_ids.includes(i.id) : me.zone_ids.includes(i.zone_id))) &&
      (!f.zone_id || i.zone_id === f.zone_id),
  );
  const hasFilters = Boolean(f.search || f.status || f.institution_id || f.zone_id || f.date_from || f.date_to);

  return (
    <div>
      {!embedded && (
        <PageHeader
          title={title ?? (me.role === "pro" ? "My Leads" : "Student Leads")}
          subtitle={subtitle ?? (me.role === "pro" ? "All enquiries assigned to you." : "Every lead within your authorised scope.")}
          actions={
            <>
              <ExportButtons params={{ rtype: "leads_detailed", zone_id: f.zone_id, institution_id: f.institution_id }} testid="leads-export" />
              {me.role === "pro" && (
                <Button onClick={() => navigate("/pro/leads/new")} className="bg-primary hover:bg-primary/90" data-testid="leads-add-lead-button">
                  <Plus className="size-4" /> Add New Lead
                </Button>
              )}
            </>
          }
        />
      )}

      <div className="bg-card border border-slate-200 rounded-xl p-3 sm:p-4 shadow-[0_1px_3px_rgba(15,23,42,0.06)]" data-testid="leads-filter-bar">
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-[1.6fr_1fr_1fr_1fr_auto] gap-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              update({ search: searchText.trim() });
            }}
            className="relative"
          >
            <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              onBlur={() => searchText.trim() !== f.search && update({ search: searchText.trim() })}
              placeholder="Search by student / parent name or phone"
              className="pl-9 h-10"
              data-testid="leads-search-input"
            />
          </form>
          <SimpleSelect
            value={f.status || ALL}
            onChange={(v) => update({ status: v })}
            options={[{ value: ALL, label: "All statuses" }, ...(Object.keys(STATUS_LABELS) as LeadStatus[]).map((s) => ({ value: s, label: STATUS_LABELS[s] }))]}
            testid="leads-status-filter"
          />
          <SimpleSelect
            value={f.institution_id || ALL}
            onChange={(v) => update({ institution_id: v })}
            options={[{ value: ALL, label: "All schools / colleges" }, ...visibleInsts.map((i) => ({ value: i.id, label: i.name }))]}
            testid="leads-institution-filter"
          />
          <SimpleSelect
            value={f.zone_id || ALL}
            onChange={(v) => update({ zone_id: v, institution_id: "" })}
            options={[{ value: ALL, label: "All zones" }, ...visibleZones.map((z) => ({ value: z.id, label: z.name }))]}
            testid="leads-zone-filter"
          />
          <SimpleSelect
            value={f.sort}
            onChange={(v) => update({ sort: v })}
            options={[
              { value: "created_desc", label: "Newest first" },
              { value: "created_asc", label: "Oldest first" },
              { value: "name_asc", label: "Name A–Z" },
              { value: "status_asc", label: "By status" },
            ]}
            testid="leads-sort-select"
            className="xl:w-40"
          />
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <span className="text-xs text-slate-500 flex items-center gap-1"><Filter className="size-3.5" /> Enquiry date</span>
          <Input type="date" value={f.date_from} onChange={(e) => update({ date_from: e.target.value })} className="h-9 w-auto" data-testid="leads-date-from-input" />
          <span className="text-xs text-slate-400">to</span>
          <Input type="date" value={f.date_to} onChange={(e) => update({ date_to: e.target.value })} className="h-9 w-auto" data-testid="leads-date-to-input" />
          {hasFilters && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setSearchText("");
                setParams(new URLSearchParams(), { replace: true });
              }}
              data-testid="leads-clear-filters-button"
            >
              <X className="size-3.5" /> Clear filters
            </Button>
          )}
          <span className="ml-auto text-sm text-slate-500" data-testid="leads-total-count">
            {leads.data ? `${leads.data.total} lead${leads.data.total === 1 ? "" : "s"}` : ""}
          </span>
        </div>
      </div>

      <div className="mt-5">
        {leads.isLoading ? (
          <SkeletonGrid />
        ) : leads.isError ? (
          <EmptyState title="Couldn't load leads" message="Check your connection and try again." testid="leads-error-state" />
        ) : leads.data && leads.data.items.length === 0 ? (
          <EmptyState
            title={hasFilters ? "No leads match these filters" : "No leads yet"}
            message={hasFilters ? "Try clearing a filter or searching a different name." : me.role === "pro" ? "Add your first student enquiry to get started." : "Leads created by PROs in your scope will appear here."}
            testid="leads-empty-state"
            action={me.role === "pro" && !hasFilters ? <Button onClick={() => navigate("/pro/leads/new")} data-testid="leads-empty-add-button">Add New Lead</Button> : undefined}
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4" data-testid="leads-grid">
            {leads.data?.items.map((l) => (
              <LeadCard key={l.id} lead={l} showPro={me.role !== "pro"} onUpdateStatus={(lead) => setStatusLead(lead)} />
            ))}
          </div>
        )}
        {leads.data && (
          <Pagination page={f.page} pageSize={PAGE_SIZE} total={leads.data.total} onPage={(p) => update({ page: String(p) })} testid="leads-pagination" />
        )}
      </div>

      <StatusUpdateDialog
        lead={statusLead}
        open={statusLead !== null}
        onOpenChange={(o) => !o && setStatusLead(null)}
        onRecordPayment={(type) => statusLead && navigate(`/leads/${statusLead.id}?pay=${type}`)}
      />
    </div>
  );
}

export default function LeadsPage() {
  return <LeadsBrowser />;
}
