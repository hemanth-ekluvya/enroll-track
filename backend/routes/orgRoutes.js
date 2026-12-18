/**
 * Zones and institutions management (Super Admin writes, everyone reads for
 * dropdowns), plus the unauthenticated /org/public payload used by the login
 * + registration pages.
 *
 * Express port of routers/org.py. Exports three routers:
 *   - `router`                → /api/org
 *   - `zonesRouter`           → /api/zones
 *   - `institutionsRouter`    → /api/institutions
 */

"use strict";

const crypto = require("crypto");
const express = require("express");

const { db } = require("../lib/db");
const { writeAudit } = require("../lib/events");
const { getCurrentUser, requireRole, HttpError } = require("../lib/rbac");
const { getSettings } = require("../lib/settings");
const { cleanDoc, nowUtc, todayIso } = require("../lib/util");
const {
  validateZoneCreate,
  validateZoneUpdate,
  validateInstitutionCreate,
  validateInstitutionUpdate,
} = require("../models/Org");

const router = express.Router();
const zonesRouter = express.Router();
const institutionsRouter = express.Router();

/** Wraps an async handler so rejected promises reach the Express error middleware. */
function asyncHandler(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

/**
 * Normalised name for uniqueness checks: collapse whitespace, trim, lowercase.
 *
 * @param {string} value
 * @returns {string}
 */
function slug(value) {
  return (value || "").replace(/\s+/g, " ").trim().toLowerCase();
}

// --- GET /api/org/public -----------------------------------------------------

router.get(
  "/public",
  asyncHandler(async (_req, res) => {
    const settings = await getSettings();
    const zonesArr = await db
      .collection("zones")
      .find({ is_active: true })
      .sort({ name: 1 })
      .toArray();
    const instsArr = await db
      .collection("institutions")
      .find({ is_active: true })
      .sort({ name: 1 })
      .toArray();

    const zones = zonesArr.map((z) => ({ id: z.id, name: z.name }));
    const institutions = instsArr.map((i) => ({
      id: i.id,
      name: i.name,
      type: i.type,
      zone_id: i.zone_id,
      location: i.location || "",
    }));

    res.json({
      org_name: settings.org_name,
      today: todayIso(),
      zones,
      institutions,
    });
  }),
);

// --- GET /api/zones ----------------------------------------------------------

zonesRouter.get(
  "",
  asyncHandler(async (req, res) => {
    const user = await getCurrentUser(req);
    const includeInactive = req.query.include_inactive === "true";
    const q =
      includeInactive && user.role === "super_admin" ? {} : { is_active: true };
    const docs = await db
      .collection("zones")
      .find(q)
      .sort({ name: 1 })
      .toArray();
    res.json(docs.map((d) => cleanDoc({ ...d })));
  }),
);

// --- POST /api/zones ---------------------------------------------------------

zonesRouter.post(
  "",
  asyncHandler(async (req, res) => {
    const actor = requireRole("super_admin")(await getCurrentUser(req));
    const parsed = validateZoneCreate(req.body);
    if (!parsed.ok) {
      throw new HttpError(422, parsed.errors.join("; "));
    }
    const input = parsed.value;

    if (
      await db.collection("zones").findOne({ name_lower: slug(input.name) })
    ) {
      throw new HttpError(409, "A zone with this name already exists.");
    }

    const doc = {
      id: crypto.randomUUID(),
      name: input.name.trim(),
      name_lower: slug(input.name),
      description: (input.description || "").trim(),
      is_active: true,
      created_at: nowUtc(),
    };
    await db.collection("zones").insertOne(doc);
    await writeAudit(
      "create_zone",
      actor,
      "zone",
      doc.id,
      `Created zone '${doc.name}'`,
    );
    res.status(201).json(cleanDoc({ ...doc }));
  }),
);

// --- PATCH /api/zones/:zone_id ----------------------------------------------

zonesRouter.patch(
  "/:zoneId",
  asyncHandler(async (req, res) => {
    const actor = requireRole("super_admin")(await getCurrentUser(req));
    const zoneId = req.params.zoneId;

    const zone = await db.collection("zones").findOne({ id: zoneId });
    if (!zone) throw new HttpError(404, "Zone not found");

    const parsed = validateZoneUpdate(req.body);
    if (!parsed.ok) {
      throw new HttpError(422, parsed.errors.join("; "));
    }
    const input = parsed.value;
    const data = req.body || {};

    const updates = {};
    if (data.name !== undefined && data.name !== null) {
      if (
        await db.collection("zones").findOne({
          name_lower: slug(input.name),
          id: { $ne: zoneId },
        })
      ) {
        throw new HttpError(409, "A zone with this name already exists.");
      }
      updates.name = input.name.trim();
      updates.name_lower = slug(input.name);
    }
    if (data.description !== undefined && data.description !== null) {
      updates.description = input.description.trim();
    }
    if (data.is_active !== undefined && data.is_active !== null) {
      updates.is_active = input.is_active;
    }

    if (Object.keys(updates).length > 0) {
      await db.collection("zones").updateOne({ id: zoneId }, { $set: updates });
      await writeAudit(
        "update_zone",
        actor,
        "zone",
        zoneId,
        `Updated zone '${zone.name}': ${Object.keys(updates).join(", ")}`,
      );
    }
    const fresh = await db.collection("zones").findOne({ id: zoneId });
    res.json(cleanDoc({ ...fresh }));
  }),
);

// --- GET /api/institutions ---------------------------------------------------

institutionsRouter.get(
  "",
  asyncHandler(async (req, res) => {
    const user = await getCurrentUser(req);
    const includeInactive = req.query.include_inactive === "true";
    const zoneId = req.query.zone_id || "";

    const q = {};
    if (!(includeInactive && user.role === "super_admin")) {
      q.is_active = true;
    }
    if (zoneId) q.zone_id = zoneId;

    const docs = await db
      .collection("institutions")
      .find(q)
      .sort({ name: 1 })
      .toArray();

    const zoneIds = [...new Set(docs.map((d) => d.zone_id))].sort();
    const zoneArr = zoneIds.length
      ? await db
          .collection("zones")
          .find({ id: { $in: zoneIds } })
          .toArray()
      : [];
    const zoneNames = Object.fromEntries(zoneArr.map((z) => [z.id, z.name]));

    res.json(
      docs.map((d) => {
        const cleaned = cleanDoc({ ...d });
        cleaned.zone_name = zoneNames[cleaned.zone_id] || "";
        return cleaned;
      }),
    );
  }),
);

// --- POST /api/institutions --------------------------------------------------

institutionsRouter.post(
  "",
  asyncHandler(async (req, res) => {
    const actor = requireRole("super_admin")(await getCurrentUser(req));
    const parsed = validateInstitutionCreate(req.body);
    if (!parsed.ok) {
      throw new HttpError(422, parsed.errors.join("; "));
    }
    const input = parsed.value;

    if (
      await db
        .collection("institutions")
        .findOne({ name_lower: slug(input.name) })
    ) {
      throw new HttpError(409, "An institution with this name already exists.");
    }
    const zone = await db.collection("zones").findOne({ id: input.zone_id });
    if (!zone) {
      throw new HttpError(400, "Selected zone does not exist.");
    }

    const doc = {
      id: crypto.randomUUID(),
      name: input.name.trim(),
      name_lower: slug(input.name),
      type: input.type,
      location: input.location.trim(),
      zone_id: zone.id,
      is_active: true,
      created_at: nowUtc(),
    };
    await db.collection("institutions").insertOne(doc);
    await writeAudit(
      "create_institution",
      actor,
      "institution",
      doc.id,
      `Created ${input.type} '${doc.name}' in ${zone.name}`,
    );
    doc.zone_name = zone.name;
    res.status(201).json(cleanDoc({ ...doc }));
  }),
);

// --- PATCH /api/institutions/:institution_id --------------------------------

institutionsRouter.patch(
  "/:institutionId",
  asyncHandler(async (req, res) => {
    const actor = requireRole("super_admin")(await getCurrentUser(req));
    const institutionId = req.params.institutionId;

    const inst = await db
      .collection("institutions")
      .findOne({ id: institutionId });
    if (!inst) throw new HttpError(404, "Institution not found");

    const parsed = validateInstitutionUpdate(req.body);
    if (!parsed.ok) {
      throw new HttpError(422, parsed.errors.join("; "));
    }
    const input = parsed.value;
    const data = req.body || {};

    const updates = {};
    if (data.name !== undefined && data.name !== null) {
      if (
        await db.collection("institutions").findOne({
          name_lower: slug(input.name),
          id: { $ne: institutionId },
        })
      ) {
        throw new HttpError(
          409,
          "An institution with this name already exists.",
        );
      }
      updates.name = input.name.trim();
      updates.name_lower = slug(input.name);
    }
    if (data.type !== undefined && data.type !== null) {
      updates.type = input.type;
    }
    if (data.location !== undefined && data.location !== null) {
      updates.location = input.location.trim();
    }
    if (data.zone_id !== undefined && data.zone_id !== null) {
      const zone = await db.collection("zones").findOne({ id: input.zone_id });
      if (!zone) {
        throw new HttpError(400, "Selected zone does not exist.");
      }
      updates.zone_id = zone.id;
    }
    if (data.is_active !== undefined && data.is_active !== null) {
      updates.is_active = input.is_active;
    }

    if (Object.keys(updates).length > 0) {
      await db
        .collection("institutions")
        .updateOne({ id: institutionId }, { $set: updates });
      await writeAudit(
        "update_institution",
        actor,
        "institution",
        institutionId,
        `Updated institution '${inst.name}': ${Object.keys(updates).join(", ")}`,
      );
    }

    const fresh = await db
      .collection("institutions")
      .findOne({ id: institutionId });
    const cleaned = cleanDoc({ ...fresh });
    const zone = await db.collection("zones").findOne({ id: cleaned.zone_id });
    cleaned.zone_name = zone ? zone.name : "";
    res.json(cleaned);
  }),
);

module.exports = { router, zonesRouter, institutionsRouter };
