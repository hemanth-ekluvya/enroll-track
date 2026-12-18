/**
 * Server-side date helpers. The pod clock is UTC — anchor "today" here, never in the browser.
 */

"use strict";

/**
 * Today's date as YYYY-MM-DD in `tz` (default: APP_TZ env, else UTC).
 *
 * @param {string} [tz] - IANA timezone name, e.g. "America/New_York"
 * @returns {string} Date string formatted as YYYY-MM-DD
 */
function todayIso(tz) {
  const zone = tz || process.env.APP_TZ || "UTC";

  // Intl validates the timezone for us — passing a bogus zone throws RangeError,
  // mirroring ZoneInfo's behavior in Python.
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const get = (type) => parts.find((p) => p.type === type).value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

module.exports = { todayIso };
