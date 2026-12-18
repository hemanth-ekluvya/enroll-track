/**
 * Reports: scoped report builders shared by the JSON preview and the
 * Excel (.xlsx) / CSV / PDF export endpoints.
 *
 * Express port of routers/reports.py.
 *
 * Dependencies (add these to package.json):
 *   - exceljs        (replaces openpyxl for .xlsx)
 *   - pdfkit         (replaces reportlab for .pdf)
 *   - csv-stringify  (optional; Node also has a simple hand-rolled CSV below)
 */

"use strict";

const express = require("express");
const ExcelJS = require("exceljs");
const PDFDocument = require("pdfkit");
const { PassThrough } = require("stream");

const { db } = require("../lib/db");
const { writeAudit } = require("../lib/events");
const {
  leadScopeFilter,
  requireRole,
  getCurrentUser,
  HttpError,
} = require("../lib/rbac");
const { getSettings } = require("../lib/settings");
const { nowUtc, todayIso } = require("../lib/util");
const { STATUS_LABELS, STAGE_INDEX } = require("../models/Lead");

const router = express.Router();

/** Wraps an async handler so rejected promises reach the Express error middleware. */
function asyncHandler(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

const REPORT_TYPES = {
  leads_detailed: "Leads Report",
  pro_wise: "PRO-wise Admissions",
  school_wise: "School-wise Admissions",
  college_wise: "College-wise Admissions",
  zone_wise: "Zone-wise Admissions",
  conversion: "Admission Conversion Rate",
  payments: "Payment Collection",
  pending_admissions: "Pending Admissions",
  lost_leads: "Lost Leads",
};

// --- date range helpers -----------------------------------------------------

/**
 * Anchor 'today' server-side — the client only picks a named period.
 *
 * @param {string} period
 * @param {string} dateFrom
 * @param {string} dateTo
 * @returns {[string|null, string|null]}
 */
function resolveRange(period, dateFrom, dateTo) {
  const today = todayIso();
  if (period === "today") return [today, today];
  if (period === "week") {
    const d = new Date(Date.now() - 6 * 24 * 60 * 60 * 1000);
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, "0");
    const day = String(d.getUTCDate()).padStart(2, "0");
    return [`${y}-${m}-${day}`, today];
  }
  if (period === "month") return [today.slice(0, 8) + "01", today];
  if (period === "year") return [today.slice(0, 4) + "-01-01", today];
  if (period === "custom" && dateFrom && dateTo) return [dateFrom, dateTo];
  return [null, null];
}

// --- query helpers ----------------------------------------------------------

function applyScope(user) {
  return leadScopeFilter(user);
}

/**
 * @param {object} user
 * @param {string|null} dateFrom
 * @param {string|null} dateTo
 * @param {string} [zoneId]
 * @param {string} [institutionId]
 * @param {string} [proId]
 * @returns {Promise<object[]>}
 */
async function leadRows(
  user,
  dateFrom,
  dateTo,
  zoneId = "",
  institutionId = "",
  proId = "",
) {
  const q = { ...applyScope(user) };
  if (dateFrom) {
    if (!q.enquiry_date) q.enquiry_date = {};
    q.enquiry_date.$gte = dateFrom;
  }
  if (dateTo) {
    if (!q.enquiry_date) q.enquiry_date = {};
    q.enquiry_date.$lte = dateTo;
  }
  if (zoneId) q.zone_id = zoneId;
  if (institutionId) q.institution_id = institutionId;
  if (proId) q.assigned_pro_id = proId;
  return db.collection("leads").find(q).sort({ created_at: -1 }).toArray();
}

/**
 * @returns {Promise<[Record<string, object>, Record<string, object>, Record<string, object>]>}
 */
async function names() {
  const [zonesArr, instsArr, prosArr] = await Promise.all([
    db.collection("zones").find().toArray(),
    db.collection("institutions").find().toArray(),
    db
      .collection("users")
      .find(
        { role: "pro" },
        {
          projection: {
            id: 1,
            full_name: 1,
            designation: 1,
            zone_ids: 1,
            institution_ids: 1,
          },
        },
      )
      .toArray(),
  ]);
  return [
    Object.fromEntries(zonesArr.map((z) => [z.id, z])),
    Object.fromEntries(instsArr.map((i) => [i.id, i])),
    Object.fromEntries(prosArr.map((p) => [p.id, p])),
  ];
}

function titleCase(s) {
  return (s || "").replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function capitalize(s) {
  return s ? s[0].toUpperCase() + s.slice(1) : "";
}

function formatDateShort(dt) {
  // "dd Mon yyyy" — e.g. "17 Dec 2026"
  const months = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];
  const d = dt instanceof Date ? dt : new Date(dt);
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${day} ${months[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

function formatInr(amount) {
  return (
    "₹" + Number(amount).toLocaleString("en-IN", { maximumFractionDigits: 0 })
  );
}

// --- buildReport ------------------------------------------------------------

/**
 * @param {object} user
 * @param {string} rtype
 * @param {string} [period]
 * @param {string} [dateFrom]
 * @param {string} [dateTo]
 * @param {string} [zoneId]
 * @param {string} [institutionId]
 * @param {string} [proId]
 * @returns {Promise<{title: string, columns: {key: string, label: string}[], rows: object[]}>}
 */
async function buildReport(
  user,
  rtype,
  period = "all",
  dateFrom = "",
  dateTo = "",
  zoneId = "",
  institutionId = "",
  proId = "",
) {
  if (user.role === "pro") {
    proId = user.id; // a PRO's reports are always personal
  }
  const [zones, insts, pros] = await names();

  // --- leads_detailed -------------------------------------------------------
  if (rtype === "leads_detailed") {
    const [frm, to] = resolveRange(period, dateFrom, dateTo);
    const leads = await leadRows(user, frm, to, zoneId, institutionId, proId);
    return {
      title: REPORT_TYPES[rtype],
      columns: [
        ["student_name", "Student"],
        ["parent_name", "Parent"],
        ["student_phone", "Student Phone"],
        ["student_location", "Location"],
        ["institution", "Institution"],
        ["zone", "Zone"],
        ["interested_class", "Class / Course"],
        ["academic_year", "Academic Year"],
        ["source", "Lead Source"],
        ["status", "Admission Status"],
        ["pro", "PRO"],
        ["enquiry_date", "Enquiry Date"],
        ["created", "Created On"],
      ].map(([key, label]) => ({ key, label })),
      rows: leads.map((l) => ({
        student_name: l.student_name,
        parent_name: l.parent_name,
        student_phone: l.student_phone,
        student_location: l.student_location,
        institution: (insts[l.institution_id] || {}).name || "",
        zone: (zones[l.zone_id] || {}).name || "",
        interested_class: l.interested_class,
        academic_year: l.academic_year,
        source: titleCase(l.lead_source || ""),
        status: STATUS_LABELS[l.status] || l.status,
        pro: (pros[l.assigned_pro_id] || {}).full_name || "",
        enquiry_date: l.enquiry_date || "",
        created: formatDateShort(l.created_at),
      })),
    };
  }

  const leads = await leadRows(user, null, null, zoneId, institutionId, proId);

  // --- pro_wise / school_wise / college_wise / zone_wise --------------------
  if (
    ["pro_wise", "school_wise", "college_wise", "zone_wise"].includes(rtype)
  ) {
    if (rtype === "pro_wise") {
      const by = {};
      for (const l of leads) {
        if (!by[l.assigned_pro_id]) by[l.assigned_pro_id] = [];
        by[l.assigned_pro_id].push(l);
      }
      const rows = [];
      for (const [pid, mine] of Object.entries(by)) {
        const p = pros[pid] || {};
        const initial = mine.filter(
          (l) =>
            l.status === "initial_payment_done" ||
            l.status === "final_payment_done",
        ).length;
        const final = mine.filter(
          (l) => l.status === "final_payment_done",
        ).length;
        rows.push({
          pro: p.full_name || "Unknown",
          designation: (p.designation || "").toUpperCase(),
          zone: (p.zone_ids || [])
            .map((z) => (zones[z] || {}).name || "")
            .sort()
            .join(", "),
          institutions: (p.institution_ids || [])
            .map((i) => (insts[i] || {}).name || "")
            .sort()
            .join(", "),
          total: mine.length,
          interested: mine.filter((l) => l.status === "interested").length,
          initial,
          final,
          lost: mine.filter((l) => l.status === "lost").length,
          rate: mine.length
            ? `${Math.round((initial / mine.length) * 1000) / 10}%`
            : "0%",
        });
      }
      rows.sort((a, b) => b.final - a.final);
      return {
        title: REPORT_TYPES[rtype],
        columns: [
          ["pro", "PRO"],
          ["designation", "Designation"],
          ["zone", "Zone"],
          ["institutions", "Institutions"],
          ["total", "Total Leads"],
          ["interested", "Interested"],
          ["initial", "Initial Payments"],
          ["final", "Final Admissions"],
          ["lost", "Lost"],
          ["rate", "Conversion Rate"],
        ].map(([key, label]) => ({ key, label })),
        rows,
      };
    }

    // school_wise / college_wise / zone_wise
    let key, wantedType;
    if (rtype === "zone_wise") {
      key = "zone_id";
      wantedType = null;
    } else {
      key = "institution_id";
      wantedType = rtype === "school_wise" ? "school" : "college";
    }
    const scoped = leads.filter(
      (l) =>
        wantedType === null ||
        (insts[l.institution_id] || {}).type === wantedType,
    );
    const group = {};
    for (const l of scoped) {
      const src = (key === "zone_id" ? zones : insts)[l[key]] || {};
      if (!group[l[key]]) {
        group[l[key]] = {
          name: src.name || "Unknown",
          location: src.location || "",
          leads: 0,
          admissions: 0,
        };
      }
      group[l[key]].leads += 1;
      if (
        l.status === "initial_payment_done" ||
        l.status === "final_payment_done"
      ) {
        group[l[key]].admissions += 1;
      }
    }
    const rows = Object.values(group).map((g) => {
      const row = {
        name: g.name,
        leads: g.leads,
        admissions: g.admissions,
        rate: g.leads
          ? `${Math.round((g.admissions / g.leads) * 1000) / 10}%`
          : "0%",
      };
      if (key === "institution_id") row.location = g.location;
      return row;
    });
    rows.sort((a, b) => b.leads - a.leads);

    const cols = [
      {
        key: "name",
        label:
          rtype === "zone_wise"
            ? "Zone"
            : rtype === "school_wise"
              ? "School"
              : "College",
      },
    ];
    if (key === "institution_id")
      cols.push({ key: "location", label: "Location" });
    cols.push(
      { key: "leads", label: "Total Leads" },
      { key: "admissions", label: "Admissions" },
      { key: "rate", label: "Conversion Rate" },
    );
    return { title: REPORT_TYPES[rtype], columns: cols, rows };
  }

  // --- conversion -----------------------------------------------------------
  if (rtype === "conversion") {
    const stages = [
      "not_initiated",
      "contacted",
      "interested",
      "initial_payment_done",
      "final_payment_done",
    ];
    const total = leads.length;
    const rows = [];
    for (const s of stages) {
      const reached = leads.filter(
        (l) => (STAGE_INDEX[l.status] ?? -1) >= STAGE_INDEX[s],
      ).length;
      rows.push({
        stage: STATUS_LABELS[s],
        count: reached,
        pct: total ? `${Math.round((reached / total) * 1000) / 10}%` : "0%",
      });
    }
    const lost = leads.filter((l) => l.status === "lost").length;
    const final = leads.filter((l) => l.status === "final_payment_done").length;
    rows.push({
      stage: "Lost / Not Interested",
      count: lost,
      pct: total ? `${Math.round((lost / total) * 1000) / 10}%` : "0%",
    });
    rows.push({
      stage: "Final Conversion Rate",
      count: final,
      pct: total ? `${Math.round((final / total) * 1000) / 10}%` : "0%",
    });
    return {
      title: REPORT_TYPES[rtype],
      columns: [
        { key: "stage", label: "Stage" },
        { key: "count", label: "Leads" },
        { key: "pct", label: "Share" },
      ],
      rows,
    };
  }

  // --- payments -------------------------------------------------------------
  if (rtype === "payments") {
    let q = {};
    if (user.role === "admin") {
      q = { zone_id: { $in: user.zone_ids || [] } };
    }
    if (user.role === "pro") {
      q = { assigned_pro_id: user.id };
    }
    if (proId && (user.role === "admin" || user.role === "super_admin")) {
      q.assigned_pro_id = proId;
    }
    const pays = await db
      .collection("payments")
      .find(q)
      .sort({ created_at: -1 })
      .toArray();
    return {
      title: REPORT_TYPES[rtype],
      columns: [
        ["lead", "Student"],
        ["type", "Payment Type"],
        ["amount", "Amount (INR)"],
        ["date", "Payment Date"],
        ["reference", "Reference"],
        ["mode", "Mode"],
        ["status", "Verification"],
        ["verified_by", "Verified By"],
        ["recorded_by", "Recorded By"],
      ].map(([key, label]) => ({ key, label })),
      rows: pays.map((p) => ({
        lead: p.lead_name,
        type: capitalize(p.payment_type),
        amount: formatInr(p.amount),
        date: p.payment_date || "",
        reference: p.reference_number || "",
        mode: titleCase(p.payment_mode || ""),
        status: capitalize(p.verification_status),
        verified_by: p.verified_by_name || "—",
        recorded_by: p.created_by_name || "",
      })),
    };
  }

  // --- pending_admissions ---------------------------------------------------
  if (rtype === "pending_admissions") {
    const pend = leads.filter((l) =>
      ["not_initiated", "contacted", "interested"].includes(l.status),
    );
    const daysNow = nowUtc();
    const rows = pend.map((l) => ({
      student: l.student_name,
      institution: (insts[l.institution_id] || {}).name || "",
      stage: STATUS_LABELS[l.status] || l.status,
      pro: (pros[l.assigned_pro_id] || {}).full_name || "",
      next_followup: l.next_followup_date || "—",
      days_open: Math.floor((daysNow - l.created_at) / (24 * 60 * 60 * 1000)),
    }));
    rows.sort((a, b) => b.days_open - a.days_open);
    return {
      title: REPORT_TYPES[rtype],
      columns: [
        ["student", "Student"],
        ["institution", "Institution"],
        ["stage", "Current Stage"],
        ["pro", "PRO"],
        ["next_followup", "Next Follow-up"],
        ["days_open", "Days Open"],
      ].map(([key, label]) => ({ key, label })),
      rows,
    };
  }

  // --- lost_leads -----------------------------------------------------------
  const lost = leads.filter((l) => l.status === "lost");
  const lostDates = {};
  const remarks = {};
  const historyCursor = db
    .collection("lead_status_history")
    .find({ new_status: "lost" })
    .sort({ created_at: -1 });
  for await (const h of historyCursor) {
    if (!(h.lead_id in lostDates)) {
      lostDates[h.lead_id] = formatDateShort(h.created_at);
    }
    if (!(h.lead_id in remarks)) {
      remarks[h.lead_id] = h.remark || "";
    }
  }
  return {
    title: REPORT_TYPES[rtype],
    columns: [
      ["student", "Student"],
      ["institution", "Institution"],
      ["zone", "Zone"],
      ["pro", "PRO"],
      ["lost_on", "Lost On"],
      ["remark", "Remark"],
    ].map(([key, label]) => ({ key, label })),
    rows: lost.map((l) => ({
      student: l.student_name,
      institution: (insts[l.institution_id] || {}).name || "",
      zone: (zones[l.zone_id] || {}).name || "",
      pro: (pros[l.assigned_pro_id] || {}).full_name || "",
      lost_on: lostDates[l.id] || "—",
      remark: remarks[l.id] || "",
    })),
  };
}

// --- GET /api/reports/table --------------------------------------------------

router.get(
  "/table",
  asyncHandler(async (req, res) => {
    const user = requireRole(
      "pro",
      "admin",
      "super_admin",
    )(await getCurrentUser(req));
    const rtype = req.query.rtype || "";
    if (!REPORT_TYPES[rtype]) {
      throw new HttpError(400, "Unknown report type.");
    }
    const table = await buildReport(
      user,
      rtype,
      req.query.period || "all",
      req.query.date_from || "",
      req.query.date_to || "",
      req.query.zone_id || "",
      req.query.institution_id || "",
      req.query.pro_id || "",
    );
    res.json(table);
  }),
);

// --- export helpers ----------------------------------------------------------

function filename(rtype, ext) {
  return `${rtype}_${todayIso()}.${ext}`;
}

/**
 * Build an .xlsx buffer via ExcelJS.
 *
 * @param {{title: string, columns: object[], rows: object[]}} table
 * @returns {Promise<Buffer>}
 */
async function xlsxBytes(table) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet((table.title || "Report").slice(0, 31));
  ws.addRow(table.columns.map((c) => c.label));
  for (const row of table.rows) {
    ws.addRow(table.columns.map((c) => row[c.key] ?? ""));
  }
  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}

/**
 * Build a CSV string (RFC 4180 quoting).
 *
 * @param {{columns: object[], rows: object[]}} table
 * @returns {string}
 */
function csvText(table) {
  const esc = (v) => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [];
  lines.push(table.columns.map((c) => esc(c.label)).join(","));
  for (const row of table.rows) {
    lines.push(table.columns.map((c) => esc(row[c.key] ?? "")).join(","));
  }
  return lines.join("\r\n") + "\r\n";
}

/**
 * Build a PDF buffer via PDFKit, landscape A4.
 *
 * @param {{title: string, columns: object[], rows: object[]}} table
 * @param {string} orgName
 * @returns {Promise<Buffer>}
 */
function pdfBytes(table, orgName) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      layout: "landscape",
      margins: { top: 36, left: 36, right: 36, bottom: 36 },
      info: { Title: table.title },
    });
    const chunks = [];
    const stream = new PassThrough();
    stream.on("data", (c) => chunks.push(c));
    stream.on("end", () => resolve(Buffer.concat(chunks)));
    stream.on("error", reject);
    doc.pipe(stream);

    // Title + generated line
    doc.fontSize(16).text(`${orgName} — ${table.title}`, { align: "left" });
    doc.moveDown(0.2);
    doc
      .fontSize(9)
      .fillColor("#475569")
      .text(
        `Generated ${formatDateShort(nowUtc())} • ${table.rows.length} record(s)`,
      );
    doc.moveDown(0.6);
    doc.fillColor("#000000");

    // Columns as a table. PDFKit has no built-in table — draw rows manually.
    const pageWidth =
      doc.page.width - doc.page.margins.left - doc.page.margins.right;
    const colCount = table.columns.length || 1;
    const colWidth = pageWidth / colCount;
    const startX = doc.page.margins.left;
    const rowHeight = 18;
    const headerHeight = 22;

    let y = doc.y;
    const drawHeader = () => {
      doc.rect(startX, y, pageWidth, headerHeight).fill("#1E3A8A");
      doc.fillColor("#FFFFFF").fontSize(8);
      table.columns.forEach((c, i) => {
        doc.text(c.label, startX + i * colWidth + 3, y + 6, {
          width: colWidth - 6,
          ellipsis: true,
          lineBreak: false,
        });
      });
      y += headerHeight;
      doc.fillColor("#000000");
    };

    drawHeader();

    table.rows.forEach((row, idx) => {
      if (y + rowHeight > doc.page.height - doc.page.margins.bottom) {
        doc.addPage();
        y = doc.page.margins.top;
        drawHeader();
      }
      if (idx % 2 === 1) {
        doc.rect(startX, y, pageWidth, rowHeight).fill("#F1F5F9");
      }
      doc.fillColor("#000000").fontSize(8);
      table.columns.forEach((c, i) => {
        const val = row[c.key] ?? "";
        doc.text(String(val), startX + i * colWidth + 3, y + 5, {
          width: colWidth - 6,
          ellipsis: true,
          lineBreak: false,
        });
      });
      // Row grid line
      doc
        .strokeColor("#CBD5E1")
        .lineWidth(0.4)
        .moveTo(startX, y + rowHeight)
        .lineTo(startX + pageWidth, y + rowHeight)
        .stroke();
      y += rowHeight;
    });

    doc.end();
  });
}

// --- GET /api/reports/export -------------------------------------------------

router.get(
  "/export",
  asyncHandler(async (req, res) => {
    const user = requireRole(
      "pro",
      "admin",
      "super_admin",
    )(await getCurrentUser(req));
    const rtype = req.query.rtype || "";
    const format = req.query.format || "xlsx";
    if (!REPORT_TYPES[rtype]) {
      throw new HttpError(400, "Unknown report type.");
    }
    if (!["xlsx", "csv", "pdf"].includes(format)) {
      throw new HttpError(400, "Unsupported export format.");
    }
    const table = await buildReport(
      user,
      rtype,
      req.query.period || "all",
      req.query.date_from || "",
      req.query.date_to || "",
      req.query.zone_id || "",
      req.query.institution_id || "",
      req.query.pro_id || "",
    );
    await writeAudit(
      "export_report",
      user,
      "report",
      rtype,
      `Exported ${REPORT_TYPES[rtype]} as ${format.toUpperCase()} (${table.rows.length} rows)`,
    );

    const fname = filename(rtype, format);
    if (format === "xlsx") {
      const buf = await xlsxBytes(table);
      res.setHeader(
        "Content-Type",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      );
      res.setHeader("Content-Disposition", `attachment; filename="${fname}"`);
      res.send(buf);
    } else if (format === "csv") {
      const text = csvText(table);
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="${fname}"`);
      res.send(text);
    } else {
      const settings = await getSettings();
      const buf = await pdfBytes(table, settings.org_name);
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `attachment; filename="${fname}"`);
      res.send(buf);
    }
  }),
);

module.exports = { router, buildReport, REPORT_TYPES };
