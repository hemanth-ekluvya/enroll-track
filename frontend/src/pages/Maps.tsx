import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { CircleMarker, Tooltip } from "react-leaflet";
import { Loader2, Plus } from "lucide-react";
import { apiGet } from "@/lib/api";
import { STATUS_HEX, STATUS_LABELS } from "@/lib/constants";
import type { AttendanceOut, LeadMapItem, LeadMapResponse, LeadStatus } from "@/lib/types";
import { PageHeader, useCurrentUser } from "@/components/common";
import { ALL, SimpleSelect } from "@/components/SimpleSelect";
import { FitBounds, OsmMap } from "@/components/OsmMap";
import { formatTime } from "@/components/attendance";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const PALETTE = ["#2563EB", "#059669", "#DB2777", "#D97706", "#7C3AED", "#0891B2", "#DC2626", "#65A30D", "#4F46E5", "#EA580C", "#0D9488", "#C026D3"];
const LIVE_COLOR = "#0F172A";

type ColorBy = "status" | "pro" | "school";

/** Leads sharing one locality would stack on a single point; spread them ~300 m, stable per lead id. */
function jitter(id: string, lat: number, lng: number): [number, number] {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) | 0;
  const angle = ((h >>> 0) % 360) * (Math.PI / 180);
  const r = 0.0005 + (((h >>> 9) % 100) / 100) * 0.0025;
  return [lat + r * Math.sin(angle), lng + r * Math.cos(angle)];
}

function SegmentedToggle({ value, onChange }: { value: ColorBy; onChange: (v: ColorBy) => void }) {
  const opt = (v: ColorBy, label: string) => (
    <button
      type="button"
      onClick={() => onChange(v)}
      aria-pressed={value === v}
      data-testid={`maps-color-by-${v}`}
      className={cn("px-3 h-8 rounded-md text-sm transition-colors", value === v ? "bg-slate-900 text-white font-medium" : "text-slate-600 hover:text-slate-900")}
    >
      {label}
    </button>
  );
  return (
    <div className="flex items-center gap-1 p-1 h-10 rounded-lg border bg-white">
      {opt("pro", "By PRO")}
      {opt("school", "By school")}
    </div>
  );
}

function LiveToggle({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center gap-2.5 h-10 px-3 rounded-lg border bg-white text-sm text-slate-700 cursor-pointer select-none">
      <input type="checkbox" role="switch" className="peer sr-only" checked={on} onChange={(e) => onChange(e.target.checked)} data-testid="maps-live-toggle" />
      <span className="relative w-9 h-5 rounded-full bg-slate-200 transition-colors peer-checked:bg-emerald-500 peer-focus-visible:ring-2 peer-focus-visible:ring-blue-500 after:absolute after:top-0.5 after:left-0.5 after:size-4 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-4" />
      Live locations
    </label>
  );
}

export default function MapsPage() {
  const me = useCurrentUser();
  const navigate = useNavigate();
  const [status, setStatus] = useState(ALL);
  const [proId, setProId] = useState(ALL);
  const [schoolId, setSchoolId] = useState(ALL);
  const [superColorBy, setSuperColorBy] = useState<ColorBy>("pro");
  const [showLive, setShowLive] = useState(false);

  const colorBy: ColorBy = me.role === "pro" ? "status" : me.role === "admin" ? "pro" : superColorBy;

  const leads = useQuery({
    queryKey: ["leads", "map"],
    queryFn: () => apiGet<LeadMapResponse>("/leads/map"),
    // The server looks up new places at ~1/s in the background; poll until it's done.
    refetchInterval: (q) => (q.state.data?.pending ? 3000 : false),
  });
  const live = useQuery({
    queryKey: ["attendance", "live"],
    queryFn: () => apiGet<AttendanceOut[]>("/attendance?status=live"),
    enabled: showLive && me.role !== "pro",
    refetchInterval: 30_000,
  });

  const all = useMemo(() => leads.data?.items ?? [], [leads.data]);
  const pending = leads.data?.pending ?? 0;

  // Filter options come from the leads themselves, so each role only ever sees its own scope.
  const pros = useMemo(() => uniqueBy(all, (l) => l.assigned_pro_id, (l) => l.assigned_pro_name || "Unassigned"), [all]);
  const schools = useMemo(() => uniqueBy(all, (l) => l.institution_id, (l) => l.institution_name || "Unknown"), [all]);

  const visible = all.filter(
    (l) => (status === ALL || l.status === status) && (proId === ALL || l.assigned_pro_id === proId) && (schoolId === ALL || l.institution_id === schoolId),
  );

  const groupOf = (l: LeadMapItem) => (colorBy === "status" ? l.status : colorBy === "pro" ? l.assigned_pro_id : l.institution_id);
  const legend = useMemo(() => {
    if (colorBy === "status") {
      return (Object.keys(STATUS_LABELS) as LeadStatus[]).map((s) => ({ id: s, label: STATUS_LABELS[s], color: STATUS_HEX[STATUS_LABELS[s]] }));
    }
    return (colorBy === "pro" ? pros : schools).map((g, i) => ({ ...g, color: PALETTE[i % PALETTE.length] }));
  }, [colorBy, pros, schools]);
  const colorById = Object.fromEntries(legend.map((g) => [g.id, g.color]));
  const usedIds = new Set(visible.map(groupOf));

  const pins = visible.flatMap((l) => (l.lat !== null && l.lng !== null ? [{ lead: l, pos: jitter(l.id, l.lat, l.lng), color: colorById[groupOf(l)] ?? "#64748b" }] : []));
  const unlocated = visible.filter((l) => l.located && l.lat === null).length;
  const liveSessions = showLive ? (live.data ?? []).filter((s) => proId === ALL || s.pro_id === proId) : [];

  const fitPoints = [...pins.map((p) => p.pos), ...liveSessions.map((s) => [s.last_point.lat, s.last_point.lng] as [number, number])];
  const fitKey = `${pins.map((p) => p.lead.id).join(",")}|${liveSessions.map((s) => s.id).join(",")}`;

  const subtitle =
    me.role === "pro"
      ? "Every lead you handle, pinned where it came from."
      : me.role === "admin"
        ? "Every lead your team handles — each PRO in their own colour."
        : "Every lead in the network — colour by PRO or by school.";

  const statusOptions = [{ value: ALL, label: "All statuses" }, ...Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label }))];

  return (
    <div>
      <PageHeader
        title="Maps"
        subtitle={subtitle}
        actions={
          <>
            {me.role === "super_admin" && <SegmentedToggle value={superColorBy} onChange={setSuperColorBy} />}
            {me.role === "super_admin" && (
              <SimpleSelect
                value={schoolId}
                onChange={setSchoolId}
                options={[{ value: ALL, label: "All schools" }, ...schools.map((s) => ({ value: s.id, label: s.label }))]}
                testid="maps-filter-school"
                className="w-52"
              />
            )}
            {me.role !== "pro" && (
              <SimpleSelect
                value={proId}
                onChange={setProId}
                options={[{ value: ALL, label: "All PROs" }, ...pros.map((p) => ({ value: p.id, label: p.label }))]}
                testid="maps-filter-pro"
                className="w-48"
              />
            )}
            <SimpleSelect value={status} onChange={setStatus} options={statusOptions} testid="maps-filter-status" className="w-48" />
            {me.role !== "pro" && <LiveToggle on={showLive} onChange={setShowLive} />}
            {me.role === "pro" && (
              <Button onClick={() => navigate("/pro/leads/new")} className="h-10" data-testid="maps-add-lead">
                <Plus className="size-4" /> Add Lead
              </Button>
            )}
          </>
        }
      />

      <div className="relative rounded-xl border bg-slate-100 overflow-hidden h-[calc(100vh-220px)] min-h-[480px]" data-testid="maps-canvas">
        <OsmMap>
          <FitBounds points={fitPoints} fitKey={fitKey} maxZoom={14} />
          {pins.map(({ lead, pos, color }) => (
            <CircleMarker
              key={lead.id}
              center={pos}
              radius={7}
              pathOptions={{ color: "#ffffff", weight: 2, fillColor: color, fillOpacity: 1 }}
              eventHandlers={{ click: () => navigate(`/leads/${lead.id}`) }}
            >
              <Tooltip direction="top" offset={[0, -8]}>
                <LeadPopup lead={lead} />
              </Tooltip>
            </CircleMarker>
          ))}
          {liveSessions.map((s) => (
            <CircleMarker
              key={s.id}
              center={[s.last_point.lat, s.last_point.lng]}
              radius={10}
              pathOptions={{ color: "#10B981", weight: 4, fillColor: LIVE_COLOR, fillOpacity: 1 }}
            >
              <Tooltip direction="top" offset={[0, -10]}>
                <div className="text-xs">
                  <p className="font-semibold text-slate-900">{s.pro_name} · live</p>
                  <p className="text-slate-600">Checked in {formatTime(s.check_in_at)} · last seen {formatTime(s.last_point.at)}</p>
                  {s.check_in_address && <p className="text-slate-500">From {s.check_in_address.short}</p>}
                </div>
              </Tooltip>
            </CircleMarker>
          ))}
        </OsmMap>

        {leads.isError && (
          <div className="absolute inset-0 z-[1000] grid place-items-center p-6 text-center text-sm text-slate-600 bg-slate-50">Could not load leads. Please refresh.</div>
        )}
        {leads.isLoading && (
          <div className="absolute inset-0 z-[1000] grid place-items-center text-slate-500 bg-slate-50/60">
            <Loader2 className="size-6 animate-spin" />
          </div>
        )}

        {(pending > 0 || unlocated > 0) && (
          <div className="absolute top-3 right-3 z-[1000] rounded-lg bg-white/95 shadow px-3 py-1.5 text-xs text-slate-600" data-testid="maps-geocode-status">
            {pending > 0 ? `Locating ${pending} place${pending === 1 ? "" : "s"}…` : `${unlocated} lead${unlocated === 1 ? "" : "s"} with an address OpenStreetMap couldn't find`}
          </div>
        )}

        {legend.length > 0 && (
          <div className="absolute bottom-6 left-3 z-[1000] rounded-lg bg-white/95 shadow px-3 py-2.5 max-h-[45%] overflow-y-auto" data-testid="maps-legend">
            <p className="text-[11px] font-semibold tracking-widest text-slate-400 uppercase mb-1.5">
              {colorBy === "status" ? "Status" : colorBy === "pro" ? "PRO" : "School"}
            </p>
            <ul className="space-y-1">
              {legend
                .filter((g) => colorBy === "status" || usedIds.has(g.id))
                .map((g) => (
                  <li key={g.id} className="flex items-center gap-2 text-xs text-slate-700">
                    <span className="size-2.5 rounded-full shrink-0" style={{ background: g.color }} />
                    {g.label}
                  </li>
                ))}
              {liveSessions.length > 0 && (
                <li className="flex items-center gap-2 text-xs text-slate-700 pt-1 border-t mt-1">
                  <span className="size-2.5 rounded-full shrink-0 ring-2 ring-emerald-500" style={{ background: LIVE_COLOR }} />
                  PRO live location ({liveSessions.length})
                </li>
              )}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}

function LeadPopup({ lead }: { lead: LeadMapItem }) {
  return (
    <div className="min-w-[200px] max-w-[260px] whitespace-normal leading-snug">
      <p className="font-semibold text-sm text-slate-900">{lead.student_name}</p>
      <p className="flex items-center gap-1.5 text-xs text-slate-700 mt-0.5 mb-1.5">
        <span className="size-2 rounded-full" style={{ background: STATUS_HEX[STATUS_LABELS[lead.status]] }} />
        {STATUS_LABELS[lead.status]}
      </p>
      <p className="text-xs text-slate-600">📍 {lead.student_location}</p>
      <p className="text-xs text-slate-600">🎓 {lead.interested_class} · {lead.institution_name}</p>
      <p className="text-xs text-slate-600">👤 PRO: {lead.assigned_pro_name || "Unassigned"}</p>
      <p className="text-xs text-slate-600">📞 {lead.student_phone}</p>
      <p className="text-[11px] text-slate-400 mt-1.5">Click the pin to open this lead</p>
    </div>
  );
}

function uniqueBy(leads: LeadMapItem[], id: (l: LeadMapItem) => string, label: (l: LeadMapItem) => string) {
  const seen = new Map<string, string>();
  for (const l of leads) if (!seen.has(id(l))) seen.set(id(l), label(l));
  return [...seen].map(([id, label]) => ({ id, label })).sort((a, b) => a.label.localeCompare(b.label));
}
