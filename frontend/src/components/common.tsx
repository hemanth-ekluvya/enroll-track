import type { ReactNode } from "react";
import { useOutletContext } from "react-router-dom";
import { Check, ChevronLeft, ChevronRight, Inbox, XCircle } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { STAGES, STATUS_BADGE, STATUS_LABELS } from "@/lib/constants";
import type { LeadStatus, UserSelf } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function useCurrentUser(): UserSelf {
  return useOutletContext<UserSelf>();
}

export function PageHeader({
  title,
  subtitle,
  actions,
  testid,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  testid?: string;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 mb-6">
      <div className="min-w-0">
        <h1 className="text-2xl sm:text-[28px] font-bold text-slate-900 tracking-tight" data-testid={testid ?? "page-title"}>
          {title}
        </h1>
        {subtitle && <p className="text-sm text-slate-500 mt-1">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

const TONES = {
  navy: { icon: "bg-blue-50 text-blue-800", bar: "bg-blue-800" },
  slate: { icon: "bg-slate-100 text-slate-600", bar: "bg-slate-400" },
  sky: { icon: "bg-sky-50 text-sky-700", bar: "bg-sky-500" },
  violet: { icon: "bg-violet-50 text-violet-700", bar: "bg-violet-500" },
  amber: { icon: "bg-amber-50 text-amber-700", bar: "bg-amber-500" },
  green: { icon: "bg-emerald-50 text-emerald-700", bar: "bg-emerald-500" },
  red: { icon: "bg-rose-50 text-rose-700", bar: "bg-rose-500" },
  orange: { icon: "bg-orange-50 text-orange-700", bar: "bg-orange-500" },
  // Filled royal headline card (palette: "Total leads card")
  total: { icon: "bg-white/15 text-white", bar: "bg-amber-500" },
} as const;
export type Tone = keyof typeof TONES;

export function StatCard({
  title,
  value,
  icon: Icon,
  tone = "navy",
  hint,
  share,
  testid,
  onClick,
}: {
  title: string;
  value: ReactNode;
  icon: LucideIcon;
  tone?: Tone;
  hint?: string;
  share?: number;
  testid: string;
  onClick?: () => void;
}) {
  const t = TONES[tone];
  const filled = tone === "total";
  return (
    <div
      data-testid={testid}
      onClick={onClick}
      className={cn(
        "relative border rounded-xl p-4 sm:p-5 shadow-[0_1px_3px_rgba(15,23,42,0.06)] overflow-hidden animate-fade-up",
        filled ? "bg-total-card border-transparent text-white" : "bg-card border-slate-200",
        onClick && "cursor-pointer hover:border-blue-300 hover:shadow-md transition-[border-color,box-shadow] duration-150",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className={cn("text-[13px] font-medium truncate", filled ? "text-white/75" : "text-slate-500")}>{title}</p>
          <p className={cn("mt-1.5 text-2xl sm:text-[28px] font-heading font-bold tabular-nums", filled ? "text-white" : "text-slate-900")} data-testid={`${testid}-value`}>
            {value}
          </p>
        </div>
        <span className={cn("size-10 rounded-lg grid place-items-center shrink-0", t.icon)}>
          <Icon className="size-5" />
        </span>
      </div>
      {share !== undefined ? (
        <div className="mt-3">
          <div className={cn("h-1.5 rounded-full overflow-hidden", filled ? "bg-white/20" : "bg-slate-100")}>
            <div className={cn("h-full rounded-full transition-[width] duration-500", t.bar)} style={{ width: `${Math.min(100, Math.max(0, share))}%` }} />
          </div>
          <p className={cn("text-[11px] mt-1.5", filled ? "text-white/75" : "text-slate-500")}>{hint ?? `${share.toFixed(0)}% of total`}</p>
        </div>
      ) : (
        hint && <p className={cn("text-xs mt-2", filled ? "text-white/75" : "text-slate-500")}>{hint}</p>
      )}
    </div>
  );
}

export function StatusBadge({ status, testid }: { status: LeadStatus; testid?: string }) {
  return (
    <span
      data-testid={testid}
      className={cn("inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap", STATUS_BADGE[status])}
    >
      {STATUS_LABELS[status]}
    </span>
  );
}

/** Horizontal 5-stage tracker. Lost leads show the reached stages greyed with a red marker. */
export function StatusTracker({ status, compact = false, testid }: { status: LeadStatus; compact?: boolean; testid?: string }) {
  const lost = status === "lost";
  const current = lost ? -1 : STAGES.indexOf(status);
  return (
    <div data-testid={testid} className="w-full">
      <div className="flex items-center">
        {STAGES.map((s, i) => {
          const done = i <= current;
          const isCurrent = i === current;
          return (
            <div key={s} className={cn("flex items-center", i < STAGES.length - 1 && "flex-1")}>
              <span
                title={STATUS_LABELS[s]}
                className={cn(
                  "grid place-items-center rounded-full shrink-0 transition-colors",
                  compact ? "size-5" : "size-7",
                  done
                    ? i === 4
                      ? "bg-emerald-500 text-white"
                      : "bg-blue-700 text-white"
                    : lost
                      ? "bg-rose-50 border border-rose-200 text-rose-300"
                      : "bg-card border-2 border-slate-200 text-slate-300",
                  isCurrent && !compact && "ring-4 ring-blue-100",
                )}
              >
                {done ? <Check className={compact ? "size-3" : "size-4"} /> : <span className={cn("rounded-full bg-current", compact ? "size-1" : "size-1.5")} />}
              </span>
              {i < STAGES.length - 1 && (
                <span className={cn("h-0.5 flex-1 mx-1", i < current ? "bg-blue-700" : lost ? "bg-rose-100" : "bg-slate-200")} />
              )}
            </div>
          );
        })}
      </div>
      {!compact && (
        <div className="mt-2 grid grid-cols-5 gap-1 text-[11px] leading-tight text-slate-500">
          {STAGES.map((s, i) => (
            <span key={s} className={cn("text-center first:text-left last:text-right", i === current && "text-blue-800 font-semibold")}>
              {STATUS_LABELS[s]}
            </span>
          ))}
        </div>
      )}
      {lost && (
        <p className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-rose-700">
          <XCircle className="size-3.5" /> Marked as Lost / Not Interested
        </p>
      )}
    </div>
  );
}

export function Pagination({
  page,
  pageSize,
  total,
  onPage,
  testid = "pagination",
}: {
  page: number;
  pageSize: number;
  total: number;
  onPage: (p: number) => void;
  testid?: string;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (total === 0) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <div className="flex items-center justify-between gap-3 pt-4" data-testid={testid}>
      <p className="text-sm text-slate-500" data-testid={`${testid}-summary`}>
        Showing <span className="font-medium text-slate-700">{from}–{to}</span> of{" "}
        <span className="font-medium text-slate-700">{total}</span>
      </p>
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)} data-testid={`${testid}-prev`}>
          <ChevronLeft className="size-4" /> Prev
        </Button>
        <span className="text-sm text-slate-600 tabular-nums">
          {page} / {pages}
        </span>
        <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)} data-testid={`${testid}-next`}>
          Next <ChevronRight className="size-4" />
        </Button>
      </div>
    </div>
  );
}

export function EmptyState({ title, message, icon: Icon = Inbox, action, testid = "empty-state" }: {
  title: string;
  message?: string;
  icon?: LucideIcon;
  action?: ReactNode;
  testid?: string;
}) {
  return (
    <div className="bg-card border border-dashed border-slate-300 rounded-xl py-12 px-6 text-center" data-testid={testid}>
      <div className="mx-auto size-12 rounded-full bg-slate-100 grid place-items-center text-slate-400">
        <Icon className="size-6" />
      </div>
      <p className="mt-3 font-heading font-semibold text-slate-800">{title}</p>
      {message && <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">{message}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Panel({ title, subtitle, actions, children, className, testid }: {
  title?: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  testid?: string;
}) {
  return (
    <section
      data-testid={testid}
      className={cn("bg-card border border-slate-200 rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.06)]", className)}
    >
      {(title || actions) && (
        <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-3 border-b border-slate-100">
          <div>
            {title && <h2 className="font-heading font-semibold text-slate-900">{title}</h2>}
            {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
          </div>
          {actions}
        </div>
      )}
      <div className="p-5">{children}</div>
    </section>
  );
}

export function SkeletonGrid({ count = 6, className = "h-56" }: { count?: number; className?: string }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4" data-testid="loading-skeleton">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className={cn("rounded-xl bg-card border border-slate-200 animate-pulse", className)} />
      ))}
    </div>
  );
}

export function FieldError({ message, testid }: { message?: string; testid?: string }) {
  if (!message) return null;
  return (
    <p className="text-xs text-red-600 mt-1" data-testid={testid}>
      {message}
    </p>
  );
}

export function UserStatusBadge({ status, testid }: { status: string; testid?: string }) {
  const map: Record<string, string> = {
    active: "bg-emerald-50 text-emerald-700 border-emerald-200",
    pending: "bg-orange-50 text-orange-700 border-orange-200",
    suspended: "bg-red-50 text-red-700 border-red-200",
    deactivated: "bg-slate-100 text-slate-600 border-slate-200",
    rejected: "bg-rose-50 text-rose-700 border-rose-200",
    verified: "bg-emerald-50 text-emerald-700 border-emerald-200",
  };
  return (
    <span data-testid={testid} className={cn("inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize", map[status] ?? map.deactivated)}>
      {status}
    </span>
  );
}
