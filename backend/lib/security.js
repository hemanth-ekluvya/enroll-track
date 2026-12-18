/**
 * Password hashing (bcrypt), session JWTs, httpOnly cookie helpers, login rate limiting.
 */

"use strict";

const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const SESSION_COOKIE = "ams_session";
const SESSION_TTL_SECONDS = 24 * 60 * 60; // timedelta(hours=24)
const REFRESH_THRESHOLD_SECONDS = 12 * 60 * 60; // timedelta(hours=12)

function _secret() {
  return process.env.SESSION_SECRET || process.env.JWT_SECRET || "insecure-dev-secret-change-me";
}

/**
 * @param {string} password
 * @returns {Promise<string>} bcrypt hash
 */
async function hashPassword(password) {
  const salt = await bcrypt.genSalt(); // default rounds (10)
  return bcrypt.hash(password, salt);
}

/**
 * @param {string} password
 * @param {string} passwordHash
 * @returns {Promise<boolean>}
 */
async function verifyPassword(password, passwordHash) {
  try {
    return await bcrypt.compare(password, passwordHash || "");
  } catch {
    return false;
  }
}

/**
 * @param {string} userId
 * @param {string} role
 * @returns {string} HS256 JWT
 */
function createSessionToken(userId, role) {
  const nowSec = Math.floor(Date.now() / 1000);
  const payload = {
    sub: userId,
    role,
    iat: nowSec,
    exp: nowSec + SESSION_TTL_SECONDS,
    jti: crypto.randomBytes(8).toString("hex"), // 16 hex chars, like secrets.token_hex(8)
  };
  return jwt.sign(payload, _secret(), { algorithm: "HS256" });
}

/**
 * @param {string} token
 * @returns {object|null} decoded payload, or null if invalid/expired
 */
function decodeSessionToken(token) {
  try {
    // jsonwebtoken verifies `exp` by default; `sub` is not required by default,
    // so we enforce it explicitly to match the Python `require: ["exp", "sub"]`.
    const payload = jwt.verify(token, _secret(), { algorithms: ["HS256"] });
    if (payload.sub === undefined || payload.sub === null) return null;
    return payload;
  } catch {
    return null;
  }
}

/**
 * @param {object} payload - decoded JWT payload
 * @returns {Date} expiry as a UTC Date
 */
function tokenExpiry(payload) {
  try {
    const exp = Number(payload.exp);
    if (!Number.isFinite(exp)) return new Date();
    return new Date(exp * 1000);
  } catch {
    return new Date();
  }
}

/**
 * Set the httpOnly session cookie on an Express-style response.
 *
 * @param {import("express").Response} response
 * @param {string} token
 */
function setSessionCookie(response, token) {
  response.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_SECONDS * 1000, // Express expects milliseconds
    secure: (process.env.COOKIE_SECURE || "").toLowerCase() === "true",
  });
}

/**
 * @param {import("express").Response} response
 */
function clearSessionCookie(response) {
  response.clearCookie(SESSION_COOKIE, { path: "/" });
}

/**
 * @param {number} [length]
 * @returns {string}
 */
function generateTempPassword(length = 10) {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
  const bytes = crypto.randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

/**
 * In-memory failed-attempt tracker: MAX_FAILURES wrong passwords inside WINDOW
 * seconds locks the username for the rest of the window. Single-process dev guard.
 */
class LoginRateLimiter {
  static WINDOW = 900;
  static MAX_FAILURES = 5;

  constructor() {
    /** @type {Map<string, number[]>} */
    this._failures = new Map();
  }

  /**
   * @param {string} key
   * @returns {number[]} timestamps (seconds) within the window
   */
  _prune(key) {
    const cutoff = Date.now() / 1000 - LoginRateLimiter.WINDOW;
    const recent = (this._failures.get(key) || []).filter((t) => t > cutoff);
    this._failures.set(key, recent);
    return recent;
  }

  /**
   * Seconds remaining on the lockout, or 0.
   *
   * @param {string} key
   * @returns {number}
   */
  isLocked(key) {
    const recent = this._prune(key);
    if (recent.length >= LoginRateLimiter.MAX_FAILURES) {
      const oldest = recent[0];
      return Math.max(
        1,
        Math.floor(LoginRateLimiter.WINDOW - (Date.now() / 1000 - oldest)),
      );
    }
    return 0;
  }

  /**
   * @param {string} key
   */
  recordFailure(key) {
    const recent = this._prune(key);
    recent.push(Date.now() / 1000);
    this._failures.set(key, recent);
  }

  /**
   * @param {string} key
   */
  reset(key) {
    this._failures.delete(key);
  }
}

const loginLimiter = new LoginRateLimiter();

module.exports = {
  SESSION_COOKIE,
  SESSION_TTL_SECONDS,
  REFRESH_THRESHOLD_SECONDS,
  hashPassword,
  verifyPassword,
  createSessionToken,
  decodeSessionToken,
  tokenExpiry,
  setSessionCookie,
  clearSessionCookie,
  generateTempPassword,
  LoginRateLimiter,
  loginLimiter,
};
