/**
 * OpenStreetMap (Nominatim) geocoding with a shared Mongo cache.
 *
 * Nominatim's usage policy allows at most 1 request/second and requires an identifying
 * User-Agent, so every lookup goes through one throttled queue in this process and each
 * distinct place is looked up once, ever (results, including "not found", live in `geocodes`).
 */

"use strict";

const { db } = require("./db");

const BASE = process.env.NOMINATIM_URL || "https://nominatim.openstreetmap.org";
const COUNTRY = process.env.GEOCODE_COUNTRY ?? "in"; // bias searches to India; set "" to search worldwide
const USER_AGENT = "EnrollTrack-AMS/1.0 (admissions CRM)";
const GAP_MS = 1100;

let queue = Promise.resolve();
let lastCall = 0;

/** Runs fn after the previous Nominatim call, at least GAP_MS apart. */
function throttled(fn) {
  const run = queue.then(async () => {
    const wait = lastCall + GAP_MS - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastCall = Date.now();
    return fn();
  });
  queue = run.catch(() => {});
  return run;
}

async function nominatim(path, params) {
  const url = `${BASE}${path}?${new URLSearchParams({ format: "jsonv2", ...params })}`;
  const res = await throttled(() =>
    fetch(url, {
      headers: { "User-Agent": USER_AGENT, "Accept-Language": "en" },
      signal: AbortSignal.timeout(10000),
    }),
  );
  if (!res.ok) throw new Error(`Nominatim ${path} -> HTTP ${res.status}`);
  return res.json();
}

const norm = (q) => String(q || "").trim().replace(/\s+/g, " ").toLowerCase();
const inflight = new Map();

/** Coordinates for one free-text place, or null when OSM has no match. */
function geocode(q) {
  const key = norm(q);
  if (!key) return Promise.resolve(null);
  if (!inflight.has(key)) {
    const job = (async () => {
      const hit = await db.collection("geocodes").findOne({ q: key });
      if (hit) return hit.found ? { lat: hit.lat, lng: hit.lng } : null;
      const params = { q: key, limit: "1" };
      if (COUNTRY) params.countrycodes = COUNTRY;
      const [row] = await nominatim("/search", params);
      const val = row ? { lat: Number(row.lat), lng: Number(row.lon) } : null;
      await db
        .collection("geocodes")
        .updateOne(
          { q: key },
          { $set: { q: key, found: Boolean(val), ...(val || {}), at: new Date() } },
          { upsert: true },
        );
      return val;
    })().finally(() => inflight.delete(key));
    inflight.set(key, job);
  }
  return inflight.get(key);
}

/**
 * Cached coordinates for many places at once, without waiting on Nominatim.
 * Uncached places are queued in the background; `pending` tells the caller to ask again.
 *
 * @param {string[]} places
 * @returns {Promise<{ lookup: (place: string) => ({lat:number,lng:number}|null|undefined), pending: number }>}
 */
async function cachedGeocodes(places) {
  const keys = [...new Set(places.map(norm).filter(Boolean))];
  const docs = await db.collection("geocodes").find({ q: { $in: keys } }).toArray();
  const found = new Map(docs.map((d) => [d.q, d.found ? { lat: d.lat, lng: d.lng } : null]));
  const missing = keys.filter((k) => !found.has(k));
  for (const k of missing) {
    geocode(k).catch((err) => console.error("geocode(%s): %s", k, err.message));
  }
  return { lookup: (place) => found.get(norm(place)), pending: missing.length };
}

/**
 * Street-level label for a GPS fix: { short: "HITEC City Flyover, HITEC City", full: "<display_name>" }.
 * Returns null on any failure — callers treat the address as optional.
 */
async function reverseGeocode(lat, lng) {
  try {
    const row = await nominatim("/reverse", { lat: String(lat), lon: String(lng), zoom: "18" });
    if (!row || row.error) return null;
    const a = row.address || {};
    const parts = [
      a.road || a.amenity || a.building,
      a.suburb || a.neighbourhood || a.city_district,
      a.city || a.town || a.village || a.county,
    ].filter(Boolean);
    return { short: parts.slice(0, 2).join(", ") || row.display_name, full: row.display_name || "" };
  } catch (err) {
    console.error("reverseGeocode(%s,%s): %s", lat, lng, err.message);
    return null;
  }
}

module.exports = { geocode, cachedGeocodes, reverseGeocode };
