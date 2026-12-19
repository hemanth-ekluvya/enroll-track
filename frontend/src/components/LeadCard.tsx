import { useNavigate } from "react-router-dom";
import { Building2, CalendarDays, Eye, GraduationCap, MapPin, Phone, RefreshCcw, User } from "lucide-react";
import type { LeadOut } from "@/lib/types";
import { formatDate } from "@/lib/constants";
import { StatusBadge, StatusTracker } from "@/components/common";
import { Button } from "@/components/ui/button";

export default function LeadCard({
  lead,
  onUpdateStatus,
  showPro = false,
}: {
  lead: LeadOut;
  onUpdateStatus?: (lead: LeadOut) => void;
  showPro?: boolean;
}) {
  const navigate = useNavigate();
  const t = `lead-card-${lead.id}`;
  return (
    <article
      data-testid={t}
      className="group bg-card border border-slate-200 rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.06)] hover:shadow-md hover:border-blue-200 transition-[box-shadow,border-color] duration-150 flex flex-col animate-fade-up"
    >
      <div className="p-4 sm:p-5 flex-1">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="font-heading font-bold text-slate-900 truncate" data-testid={`${t}-student-name`}>
              {lead.student_name}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1">
              <User className="size-3" /> Parent: <span data-testid={`${t}-parent-name`}>{lead.parent_name}</span>
            </p>
          </div>
          <span className="text-[11px] font-mono text-slate-400 shrink-0">{lead.academic_year}</span>
        </div>

        <dl className="mt-4 grid grid-cols-2 gap-x-3 gap-y-2.5 text-[13px]">
          <div className="min-w-0">
            <dt className="text-[11px] uppercase tracking-wide text-slate-400">Student phone</dt>
            <dd className="text-slate-700 truncate flex items-center gap-1"><Phone className="size-3 text-slate-400" />{lead.student_phone}</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-[11px] uppercase tracking-wide text-slate-400">Parent phone</dt>
            <dd className="text-slate-700 truncate flex items-center gap-1"><Phone className="size-3 text-slate-400" />{lead.parent_phone}</dd>
          </div>
          <div className="min-w-0 col-span-2">
            <dt className="text-[11px] uppercase tracking-wide text-slate-400">Location</dt>
            <dd className="text-slate-700 truncate flex items-center gap-1"><MapPin className="size-3 text-slate-400" />{lead.student_location}</dd>
          </div>
          <div className="min-w-0 col-span-2">
            <dt className="text-[11px] uppercase tracking-wide text-slate-400">School / College</dt>
            <dd className="text-slate-700 truncate flex items-center gap-1" data-testid={`${t}-institution`}>
              <Building2 className="size-3 text-slate-400" />{lead.institution_name}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-[11px] uppercase tracking-wide text-slate-400">Class / Course</dt>
            <dd className="text-slate-700 truncate flex items-center gap-1"><GraduationCap className="size-3 text-slate-400" />{lead.interested_class}</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-[11px] uppercase tracking-wide text-slate-400">Created</dt>
            <dd className="text-slate-700 truncate flex items-center gap-1"><CalendarDays className="size-3 text-slate-400" />{formatDate(lead.created_at)}</dd>
          </div>
          <div className="min-w-0 col-span-2">
            <dt className="text-[11px] uppercase tracking-wide text-slate-400">Last follow-up</dt>
            <dd className="text-slate-700 truncate">
              {formatDate(lead.last_followup_at)}
              {lead.next_followup_date && (
                <span className="text-slate-500"> · next {formatDate(lead.next_followup_date)}</span>
              )}
            </dd>
          </div>
          {showPro && (
            <div className="min-w-0 col-span-2">
              <dt className="text-[11px] uppercase tracking-wide text-slate-400">Assigned PRO</dt>
              <dd className="text-slate-700 truncate" data-testid={`${t}-pro`}>{lead.assigned_pro_name} · {lead.zone_name}</dd>
            </div>
          )}
        </dl>

        <div className="mt-4 pt-4 border-t border-slate-100">
          <StatusTracker status={lead.status} compact testid={`${t}-tracker`} />
        </div>
      </div>
      <div className="px-4 sm:px-5 py-3 bg-slate-50/70 border-t border-slate-100 rounded-b-xl flex items-center justify-between gap-2">
        <StatusBadge status={lead.status} testid={`${t}-status`} />
        <div className="flex items-center gap-1.5">
          {onUpdateStatus && (
            <Button size="sm" variant="outline" onClick={() => onUpdateStatus(lead)} data-testid={`${t}-update-status-button`}>
              <RefreshCcw className="size-3.5" /> Update
            </Button>
          )}
          <Button size="sm" onClick={() => navigate(`/leads/${lead.id}`)} data-testid={`${t}-view-details-button`} className="bg-primary hover:bg-primary/90">
            <Eye className="size-3.5" /> View Details
          </Button>
        </div>
      </div>
    </article>
  );
}
