/**
 * PRO attendance: check-in / location pings / check-out, and the admin tracking views.
 *
 * One `attendance` doc per session. The route the PRO walked is embedded as `points`
 * (one fix per ping, ~1/min), so a session's map is a single read.
 *
 * Scoping mirrors leads: pro -> own sessions, admin -> PROs in their zones, super_admin -> all.
 */

"use strict";

const crypto = require("crypto");
const express = require("express");

const { db } = require("../lib/db");
const { writeAudit } = require("../lib/events");
const { getCurrentUser, requireRole, HttpError } = require("../lib/rbac");
const { reverseGeocode } = require("../lib/geocode");

const router = express.Router();

const MIN_PING_GAP_MS = 15_000; // pings closer than this are dropped (client sends ~1/min)
const MAX_POINTS = 5000; // shortcut: ~3 days at 1/min; stop recording past this, page points if sessions get longer
const LIST_LIMIT = 500; // shortcut: no paging on the table; add it if a date range returns more

function asyncHandler(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

/** Trust boundary: every coordinate comes from a browser. */
function parseFix(body) {
  const lat = Number(body?.lat);
  const lng = Number(body?.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    throw new HttpError(422, "A valid location (lat, lng) is required. Turn on location and try again.");
  }
  const acc = Number(body?.accuracy);
  return { lat, lng, accuracy: Number.isFinite(acc) && acc >= 0 ? Math.round(acc) : null, at: new Date() };
}

/** Great-circle distance in metres. */
function haversine(a, b) {
  const R = 6371000;
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Metres to add for a move; GPS jitter (smaller than the fix's own accuracy, or < 20 m) counts as standing still. */
function moved(from, to) {
  if (!from) return 0;
  const d = haversine(from, to);
  return d >= Math.max(20, to.accuracy || 0) ? d : 0;
}

function scopeFilter(user) {
  if (user.role === "super_admin") return {};
  if (user.role === "admin") {
    return { zone_ids: { $in: user.zone_ids && user.zone_ids.length ? user.zone_ids : ["__none__"] } };
  }
  return { pro_id: user.id };
}

function out(doc, withPoints = false) {
  const { _id, points, ...rest } = doc;
  return withPoints ? { ...rest, points: points || [] } : rest;
}

/** Fill in a human address for one end of a session once Nominatim answers (never blocks the request). */
function labelLater(id, field, fix) {
  reverseGeocode(fix.lat, fix.lng)
    .then((addr) => addr && db.collection("attendance").updateOne({ id }, { $set: { [field]: addr } }))
    .catch((err) => console.error("attendance address %s: %s", id, err.message));
}

// --- GET /api/attendance ----------------------------------------------------
// ?pro_id= &institution_id= &from=<ISO datetime> &to=<ISO datetime>

router.get(
  "",
  asyncHandler(async (req, res) => {
    const user = requireRole("pro", "admin", "super_admin")(await getCurrentUser(req));
    const q = { ...scopeFilter(user) };
    if (req.query.pro_id && user.role !== "pro") q.pro_id = String(req.query.pro_id);
    if (req.query.institution_id) q.institution_ids = String(req.query.institution_id);
    if (req.query.status === "live" || req.query.status === "completed") q.status = req.query.status;
    const from = req.query.from ? new Date(String(req.query.from)) : null;
    const to = req.query.to ? new Date(String(req.query.to)) : null;
    if (from && !Number.isNaN(from.getTime())) q.check_in_at = { ...q.check_in_at, $gte: from };
    if (to && !Number.isNaN(to.getTime())) q.check_in_at = { ...q.check_in_at, $lte: to };

    const docs = await db
      .collection("attendance")
      .find(q, { projection: { points: 0 } })
      .sort({ check_in_at: -1 })
      .limit(LIST_LIMIT)
      .toArray();
    res.json(docs.map((d) => out(d)));
  }),
);

// --- GET /api/attendance/current (PRO's open session, or null) -------------

router.get(
  "/current",
  asyncHandler(async (req, res) => {
    const user = requireRole("pro")(await getCurrentUser(req));
    const doc = await db
      .collection("attendance")
      .findOne({ pro_id: user.id, status: "live" }, { projection: { points: 0 } });
    res.json(doc ? out(doc) : null);
  }),
);

// --- POST /api/attendance/check-in -----------------------------------------

router.post(
  "/check-in",
  asyncHandler(async (req, res) => {
    const user = requireRole("pro")(await getCurrentUser(req));
    const fix = parseFix(req.body);
    const doc = {
      id: crypto.randomUUID(),
      pro_id: user.id,
      pro_name: user.full_name,
      zone_ids: user.zone_ids || [],
      institution_ids: user.institution_ids || [],
      status: "live",
      check_in_at: fix.at,
      check_in: { lat: fix.lat, lng: fix.lng },
      check_in_address: null,
      check_out_at: null,
      check_out: null,
      check_out_address: null,
      last_point: fix,
      distance_m: 0,
      points: [fix],
    };
    try {
      await db.collection("attendance").insertOne(doc);
    } catch (err) {
      // The partial unique index (one live session per PRO) makes double check-in race-safe.
      if (err && err.code === 11000) throw new HttpError(409, "You are already checked in.");
      throw err;
    }
    labelLater(doc.id, "check_in_address", fix);
    await writeAudit("attendance_check_in", user, "attendance", doc.id, `Checked in at ${fix.lat.toFixed(5)}, ${fix.lng.toFixed(5)}`);
    res.status(201).json(out(doc));
  }),
);

// --- POST /api/attendance/ping (location while checked in) -----------------

router.post(
  "/ping",
  asyncHandler(async (req, res) => {
    const user = requireRole("pro")(await getCurrentUser(req));
    const fix = parseFix(req.body);
    const open = await db
      .collection("attendance")
      .findOne({ pro_id: user.id, status: "live" }, { projection: { id: 1, last_point: 1 } });
    if (!open) throw new HttpError(409, "You are not checked in.");
    if (open.last_point && fix.at - new Date(open.last_point.at) < MIN_PING_GAP_MS) {
      return res.json({ recorded: false });
    }
    const r = await db.collection("attendance").updateOne(
      { id: open.id, status: "live", [`points.${MAX_POINTS - 1}`]: { $exists: false } },
      { $push: { points: fix }, $set: { last_point: fix }, $inc: { distance_m: moved(open.last_point, fix) } },
    );
    res.json({ recorded: r.modifiedCount === 1 });
  }),
);

// --- POST /api/attendance/check-out ----------------------------------------

router.post(
  "/check-out",
  asyncHandler(async (req, res) => {
    const user = requireRole("pro")(await getCurrentUser(req));
    const open = await db
      .collection("attendance")
      .findOne({ pro_id: user.id, status: "live" }, { projection: { id: 1, last_point: 1 } });
    if (!open) throw new HttpError(409, "You are not checked in.");
    // No position sent (device couldn't get one) -> close at the last known point rather than
    // leaving the PRO stuck on duty. A position that IS sent must still be valid.
    const sent = req.body && req.body.lat !== undefined && req.body.lat !== null;
    const fix = sent ? parseFix(req.body) : { ...open.last_point, at: new Date(), estimated: true };
    await db.collection("attendance").updateOne(
      { id: open.id, status: "live" },
      {
        $set: { status: "completed", check_out_at: fix.at, check_out: { lat: fix.lat, lng: fix.lng }, last_point: fix },
        $push: { points: fix },
        $inc: { distance_m: moved(open.last_point, fix) },
      },
    );
    labelLater(open.id, "check_out_address", fix);
    await writeAudit("attendance_check_out", user, "attendance", open.id, `Checked out at ${fix.lat.toFixed(5)}, ${fix.lng.toFixed(5)}${sent ? "" : " (last known position)"}`);
    const doc = await db.collection("attendance").findOne({ id: open.id }, { projection: { points: 0 } });
    res.json(out(doc));
  }),
);

// --- GET /api/attendance/:id (one session with its route) ------------------

router.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const user = requireRole("pro", "admin", "super_admin")(await getCurrentUser(req));
    const doc = await db.collection("attendance").findOne({ id: req.params.id, ...scopeFilter(user) });
    if (!doc) throw new HttpError(404, "Session not found"); // out of scope looks the same as missing
    res.json(out(doc, true));
  }),
);

module.exports = { router, haversine, moved };
