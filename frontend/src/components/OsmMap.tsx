import "leaflet/dist/leaflet.css";
import { useEffect, type ReactNode } from "react";
import { MapContainer, TileLayer, useMap } from "react-leaflet";
import L from "leaflet";
import { cn } from "@/lib/utils";

// India-wide view until FitBounds has points to frame.
const INDIA: [number, number] = [20.59, 78.96];

/**
 * OpenStreetMap base map. Pins use pinIcon() (an SVG divIcon): Leaflet's default image marker
 * breaks under bundlers and can't be recoloured.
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

// --- Map pin -----------------------------------------------------------------
// Teardrop pin with a white centre and ground shadow, drawn as SVG so any colour works.
// The shading gradient is colour-independent, so every pin can share its id.
const PIN_W = 32;
const PIN_H = 46;
const pinCache = new Map<string, L.DivIcon>();

/**
 * @param color  pin body colour
 * @param size   rendered width in px (height keeps the 32:46 ratio); tip sits on the point
 * @param dot    optional colour for a dot inside the white centre (e.g. live status)
 */
export function pinIcon(color: string, size = 26, dot?: string): L.DivIcon {
  const key = `${color}|${size}|${dot ?? ""}`;
  let icon = pinCache.get(key);
  if (!icon) {
    const h = Math.round((size * PIN_H) / PIN_W);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${h}" viewBox="0 0 ${PIN_W} ${PIN_H}" aria-hidden="true">
<defs><linearGradient id="ap-pin-shade" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".22"/></linearGradient></defs>
<ellipse cx="16" cy="43.5" rx="6.5" ry="2" fill="#000" opacity=".22"/>
<path d="M16 43C16 43 3 27 3 16a13 13 0 0 1 26 0c0 11-13 27-13 27z" fill="${color}"/>
<path d="M16 43C16 43 3 27 3 16a13 13 0 0 1 26 0c0 11-13 27-13 27z" fill="url(#ap-pin-shade)"/>
<circle cx="16" cy="16" r="7.2" fill="#F7F8FB" stroke="#000" stroke-opacity=".08"/>
${dot ? `<circle cx="16" cy="16" r="3.6" fill="${dot}"/>` : ""}
</svg>`;
    icon = L.divIcon({
      html: svg,
      className: "ap-pin", // replaces leaflet-div-icon's white box
      iconSize: [size, h],
      iconAnchor: [size / 2, Math.round((h * 43) / PIN_H)],
      tooltipAnchor: [0, -Math.round((h * 30) / PIN_H)],
    });
    pinCache.set(key, icon);
  }
  return icon;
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
