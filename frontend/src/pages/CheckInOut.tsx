import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2, LogIn, LogOut, MapPin, MapPinOff } from "lucide-react";
import { apiGet } from "@/lib/api";
import type { AttendanceOut } from "@/lib/types";
import { PageHeader } from "@/components/common";
import {
  CheckOutConfirmDialog,
  LocationRequiredDialog,
  formatDuration,
  formatKm,
  formatTime,
  sessionDate,
  useCheckInOut,
  useCurrentSession,
  useLocationStatus,
} from "@/components/attendance";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

export default function CheckInOut() {
  const current = useCurrentSession();
  const history = useQuery({ queryKey: ["attendance", "mine"], queryFn: () => apiGet<AttendanceOut[]>("/attendance") });
  const live = current.data?.status === "live";
  const location = useLocationStatus();
  const { checkIn, checkOut, problem, setProblem } = useCheckInOut();

  // Location off/blocked on this device -> popup straight away, before anyone presses Check In.
  useEffect(() => {
    if (location.state !== "checking" && location.state !== "on") setProblem(location.state);
  }, [location.state, setProblem]);

  const locationOn = location.state === "on";
  const busy = checkIn.isPending || checkOut.isPending;
  const [confirmOpen, setConfirmOpen] = useState(false);

  return (
    <div>
      <PageHeader title="Check In/Out" subtitle="Log your working hours and review your past sessions." />

      <div
        className={cn(
          "rounded-xl border px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4",
          live ? "bg-emerald-50 border-emerald-200" : "bg-card",
        )}
        data-testid="checkin-banner"
      >
        <div>
          {current.isLoading ? (
            <p className="text-slate-500 text-sm">Loading…</p>
          ) : live && current.data ? (
            <>
              <p className="font-semibold text-emerald-900 text-lg">Checked in since {formatTime(current.data.check_in_at)}</p>
              <p className="text-sm text-emerald-700">
                You're still checked in · {formatKm(current.data.distance_m)} travelled
                {current.data.check_in_address ? ` · from ${current.data.check_in_address.short}` : ""}
              </p>
            </>
          ) : (
            <>
              <p className="font-semibold text-slate-900 text-lg">You're not checked in</p>
              <p className="text-sm text-slate-500">Check in when you start work. Your location is shared with your admin until you check out.</p>
            </>
          )}
          <p
            className={cn("mt-2 text-xs inline-flex items-center gap-1.5", locationOn ? "text-emerald-700" : location.state === "checking" ? "text-slate-500" : "text-amber-700")}
            data-testid="location-status"
          >
            {location.state === "checking" ? <Loader2 className="size-3.5 animate-spin" /> : locationOn ? <MapPin className="size-3.5" /> : <MapPinOff className="size-3.5" />}
            {location.state === "checking" ? "Checking your location…" : locationOn ? "Location is on" : "Location is off — turn it on to check in"}
            {!locationOn && location.state !== "checking" && (
              <button type="button" className="underline ml-1" onClick={() => void location.recheck()}>
                Retry
              </button>
            )}
          </p>
        </div>

        {live ? (
          <Button onClick={() => setConfirmOpen(true)} disabled={busy} className="h-11 px-5 bg-emerald-600 hover:bg-emerald-700" data-testid="check-out-button">
            {checkOut.isPending ? <Loader2 className="size-4 animate-spin" /> : <LogOut className="size-4" />} Check Out
          </Button>
        ) : (
          <Button
            onClick={() => checkIn.mutate()}
            disabled={!locationOn || busy || current.isLoading}
            className="h-11 px-5"
            title={locationOn ? undefined : "Turn on location to check in"}
            data-testid="check-in-button"
          >
            {checkIn.isPending ? <Loader2 className="size-4 animate-spin" /> : <LogIn className="size-4" />} Check In
          </Button>
        )}
      </div>

      <h2 className="font-semibold text-slate-900 mt-8 mb-3">My Attendance</h2>
      <div className="rounded-xl border bg-card overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Date</TableHead>
              <TableHead>Check-in</TableHead>
              <TableHead>Check-out</TableHead>
              <TableHead>Duration</TableHead>
              <TableHead>Distance</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {(history.data ?? []).map((s) => (
              <TableRow key={s.id}>
                <TableCell>{sessionDate(s)}</TableCell>
                <TableCell>{formatTime(s.check_in_at)}</TableCell>
                <TableCell>{formatTime(s.check_out_at)}</TableCell>
                <TableCell>{formatDuration(s.check_in_at, s.check_out_at)}</TableCell>
                <TableCell>{formatKm(s.distance_m)}</TableCell>
              </TableRow>
            ))}
            {history.isSuccess && history.data.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="text-center text-slate-500 py-8">No sessions yet.</TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      <CheckOutConfirmDialog
        open={confirmOpen && live}
        onOpenChange={setConfirmOpen}
        session={current.data ?? null}
        busy={busy}
        onConfirm={() => {
          setConfirmOpen(false);
          checkOut.mutate();
        }}
      />
      <LocationRequiredDialog
        problem={problem}
        retrying={location.state === "checking"}
        onClose={() => setProblem(null)}
        onRetry={async () => {
          if (await location.recheck()) setProblem(null);
        }}
      />
    </div>
  );
}
