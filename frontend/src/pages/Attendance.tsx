import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { MapPin } from "lucide-react";
import { apiGet } from "@/lib/api";
import { qs } from "@/lib/hooks";
import type { AttendanceOut, InstitutionOut } from "@/lib/types";
import { PageHeader, useCurrentUser } from "@/components/common";
import { ALL, SimpleSelect } from "@/components/SimpleSelect";
import { RouteMapDialog, formatDuration, formatKm, formatTime, sessionDate } from "@/components/attendance";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

/** "2026-12-17" (local day) -> ISO instant at the start / end of that day in the viewer's timezone. */
const dayStart = (d: string) => (d ? new Date(`${d}T00:00:00`).toISOString() : "");
const dayEnd = (d: string) => (d ? new Date(`${d}T23:59:59.999`).toISOString() : "");

export default function AttendancePage() {
  const me = useCurrentUser();
  const [proId, setProId] = useState(ALL);
  const [instId, setInstId] = useState(ALL);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);

  const sessions = useQuery({
    queryKey: ["attendance", "list", from, to],
    queryFn: () => apiGet<AttendanceOut[]>(`/attendance${qs({ from: dayStart(from), to: dayEnd(to) })}`),
    refetchInterval: 30_000, // keeps LIVE rows' distance and last position current
  });
  const insts = useQuery({
    queryKey: ["institutions"],
    queryFn: () => apiGet<InstitutionOut[]>("/institutions"),
    enabled: me.role === "super_admin",
  });

  const all = useMemo(() => sessions.data ?? [], [sessions.data]);
  // PRO options from the sessions in range; PRO + school filtering runs client-side so options don't vanish.
  const pros = useMemo(() => {
    const m = new Map(all.map((s) => [s.pro_id, s.pro_name]));
    return [...m].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
  }, [all]);
  const rows = all.filter((s) => (proId === ALL || s.pro_id === proId) && (instId === ALL || s.institution_ids.includes(instId)));

  return (
    <div>
      <PageHeader
        title="Attendance / Tracking"
        subtitle={me.role === "super_admin" ? "Every PRO's check-in, check-out and route across the network." : "Check-in and check-out logs for your PROs, with each session's route."}
      />

      <div className="flex flex-wrap items-center gap-2 mb-4">
        <SimpleSelect value={proId} onChange={setProId} options={[{ value: ALL, label: "All PROs" }, ...pros]} testid="attendance-filter-pro" className="w-48" />
        {me.role === "super_admin" && (
          <SimpleSelect
            value={instId}
            onChange={setInstId}
            options={[{ value: ALL, label: "All schools" }, ...(insts.data ?? []).map((i) => ({ value: i.id, label: i.name }))]}
            testid="attendance-filter-school"
            className="w-56"
          />
        )}
        <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="h-10 bg-white w-44" aria-label="From date" data-testid="attendance-from" />
        <span className="text-xs text-slate-400">to</span>
        <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="h-10 bg-white w-44" aria-label="To date" data-testid="attendance-to" />
      </div>

      <div className="rounded-xl border bg-white overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>PRO</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Check-in</TableHead>
              <TableHead>Check-out</TableHead>
              <TableHead>Duration</TableHead>
              <TableHead>Distance</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Map</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((s) => {
              const live = s.status === "live";
              return (
                <TableRow key={s.id} data-testid={`attendance-row-${s.id}`}>
                  <TableCell className="font-semibold text-slate-900">{s.pro_name}</TableCell>
                  <TableCell>{sessionDate(s)}</TableCell>
                  <TableCell>
                    <p className="font-medium">{formatTime(s.check_in_at)}</p>
                    <p className="text-xs text-slate-500 max-w-[220px] truncate">{s.check_in_address?.short ?? coords(s.check_in)}</p>
                  </TableCell>
                  <TableCell>
                    <p className="font-medium">{formatTime(s.check_out_at)}</p>
                    <p className="text-xs text-slate-500 max-w-[220px] truncate">{s.check_out ? s.check_out_address?.short ?? coords(s.check_out) : "—"}</p>
                  </TableCell>
                  <TableCell>{formatDuration(s.check_in_at, s.check_out_at)}</TableCell>
                  <TableCell>
                    <p className="font-medium">{formatKm(s.distance_m)}</p>
                    <p className="text-xs text-slate-500 max-w-[260px] truncate">Traveled from {s.check_in_address?.short ?? coords(s.check_in)}</p>
                  </TableCell>
                  <TableCell>
                    {live ? (
                      <>
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                          <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse" /> LIVE
                        </span>
                        <p className="text-xs text-slate-500 mt-1">{coords(s.last_point)} · {formatTime(s.last_point.at)}</p>
                      </>
                    ) : (
                      <span className="rounded-full bg-slate-100 border px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">COMPLETED</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <Button variant="outline" size="sm" onClick={() => setOpenId(s.id)} data-testid={`attendance-map-${s.id}`}>
                      <MapPin className="size-4" /> Map
                    </Button>
                  </TableCell>
                </TableRow>
              );
            })}
            {sessions.isSuccess && rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={8} className="text-center text-slate-500 py-10">No check-ins for these filters.</TableCell>
              </TableRow>
            )}
            {sessions.isLoading && (
              <TableRow>
                <TableCell colSpan={8} className="text-center text-slate-500 py-10">Loading…</TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      <RouteMapDialog sessionId={openId} onClose={() => setOpenId(null)} />
    </div>
  );
}

const coords = (p: { lat: number; lng: number }) => `${p.lat.toFixed(4)}, ${p.lng.toFixed(4)}`;
