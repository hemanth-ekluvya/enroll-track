/**
 * Authentication: register (pending approval), login with rate limiting, logout,
 * me (sliding refresh), profile update, change password, forgot-password request.
 *
 * Express port of routers/auth.py. Route registration lives in a single
 * Express Router; see the "async handler" note below for how HTTPExceptions
 * are translated.
 */

"use strict";

const crypto = require("crypto");
const express = require("express");

const { db } = require("../lib/db");
const {
  notifyAdminsAndSupers,
  notifyMany,
  writeAudit,
} = require("../lib/events");
const { getCurrentUser, HttpError } = require("../lib/rbac");
const {
  REFRESH_THRESHOLD_SECONDS,
  SESSION_COOKIE,
  clearSessionCookie,
  createSessionToken,
  decodeSessionToken,
  hashPassword,
  loginLimiter,
  setSessionCookie,
  tokenExpiry,
  verifyPassword,
} = require("../lib/security");
const { getSettings } = require("../lib/settings");
const { nowUtc } = require("../lib/util");
const {
  validateRegisterRequest,
  validateLoginRequest,
  validateChangePassword,
  validateForgotPassword,
  validateProfileUpdate,
} = require("../models/User");

const router = express.Router();

const PHONE_RE = /^\+?[0-9][0-9\s\-()]{6,17}$/;

const STATUS_MESSAGES = {
  pending:
    "Your account is awaiting administrator approval. You will be notified once it is approved.",
  suspended:
    "Your account has been suspended. Please contact your administrator.",
  deactivated:
    "This account has been deactivated. Please contact your administrator.",
  rejected: "Your registration was rejected by an administrator.",
};

/** Wraps an async handler so rejected promises reach the Express error middleware. */
function asyncHandler(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

function clientIp(req) {
  return (
    (req.headers["x-forwarded-for"] || "").split(",")[0].trim() ||
    req.ip ||
    (req.socket && req.socket.remoteAddress) ||
    ""
  );
}

/**
 * Build a UserSelf payload from a user doc, resolving zone and institution names.
 *
 * @param {object} userDoc
 * @returns {Promise<object>}
 */
async function resolveSelf(userDoc) {
  const zoneIds = userDoc.zone_ids || [];
  const instIds = userDoc.institution_ids || [];
  const zones = await db
    .collection("zones")
    .find({ id: { $in: zoneIds } })
    .toArray();
  const insts = await db
    .collection("institutions")
    .find({ id: { $in: instIds } })
    .toArray();
  const zoneMap = Object.fromEntries(zones.map((z) => [z.id, z.name]));
  const instMap = Object.fromEntries(insts.map((i) => [i.id, i.name]));

  return {
    id: userDoc.id,
    username: userDoc.username,
    full_name: userDoc.full_name,
    phone: userDoc.phone || "",
    designation: userDoc.designation || "other",
    role: userDoc.role,
    status: userDoc.status,
    zone_ids: zoneIds,
    zone_names: zoneIds.filter((z) => z in zoneMap).map((z) => zoneMap[z]),
    institution_ids: instIds,
    institution_names: instIds
      .filter((i) => i in instMap)
      .map((i) => instMap[i]),
    created_at: userDoc.created_at || nowUtc(),
    last_login_at: userDoc.last_login_at || null,
  };
}

// --- POST /api/auth/register -------------------------------------------------

router.post(
  "/register",
  asyncHandler(async (req, res) => {
    const parsed = validateRegisterRequest(req.body);
    if (!parsed.ok) {
      throw new HttpError(422, parsed.errors.join("; "));
    }
    const input = parsed.value;

    const settings = await getSettings();
    if (!settings.registration_open) {
      throw new HttpError(403, "New registrations are currently closed.");
    }
    if (input.password !== input.confirm_password) {
      throw new HttpError(400, "Passwords do not match.");
    }
    if (!PHONE_RE.test(input.phone.trim())) {
      throw new HttpError(400, "Please enter a valid phone number.");
    }
    const username = input.username.trim();
    if (username.length < 3) {
      throw new HttpError(400, "Username must be at least 3 characters.");
    }
    if (
      await db
        .collection("users")
        .findOne({ username_lc: username.toLowerCase() })
    ) {
      throw new HttpError(409, "This username is already taken.");
    }
    const zone = await db
      .collection("zones")
      .findOne({ id: input.zone_id, is_active: true });
    if (!zone) {
      throw new HttpError(400, "Please select a valid zone.");
    }
    const institution = await db
      .collection("institutions")
      .findOne({ id: input.institution_id, is_active: true });
    if (!institution) {
      throw new HttpError(400, "Please select a valid school/college.");
    }
    if (institution.zone_id !== zone.id) {
      throw new HttpError(
        400,
        "The selected institution does not belong to the selected zone.",
      );
    }

    const doc = {
      id: crypto.randomUUID(),
      username,
      username_lc: username.toLowerCase(),
      full_name: input.full_name.trim(),
      phone: input.phone.trim(),
      designation: input.designation,
      // Designation is a job title, NOT a system role — every self-registration is a PRO
      // account that must be approved before it can sign in.
      role: "pro",
      status: "pending",
      zone_ids: [zone.id],
      institution_ids: [institution.id],
      password_hash: await hashPassword(input.password),
      rejection_reason: null,
      created_at: nowUtc(),
      created_by_id: null,
      approved_by_id: null,
      approved_by_name: null,
      approved_at: null,
      last_login_at: null,
    };
    await db.collection("users").insertOne(doc);

    await writeAudit(
      "register",
      doc,
      "user",
      doc.id,
      `New registration: ${doc.full_name} (${doc.username}) — pending approval`,
      clientIp(req),
    );

    await notifyAdminsAndSupers(
      [zone.id],
      "New registration pending approval",
      `${doc.full_name} (${doc.designation.toUpperCase()}) registered for ${institution.name} — ${zone.name}.`,
      "registration",
      "/admin/approvals",
    );

    res.status(201).json({
      id: doc.id,
      message:
        "Registration submitted successfully. An administrator will review and approve your account.",
    });
  }),
);

// --- POST /api/auth/login ----------------------------------------------------

router.post(
  "/login",
  asyncHandler(async (req, res) => {
    const parsed = validateLoginRequest(req.body);
    if (!parsed.ok) {
      throw new HttpError(422, parsed.errors.join("; "));
    }
    const input = parsed.value;

    const key = input.username.trim().toLowerCase();
    const lockSeconds = loginLimiter.isLocked(key);
    if (lockSeconds) {
      throw new HttpError(
        429,
        `Too many failed login attempts. Please try again in ${Math.max(
          1,
          Math.floor(lockSeconds / 60),
        )} minute(s).`,
      );
    }

    const user = await db.collection("users").findOne({ username_lc: key });
    const passwordOk =
      user && (await verifyPassword(input.password, user.password_hash || ""));
    if (!passwordOk) {
      loginLimiter.recordFailure(key);
      await writeAudit(
        "login_failed",
        null,
        "user",
        user ? user.id : key,
        `Failed login attempt for '${input.username.trim()}'`,
        clientIp(req),
      );
      throw new HttpError(401, "Invalid username or password.");
    }
    if (user.status !== "active") {
      throw new HttpError(
        403,
        STATUS_MESSAGES[user.status] || "Account is not active.",
      );
    }

    loginLimiter.reset(key);
    setSessionCookie(res, createSessionToken(user.id, user.role));
    await db
      .collection("users")
      .updateOne({ id: user.id }, { $set: { last_login_at: nowUtc() } });
    await writeAudit(
      "login",
      user,
      "user",
      user.id,
      `${user.full_name} signed in`,
      clientIp(req),
    );

    res.json(await resolveSelf(user));
  }),
);

// --- POST /api/auth/logout ---------------------------------------------------

router.post(
  "/logout",
  asyncHandler(async (req, res) => {
    const user = await getCurrentUser(req);
    clearSessionCookie(res);
    await writeAudit(
      "logout",
      user,
      "user",
      user.id,
      `${user.full_name} signed out`,
      clientIp(req),
    );
    res.json({ message: "Logged out successfully." });
  }),
);

// --- GET /api/auth/me --------------------------------------------------------

router.get(
  "/me",
  asyncHandler(async (req, res) => {
    const user = await getCurrentUser(req);
    // Sliding refresh: re-issue the cookie when the session is past half its lifetime.
    const token = req.cookies ? req.cookies[SESSION_COOKIE] : undefined;
    const payload = token ? decodeSessionToken(token) : null;
    if (payload) {
      const expires = tokenExpiry(payload);
      const remainingMs = expires.getTime() - nowUtc().getTime();
      if (remainingMs < REFRESH_THRESHOLD_SECONDS * 1000) {
        setSessionCookie(res, createSessionToken(user.id, user.role));
      }
    }
    res.json(await resolveSelf(user));
  }),
);

// --- PATCH /api/auth/profile -------------------------------------------------

router.patch(
  "/profile",
  asyncHandler(async (req, res) => {
    const user = await getCurrentUser(req);
    const parsed = validateProfileUpdate(req.body);
    if (!parsed.ok) {
      throw new HttpError(422, parsed.errors.join("; "));
    }
    const input = parsed.value;

    if (!PHONE_RE.test(input.phone.trim())) {
      throw new HttpError(400, "Please enter a valid phone number.");
    }
    await db.collection("users").updateOne(
      { id: user.id },
      {
        $set: {
          full_name: input.full_name.trim(),
          phone: input.phone.trim(),
        },
      },
    );
    await writeAudit(
      "update_profile",
      user,
      "user",
      user.id,
      "Profile details updated",
    );
    const fresh = await db.collection("users").findOne({ id: user.id });
    res.json(await resolveSelf(fresh));
  }),
);

// --- POST /api/auth/change-password ------------------------------------------

router.post(
  "/change-password",
  asyncHandler(async (req, res) => {
    const user = await getCurrentUser(req);
    const parsed = validateChangePassword(req.body);
    if (!parsed.ok) {
      throw new HttpError(422, parsed.errors.join("; "));
    }
    const input = parsed.value;

    if (
      !(await verifyPassword(input.current_password, user.password_hash || ""))
    ) {
      throw new HttpError(400, "Your current password is incorrect.");
    }
    await db
      .collection("users")
      .updateOne(
        { id: user.id },
        { $set: { password_hash: await hashPassword(input.new_password) } },
      );
    await writeAudit(
      "change_password",
      user,
      "user",
      user.id,
      "Password changed by the user",
    );
    res.json({ message: "Password updated successfully." });
  }),
);

// --- POST /api/auth/forgot-password ------------------------------------------

router.post(
  "/forgot-password",
  asyncHandler(async (req, res) => {
    const parsed = validateForgotPassword(req.body);
    if (!parsed.ok) {
      throw new HttpError(422, parsed.errors.join("; "));
    }
    const input = parsed.value;

    // Always the same response so usernames cannot be enumerated.
    const user = await db
      .collection("users")
      .findOne({ username_lc: input.username.trim().toLowerCase() });
    if (user) {
      const superAdminIds = [];
      for await (const u of db
        .collection("users")
        .find(
          { role: "super_admin", status: "active" },
          { projection: { id: 1 } },
        )) {
        superAdminIds.push(u.id);
      }
      await notifyMany(
        superAdminIds,
        "Password reset requested",
        `${user.full_name} (${user.username}) requested a password reset.`,
        "security",
        "/super/users",
      );
      await writeAudit(
        "forgot_password_request",
        user,
        "user",
        user.id,
        "Password reset requested via the login page",
        clientIp(req),
      );
    }
    res.json({
      message:
        "If this account exists, a reset request has been sent to the Super Admins. They will set a temporary password for you.",
    });
  }),
);

module.exports = { router };
