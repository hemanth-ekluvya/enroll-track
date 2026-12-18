import "leaflet/dist/leaflet.css";
import { useEffect, type ReactNode } from "react";
import { MapContainer, TileLayer, useMap } from "react-leaflet";
import { cn } from "@/lib/utils";

// India-wide view until FitBounds has points to frame.
const INDIA: [number, number] = [20.59, 78.96];

/**
 * OpenStreetMap base map. Pins use CircleMarker everywhere: Leaflet's default image marker
 * breaks under bundlers, and circles take any colour.
 * `isolate` keeps Leaflet's z-index 400+ panes from covering app dropdowns and dialogs.
 */
export function OsmMap({ children, className }: { children?: ReactNode; className?: string }) {
  return (
    <MapContainer center={INDIA} zoom={5} scrollWheelZoom className={cn("isolate size-full", className)}>
      <TileLayer
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        maxZoom={19}
      />
      {children}
    </MapContainer>
  );
}

/** Frames `points` whenever `fitKey` changes (also re-measures, for maps opened inside dialogs). */
export function FitBounds({ points, fitKey, maxZoom = 15 }: { points: [number, number][]; fitKey: string; maxZoom?: number }) {
  const map = useMap();
  useEffect(() => {
    const t = setTimeout(() => {
      map.invalidateSize();
      if (points.length === 1) map.setView(points[0], maxZoom);
      else if (points.length > 1) map.fitBounds(points, { padding: [40, 40], maxZoom });
    }, 80);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `fitKey` stands in for `points`
  }, [fitKey, map]);
  return null;
}
