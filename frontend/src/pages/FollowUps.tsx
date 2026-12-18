import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlarmClock, CalendarCheck, CalendarClock, CalendarDays, CheckCircle2, Search } from "lucide-react";
import { apiGet, apiPost } from "@/lib/api";
import { qs, usePublicOrg } from "@/lib/hooks";
import { CONTACT_LABELS, errorMessage, formatDate, formatDateTime } from "@/lib/constants";
import type { PagedFollowUps } from "@/lib/types";
import { EmptyState, PageHeader, Pagination, StatCard, useCurrentUser } from "@/components/common";
import { useInvalidateLeads } from "@/components/dialogs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const BUCKETS = [
  { key: "today", label: "Today", icon: CalendarDays, tone: "orange" as const },
  { key: "overdue", label: "Overdue", icon: AlarmClock, tone: "red" as const },
  { key: "upcoming", label: "Upcoming", icon: CalendarClock, tone: "navy" as const },
  { key: "completed", label: "Completed", icon: CalendarCheck, tone: "green" as const },
];

export default function FollowUps() {
  const me = useCurrentUser();
  const navigate = useNavigate();
  const invalidate = useInvalidateLeads();
  const { data: org } = usePublicOrg();
  const [bucket, setBucket] = useState("today");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const { data, isLoading } = useQuery({
    queryKey: ["follow-ups", bucket, search, page],
    queryFn: () => apiGet<PagedFollowUps>(`/follow-ups${qs({ bucket, search, page, page_size: 15 })}`),
  });
  const complete = useMutation({
    mutationFn: (id: string) => apiPost(`/follow-ups/${id}/complete`, { note: "" }),
    onSuccess: () => {
      toast.success("Follow-up marked as completed");
      invalidate();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const today = org?.today ?? "";

  return (
    <div>
      <PageHeader title="Follow-ups" subtitle={me.role === "pro" ? "Never miss a call-back. Overdue items are highlighted in red." : "Follow-up activity across your PROs."} />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {BUCKETS.map((b) => (
          <div key={b.key} className={cn("rounded-xl transition-shadow", bucket === b.key && "ring-2 ring-blue-600 ring-offset-2 ring-offset-slate-50")}>
            <StatCard
              testid={`followup-bucket-${b.key}`}
              title={b.label}
              value={data ? data.counts[b.key as keyof typeof data.counts] : "…"}
              icon={b.icon}
              tone={b.tone}
              onClick={() => {
                setBucket(b.key);
                setPage(1);
              }}
            />
          </div>
        ))}
      </div>

      <div className="mt-5 flex items-center gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search student or phone" className="pl-9 bg-white" data-testid="followups-search-input" />
        </div>
      </div>

      <div className="mt-4 bg-white border border-slate-200 rounded-xl overflow-hidden" data-testid="followups-list">
        {isLoading ? (
          <div className="h-48 animate-pulse" />
        ) : !data || data.items.length === 0 ? (
          <div className="p-4"><EmptyState title={`No ${bucket} follow-ups`} message="Schedule follow-ups from a lead's details page." testid="followups-empty-state" /></div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {data.items.map((f) => {
              const overdue = f.status === "pending" && f.followup_date < today;
              return (
                <li key={f.id} className={cn("px-4 sm:px-5 py-4 flex flex-col sm:flex-row sm:items-center gap-3", overdue && "bg-red-50/70 border-l-4 border-l-red-500")} data-testid={`followup-row-${f.id}`}>
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <button onClick={() => navigate(`/leads/${f.lead_id}`)} className="font-heading font-semibold text-slate-900 hover:text-blue-800 hover:underline" data-testid={`followup-lead-link-${f.id}`}>
                        {f.lead_name}
                      </button>
                      <span className="text-xs text-slate-500">{f.lead_phone}</span>
                      {overdue && <span className="text-[11px] font-semibold uppercase tracking-wide text-red-700 bg-red-100 rounded px-1.5 py-0.5">Overdue</span>}
                    </div>
                    <p className="text-sm text-slate-600 mt-1">{f.note}</p>
                    <p className="text-xs text-slate-500 mt-1">
                      {f.institution_name} · {CONTACT_LABELS[f.contact_method]}
                      {me.role !== "pro" && <> · PRO: {f.pro_name}</>}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 sm:text-right shrink-0">
                    <div>
                      <p className={cn("text-sm font-semibold", overdue ? "text-red-700" : "text-slate-800")}>{formatDate(f.followup_date)}</p>
                      {f.completed_at && <p className="text-xs text-emerald-700">Done {formatDateTime(f.completed_at)}</p>}
                    </div>
                    {f.status === "pending" ? (
                      <Button size="sm" variant="outline" disabled={complete.isPending} onClick={() => complete.mutate(f.id)} data-testid={`followup-complete-button-${f.id}`}>
                        <CheckCircle2 className="size-3.5" /> Mark done
                      </Button>
                    ) : (
                      <CheckCircle2 className="size-5 text-emerald-600" />
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {data && <Pagination page={page} pageSize={15} total={data.total} onPage={setPage} testid="followups-pagination" />}
    </div>
  );
}
