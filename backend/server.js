/**
 * Admission Management System API — Node.js / Express port of server.py
 */

"use strict";

require("dotenv").config({ path: require("path").resolve(__dirname, ".env") });

const express = require("express");
const cors = require("cors");

const { client, ensureIndexes } = require("./lib/db");
const routes = {
  auth: require("./routes/authRoutes"),
  dashboard: require("./routes/dashboardRoutes"),
  followups: require("./routes/followupRoutes"),
  leads: require("./routes/leadRoutes"),
  org: require("./routes/orgRoutes"),
  payments: require("./routes/paymentRoutes"),
  reports: require("./routes/reportRoutes"),
  system: require("./routes/systemRoutes"),
  users: require("./routes/userRoutes"),
  attendance: require("./routes/attendanceRoutes"),
};

const app = express();

// --- CORS -------------------------------------------------------------------
// Mirrors FastAPI's CORSMiddleware: credentials on, origins from CORS_ORIGINS
// (comma-separated, default "*"), all methods/headers.
const corsOrigins = (process.env.CORS_ORIGINS || "*").split(",");
app.use(
  cors({
    origin:
      corsOrigins.length === 1 && corsOrigins[0] === "*" ? true : corsOrigins,
    credentials: true,
    methods: "*",
    allowedHeaders: "*",
  }),
);

// Cookie + JSON body parsing (needed for the httpOnly session cookie and POSTs).
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(require("cookie-parser")());

// --- Logging ----------------------------------------------------------------
// Express doesn't ship a basicConfig; use a tiny middleware that logs requests.
app.use((req, _res, next) => {
  console.log(
    `${new Date().toISOString()} - ${req.method} ${req.originalUrl} - INFO`,
  );
  next();
});

// --- /api router ------------------------------------------------------------
const apiRouter = express.Router();

apiRouter.get("/", (_req, res) => {
  res.json({ message: "Admission Management System API", status: "ok" });
});

// Feature routers — every one is mounted on /api.
// Each router module exports { router, ... } with the same named sub-routers
// that Python had. Adjust the mount paths if your Express routers use their
// own internal prefixes.
apiRouter.use("/auth", routes.auth.router);
apiRouter.use("/org", routes.org.router);
apiRouter.use("/zones", routes.org.zonesRouter);
apiRouter.use("/institutions", routes.org.institutionsRouter);
apiRouter.use("/users", routes.users.router);
apiRouter.use("/leads", routes.leads.router);
apiRouter.use("/follow-ups", routes.followups.router);
apiRouter.use("/leads", routes.followups.leadRouter);
apiRouter.use("/payments", routes.payments.router);
apiRouter.use("/leads", routes.payments.leadRouter);
apiRouter.use("/dashboard", routes.dashboard.router);
apiRouter.use("/reports", routes.reports.router);
apiRouter.use("/attendance", routes.attendance.router);
apiRouter.use("/", routes.system.router); // /notifications, /settings, /audit-logs

app.use("/api", apiRouter);

// --- Error handler ----------------------------------------------------------
// Maps HttpError (from lib/auth.js) to { detail } with the right status, and
// falls back to 500 for anything else — the analogue of FastAPI's automatic
// HTTPException handling.
app.use((err, _req, res, _next) => {
  const status = err && err.status ? err.status : 500;
  const detail = err && err.detail ? err.detail : "Internal Server Error";
  if (status >= 500) console.error(err);
  res.status(status).json({ detail });
});

// --- Startup: kick off ensureIndexes() (non-blocking, like the Python task) -
const port = process.env.PORT || 8000;

const server = app.listen(port, () => {
  console.log(`API listening on :${port}`);
});

// Fire-and-forget index creation; never block boot on it.
ensureIndexes().catch((err) => {
  console.error("ensureIndexes failed:", err);
});

// --- Graceful shutdown ------------------------------------------------------
async function shutdown(signal) {
  console.log(`${signal} received, shutting down`);
  server.close(async () => {
    try {
      await client.close();
    } finally {
      process.exit(0);
    }
  });
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

module.exports = app;
