import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Marker, Polyline, Tooltip } from "react-leaflet";
import { toast } from "sonner";
import { Loader2, LogIn, LogOut, MapPinOff } from "lucide-react";
import { apiGet, apiPost } from "@/lib/api";
import { errorMessage, formatDate } from "@/lib/constants";
import type { AttendanceDetail, AttendanceOut } from "@/lib/types";
import { FitBounds, OsmMap, pinIcon } from "@/components/OsmMap";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

// ---------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------

export function formatTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  const h = d.getHours();
  return `${((h + 11) % 12) + 1}:${String(d.getMinutes()).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`;
}

export function formatDuration(fromIso: string, toIso: string | null): string {
  if (!toIso) return "In progress";
  const mins = Math.max(0, Math.round((new Date(toIso).getTime() - new Date(fromIso).getTime()) / 60000));
  return `${Math.floor(mins / 60)}h ${mins % 60}m`;
}

export const formatKm = (m: number) => `${(m / 1000).toFixed(1)} km`;
export const sessionDate = (s: AttendanceOut) => formatDate(s.check_in_at);

// ---------------------------------------------------------------------------
// Device location
// ---------------------------------------------------------------------------

export type GeoProblem = "unsupported" | "insecure" | "denied" | "off" | "timeout";

const GEO_HELP: Record<GeoProblem, { title: string; body: string }> = {
  denied: {
    title: "Allow location access",
    body: "Location is blocked for this site. Tap the lock or location icon in the address bar, set Location to Allow, then press Try again.",
  },
  off: {
    title: "Turn on your location",
    body: "Your device's location (GPS) is switched off. Turn on Location in your phone or computer settings, then press Try again.",
  },
  timeout: {
    title: "Can't find your location",
    body: "We couldn't get a GPS fix in time. Make sure Location is on, move near a window or outdoors, then press Try again.",
  },
  insecure: {
    title: "Location needs a secure connection",
    body: "Browsers only share location over https:// (or on localhost). Open the app through its secure address.",
  },
  unsupported: {
    title: "Location not supported",
    body: "This browser can't share your location. Use a current version of Chrome, Edge, Safari or Firefox.",
  },
};

export class GeoError extends Error {
  problem: GeoProblem;
  constructor(problem: GeoProblem) {
    super(GEO_HELP[problem].title);
    this.problem = problem;
  }
}

const problemOf = (e: GeolocationPositionError): GeoProblem => (e.code === e.PERMISSION_DENIED ? "denied" : e.code === e.POSITION_UNAVAILABLE ? "off" : "timeout");

export interface Fix {
  lat: number;
  lng: number;
  accuracy: number;
}
const fixOf = (p: GeolocationPosition): Fix => ({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy });

/** One fresh GPS fix, or a GeoError saying why there isn't one. */
// Last position seen by anyone on this page (tracker, status check, check-in), so check-in/out
// can answer instantly instead of waiting on a new reading.
const RECENT_MS = 60_000;
let lastFix: { fix: Fix; at: number } | null = null;
function rememberFix(fix: Fix) {
  lastFix = { fix, at: Date.now() };
}

function readPosition(options: PositionOptions): Promise<Fix> {
  return new Promise((resolve, reject) =>
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const fix = fixOf(p);
        rememberFix(fix);
        resolve(fix);
      },
      (e) => reject(new GeoError(problemOf(e))),
      options,
    ),
  );
}

/**
 * A usable position, fast: one from the last minute if we have it, else Wi-Fi/network
 * positioning (a second or two), and only then GPS. High-accuracy-first was the slow path:
 * laptops have no GPS and a phone's GPS cold start can take most of a minute.
 * The background tracker keeps refining with GPS once the PRO is checked in.
 */
export async function getFix(): Promise<Fix> {
  if (!window.isSecureContext) throw new GeoError("insecure");
  if (!("geolocation" in navigator)) throw new GeoError("unsupported");
  if (lastFix && Date.now() - lastFix.at < RECENT_MS) return lastFix.fix;
  try {
    return await readPosition({ enableHighAccuracy: false, maximumAge: RECENT_MS, timeout: 8_000 });
  } catch (e) {
    if (!(e instanceof GeoError) || e.problem !== "timeout") throw e;
    return readPosition({ enableHighAccuracy: true, maximumAge: RECENT_MS, timeout: 15_000 });
  }
}

/** The "turn on location" popup. */
export function LocationRequiredDialog({
  problem,
  onRetry,
  onClose,
  retrying,
}: {
  problem: GeoProblem | null;
  onRetry: () => void;
  onClose: () => void;
  retrying?: boolean;
}) {
  const help = problem ? GEO_HELP[problem] : null;
  return (
    <Dialog open={Boolean(problem)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md" data-testid="location-required-dialog">
        <DialogHeader>
          <div className="size-11 rounded-full bg-amber-100 text-amber-700 grid place-items-center mb-1">
            <MapPinOff className="size-5" />
          </div>
          <DialogTitle>{help?.title}</DialogTitle>
          <DialogDescription>{help?.body}</DialogDescription>
        </DialogHeader>
        <p className="text-sm text-slate-600">Check-in stays disabled until your location is on: your route is shared with your admin while you're checked in.</p>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Close</Button>
          {problem !== "insecure" && problem !== "unsupported" && (
            <Button onClick={onRetry} disabled={retrying} data-testid="location-retry-button">
              {retrying && <Loader2 className="size-4 animate-spin" />} Try again
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Whether this device can give a location right now. Rechecks when permission changes
 * and when the window regains focus (the usual moment after someone flips Location on).
 */
export function useLocationStatus(enabled = true) {
  const [state, setState] = useState<"checking" | "on" | GeoProblem>("checking");
  const recheck = useCallback(async () => {
    setState((prev) => (prev === "on" ? prev : "checking"));
    try {
      await getFix();
      setState("on");
      return true;
    } catch (e) {
      setState(e instanceof GeoError ? e.problem : "off");
      return false;
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    void recheck();
    const onFocus = () => void recheck();
    window.addEventListener("focus", onFocus);
    let perm: PermissionStatus | null = null;
    navigator.permissions
      ?.query({ name: "geolocation" })
      .then((p) => {
        perm = p;
        p.onchange = () => void recheck();
      })
      .catch(() => {});
    return () => {
      window.removeEventListener("focus", onFocus);
      if (perm) perm.onchange = null;
    };
  }, [enabled, recheck]);

  return { state, recheck };
}

// ---------------------------------------------------------------------------
// PRO session
// ---------------------------------------------------------------------------

export const CURRENT_KEY = ["attendance", "current"] as const;

export function useCurrentSession(enabled = true) {
  return useQuery({
    queryKey: CURRENT_KEY,
    queryFn: () => apiGet<AttendanceOut | null>("/attendance/current"),
    enabled,
    refetchOnWindowFocus: true,
  });
}

/** Check-in / check-out, each taking a fresh GPS fix; a location problem opens the popup instead. */
export function useCheckInOut() {
  const qc = useQueryClient();
  const [problem, setProblem] = useState<GeoProblem | null>(null);
  const done = () => qc.invalidateQueries({ queryKey: ["attendance"] });
  const onError = (e: unknown) => (e instanceof GeoError ? setProblem(e.problem) : toast.error(errorMessage(e)));

  const checkIn = useMutation({
    mutationFn: async () => apiPost<AttendanceOut>("/attendance/check-in", await getFix()),
    onSuccess: () => {
      toast.success("Checked in. Your location is now shared while you work.");
      setProblem(null);
      return done();
    },
    onError,
  });
  const checkOut = useMutation({
    // Ending a shift must not depend on GPS: without a fresh position the server uses the last known one.
    mutationFn: async () => {
      const fix = await getFix().catch(() => null);
      await apiPost<AttendanceOut>("/attendance/check-out", fix ?? {});
      return fix !== null;
    },
    onSuccess: (located) => {
      toast.success(located ? "Checked out successfully." : "Checked out at your last known location.");
      setProblem(null);
      return done();
    },
    onError,
  });
  return { checkIn, checkOut, problem, setProblem };
}

const PING_EVERY_MS = 60_000;

/**
 * Mounted in the PRO shell: while a session is live, watches the GPS and sends the latest fix
 * every minute, whatever page the PRO is on. Browsers only allow this while the app is open,
 * so tracking pauses when the tab is closed or the phone sleeps.
 */
export function AttendanceTracker() {
  const { data: session } = useCurrentSession();
  const live = session?.status === "live";
  const latest = useRef<Fix | null>(null);
  const sent = useRef<Fix | null>(null);
  const [problem, setProblem] = useState<GeoProblem | null>(null);

  useEffect(() => {
    if (!live || !("geolocation" in navigator)) return;
    const send = () => {
      const fix = latest.current;
      if (!fix || fix === sent.current) return;
      sent.current = fix;
      apiPost("/attendance/ping", fix).catch(() => {}); // a missed ping only thins the route; next one catches up
    };
    const watch = navigator.geolocation.watchPosition(
      (p) => {
        const first = !latest.current;
        latest.current = fixOf(p);
        rememberFix(latest.current);
        setProblem(null);
        if (first) send();
      },
      (e) => {
        if (e.code !== e.TIMEOUT) setProblem(problemOf(e));
      },
      { enableHighAccuracy: true, maximumAge: 30_000, timeout: 60_000 },
    );
    const timer = setInterval(send, PING_EVERY_MS);
    return () => {
      navigator.geolocation.clearWatch(watch);
      clearInterval(timer);
      latest.current = null;
    };
  }, [live]);

  return (
    <Dialog open={Boolean(problem)} onOpenChange={(o) => !o && setProblem(null)}>
      <DialogContent className="sm:max-w-md" data-testid="tracking-paused-dialog">
        <DialogHeader>
          <div className="size-11 rounded-full bg-amber-100 text-amber-700 grid place-items-center mb-1">
            <MapPinOff className="size-5" />
          </div>
          <DialogTitle>Location turned off — tracking paused</DialogTitle>
          <DialogDescription>
            You're checked in, but we can't read your location. {problem ? GEO_HELP[problem].body.replace(", then press Try again.", ".") : ""} Tracking resumes on its own once location is back.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button onClick={() => setProblem(null)}>OK</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const PROMPT_FLAG = "ams-checkin-prompted";

/** After a PRO signs in without an open session, nudge them once per browser session to check in. */
export function CheckInPrompt() {
  const navigate = useNavigate();
  const { data: session, isSuccess } = useCurrentSession();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (isSuccess && !session && !sessionStorage.getItem(PROMPT_FLAG)) {
      sessionStorage.setItem(PROMPT_FLAG, "1");
      setOpen(true);
    }
  }, [isSuccess, session]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-md" data-testid="checkin-prompt-dialog">
        <DialogHeader>
          <DialogTitle>Start your day — check in</DialogTitle>
          <DialogDescription>You haven't checked in yet. Check in to log your hours; your location is shared with your admin until you check out.</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Later</Button>
          <Button
            onClick={() => {
              setOpen(false);
              navigate("/pro/attendance");
            }}
            data-testid="checkin-prompt-go"
          >
            Go to Check In
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Route map (admin / super admin)
// ---------------------------------------------------------------------------

export function RouteMapDialog({ sessionId, onClose }: { sessionId: string | null; onClose: () => void }) {
  const q = useQuery({
    queryKey: ["attendance", "detail", sessionId],
    queryFn: () => apiGet<AttendanceDetail>(`/attendance/${sessionId}`),
    enabled: Boolean(sessionId),
    refetchInterval: (query) => (query.state.data?.status === "live" ? 20_000 : false),
  });
  const s = q.data;
  const pts = (s?.points ?? []).map((p) => [p.lat, p.lng] as [number, number]);
  const isLive = s?.status === "live";

  return (
    <Dialog open={Boolean(sessionId)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-3xl max-h-[92vh] overflow-y-auto" data-testid="route-map-dialog">
        <DialogHeader>
          <DialogTitle>{s ? `${s.pro_name} · ${formatTime(s.check_in_at)}` : "Loading route…"}</DialogTitle>
          <DialogDescription>
            {s?.check_in_address?.full || (s ? `${s.check_in.lat.toFixed(4)}, ${s.check_in.lng.toFixed(4)}` : "")}
          </DialogDescription>
        </DialogHeader>

        <div className="rounded-lg overflow-hidden border h-[380px] bg-slate-100">
          {s && (
            <OsmMap>
              <FitBounds points={pts} fitKey={`${s.id}:${pts.length === 0 ? 0 : 1}`} maxZoom={16} />
              {pts.length > 1 && <Polyline positions={pts} pathOptions={{ color: "#1D3FAE", weight: 4, opacity: 0.8 }} />}
              {pts.length > 0 && (
                <Marker position={pts[0]} icon={pinIcon("#1F9254", 30)} alt="Check-in point">
                  <Tooltip direction="top">Check-in · {formatTime(s.check_in_at)}</Tooltip>
                </Marker>
              )}
              {pts.length > 1 && (
                <Marker position={pts[pts.length - 1]} icon={pinIcon("#D0574A", 30)} alt={isLive ? "Current position" : "Check-out point"} zIndexOffset={1000}>
                  <Tooltip direction="top">{isLive ? `Now · last seen ${formatTime(s.last_point.at)}` : `Check-out · ${formatTime(s.check_out_at)}`}</Tooltip>
                </Marker>
              )}
            </OsmMap>
          )}
        </div>

        {s && (
          <div className="rounded-lg border">
            <p className="px-4 py-2.5 border-b text-[11px] font-semibold tracking-widest text-slate-400 uppercase flex justify-between">
              <span>Timeline</span>
              <span className="normal-case tracking-normal font-medium">{formatKm(s.distance_m)} · {s.points.length} points{isLive ? " · live" : ""}</span>
            </p>
            <ol className="max-h-56 overflow-y-auto px-4 py-2 space-y-1.5">
              {s.points.map((p, i) => (
                <li key={`${p.at}-${i}`} className="flex items-center gap-3 text-sm">
                  <span
                    className={cn(
                      "size-2.5 rounded-full shrink-0",
                      i === 0 ? "bg-emerald-500" : i === s.points.length - 1 ? "bg-red-500" : "bg-slate-300",
                    )}
                  />
                  <span className="w-20 text-slate-800">{formatTime(p.at)}</span>
                  <span className="text-slate-400 tabular-nums">{p.lat.toFixed(4)}, {p.lng.toFixed(4)}</span>
                </li>
              ))}
            </ol>
          </div>
        )}
        {q.isError && <p className="text-sm text-red-600">{errorMessage(q.error)}</p>}
      </DialogContent>
    </Dialog>
  );
}

/**
 * Header button for PROs: Check In when off duty, Check Out (with start time) while live.
 * Takes a fresh GPS fix on click; with location off it opens the "turn on location" popup instead.
 */
export function HeaderCheckIn() {
  const { data: session, isLoading } = useCurrentSession();
  const { checkIn, checkOut, problem, setProblem } = useCheckInOut();
  const live = session?.status === "live";
  const busy = checkIn.isPending || checkOut.isPending;
  const run = () => (live ? checkOut.mutate() : checkIn.mutate());
  // Checking out ends the shift and stops tracking, so the header asks first; checking in doesn't.
  const [confirmOpen, setConfirmOpen] = useState(false);

  return (
    <>
      <Button
        onClick={live ? () => setConfirmOpen(true) : run}
        disabled={busy || isLoading}
        data-testid="header-check-in-button"
        title={live && session ? `Checked in since ${formatTime(session.check_in_at)} — click to check out` : "Check in to start your day"}
        className={cn(
          "h-10 px-3 sm:px-4 gap-2",
          live
            ? "bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100"
            : "bg-amber-500 text-on-amber hover:bg-amber-500/90 font-semibold",
        )}
      >
        {busy ? (
          <Loader2 className="size-4 animate-spin" />
        ) : live ? (
          <span className="size-2 rounded-full bg-emerald-500 animate-pulse" />
        ) : (
          <LogIn className="size-4" />
        )}
        <span className="hidden sm:inline">
          {live && session ? `Checked in · ${formatTime(session.check_in_at)}` : "Check In"}
        </span>
        {live && <LogOut className="size-4 opacity-70" />}
      </Button>
      <CheckOutConfirmDialog
        open={confirmOpen && live}
        onOpenChange={setConfirmOpen}
        session={session ?? null}
        busy={busy}
        onConfirm={() => {
          setConfirmOpen(false);
          checkOut.mutate();
        }}
      />
      <LocationRequiredDialog
        problem={problem}
        retrying={busy}
        onClose={() => setProblem(null)}
        onRetry={() => {
          setProblem(null);
          run(); // retrying an already-confirmed check-out doesn't ask again
        }}
      />
    </>
  );
}

/** "Check out now?" — shared by the header button and the Check In/Out page. */
export function CheckOutConfirmDialog({
  open,
  onOpenChange,
  session,
  busy,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  session: AttendanceOut | null;
  busy: boolean;
  onConfirm: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md" data-testid="check-out-confirm-dialog">
        <DialogHeader>
          <DialogTitle>Check out now?</DialogTitle>
          <DialogDescription>
            This ends your shift and stops sharing your location. You'll need to check in again to start a new session.
          </DialogDescription>
        </DialogHeader>
        {session && (
          <dl className="grid grid-cols-3 gap-3 rounded-lg border bg-slate-50 px-4 py-3 text-sm">
            <div>
              <dt className="text-xs text-slate-500">Checked in</dt>
              <dd className="font-semibold text-slate-900">{formatTime(session.check_in_at)}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">On duty</dt>
              <dd className="font-semibold text-slate-900">{formatDuration(session.check_in_at, new Date().toISOString())}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Travelled</dt>
              <dd className="font-semibold text-slate-900">{formatKm(session.distance_m)}</dd>
            </div>
          </dl>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} data-testid="check-out-cancel">
            Stay checked in
          </Button>
          <Button
            variant="destructive"
            disabled={busy}
            onClick={onConfirm}
            data-testid="check-out-confirm"
          >
            <LogOut className="size-4" /> Check Out
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
