/**
 * Idempotent demo seed for the Admission Management System.
 *
 * Run:  node seed.js           (seeds only if the DB is empty)
 *       node seed.js --reset   (drops AMS collections and reseeds)
 *
 * Demo credentials (development only — replace before production, see README):
 *   super@123 / super@123   (Super Admin)
 *   admin@123 / admin@123   (Admin — North Zone)
 *   pro@123   / pro@123     (PRO — North Zone)
 * Passwords are bcrypt-hashed; nothing is stored in plain text.
 */

"use strict";

const crypto = require("crypto");
const { db, ensureIndexes } = require("./lib/db");
const { hashPassword } = require("./lib/security");
const { phoneKey } = require("./lib/util");

const COLLECTIONS = [
  "users",
  "zones",
  "institutions",
  "leads",
  "lead_status_history",
  "follow_ups",
  "payments",
  "notifications",
  "audit_logs",
  "settings",
];

const STAGES = [
  "not_initiated",
  "contacted",
  "interested",
  "initial_payment_done",
  "final_payment_done",
];

function uid() {
  return crypto.randomUUID();
}

function daysAgo(n) {
  return new Date(Date.now() - n * 24 * 60 * 60 * 1000);
}

function formatDate(dt) {
  // YYYY-MM-DD in UTC, matching Python's dt.strftime("%Y-%m-%d") on an aware UTC datetime.
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const day = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Deterministic PRNG (mulberry32) — same seed = same sequence. */
function makeRng(seed) {
  let a = seed >>> 0;
  return {
    next() {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    randint(lo, hi) {
      // inclusive both ends, like Python's random.randint
      return Math.floor(this.next() * (hi - lo + 1)) + lo;
    },
    choice(arr) {
      return arr[Math.floor(this.next() * arr.length)];
    },
  };
}

async function seed() {
  const reset = process.argv.includes("--reset");
  if (reset && process.env.ALLOW_SEED_RESET !== "yes") {
    console.log(
      "Refusing --reset: it wipes all AMS data. Re-run with ALLOW_SEED_RESET=yes (never in production).",
    );
    return;
  }
  if (reset) {
    for (const c of COLLECTIONS) {
      try {
        await db.collection(c).drop();
      } catch {
        // NamespaceNotFound is fine — collection may not exist yet.
      }
    }
    await ensureIndexes();
  } else if ((await db.collection("users").countDocuments({})) > 0) {
    console.log("Database already seeded — run with --reset to reseed.");
    return;
  }
  await ensureIndexes();

  const rnd = makeRng(42);

  // --- zones ----------------------------------------------------------------
  const zones = [
    {
      id: uid(),
      name: "North Zone",
      description: "Delhi NCR & Haryana campuses",
    },
    {
      id: uid(),
      name: "South Zone",
      description: "Bengaluru & Chennai campuses",
    },
    { id: uid(), name: "West Zone", description: "Mumbai & Pune campuses" },
  ];
  for (const z of zones) {
    z.name_lower = z.name.toLowerCase();
    z.is_active = true;
    z.created_at = daysAgo(200);
  }
  await db.collection("zones").insertMany(zones.map((z) => ({ ...z })));
  const [zN, zS, zW] = zones;

  // --- institutions ---------------------------------------------------------
  const instDefs = [
    [
      "Educare Public School, Dwarka",
      "school",
      "Sector 12, Dwarka, New Delhi",
      zN,
    ],
    [
      "Educare College of Engineering, Gurugram",
      "college",
      "Sohna Road, Gurugram, Haryana",
      zN,
    ],
    [
      "Educare International School, Whitefield",
      "school",
      "Whitefield Main Road, Bengaluru",
      zS,
    ],
    [
      "Educare Arts & Science College, Chennai",
      "college",
      "Anna Nagar, Chennai, Tamil Nadu",
      zS,
    ],
    [
      "Educare Junior College, Andheri",
      "college",
      "Andheri West, Mumbai, Maharashtra",
      zW,
    ],
    [
      "Educare Global School, Baner",
      "school",
      "Baner Road, Pune, Maharashtra",
      zW,
    ],
  ];
  const institutions = instDefs.map(([name, t, loc, z]) => ({
    id: uid(),
    name,
    name_lower: name.toLowerCase(),
    type: t,
    location: loc,
    zone_id: z.id,
    is_active: true,
    created_at: daysAgo(190),
  }));
  await db
    .collection("institutions")
    .insertMany(institutions.map((i) => ({ ...i })));
  const [iN1, iN2, iS1, iS2, iW1, iW2] = institutions;

  // --- users ----------------------------------------------------------------
  // hashPassword is async; build users with a placeholder then fill in hashes.
  const userDefs = [
    [
      "super@123",
      "super@123",
      "Rajesh Malhotra",
      "+91 98100 11001",
      "other",
      "super_admin",
      [],
      [],
      "active",
      150,
    ],
    [
      "admin@123",
      "admin@123",
      "Priya Nair",
      "+91 98100 22002",
      "zonal",
      "admin",
      [zN.id],
      [iN1.id, iN2.id],
      "active",
      150,
    ],
    [
      "admin.south",
      "admin@456",
      "Karthik Subramanian",
      "+91 98450 22003",
      "zonal",
      "admin",
      [zS.id],
      [iS1.id, iS2.id],
      "active",
      150,
    ],
    [
      "pro@123",
      "pro@123",
      "John Sharma",
      "+91 99100 33001",
      "pro",
      "pro",
      [zN.id],
      [iN1.id, iN2.id],
      "active",
      150,
    ],
    [
      "anita.verma",
      "pro@456",
      "Anita Verma",
      "+91 99100 33002",
      "pro",
      "pro",
      [zN.id],
      [iN1.id],
      "active",
      150,
    ],
    [
      "ravi.kumar",
      "pro@456",
      "Ravi Kumar",
      "+91 99450 33003",
      "pro",
      "pro",
      [zS.id],
      [iS1.id, iS2.id],
      "active",
      150,
    ],
    [
      "meera.iyer",
      "pro@456",
      "Meera Iyer",
      "+91 99450 33004",
      "principal",
      "pro",
      [zS.id],
      [iS2.id],
      "active",
      150,
    ],
    [
      "sameer.patil",
      "pro@456",
      "Sameer Patil",
      "+91 99200 33005",
      "pro",
      "pro",
      [zW.id],
      [iW1.id, iW2.id],
      "active",
      150,
    ],
    [
      "neha.gupta",
      "pro@456",
      "Neha Gupta",
      "+91 99100 44001",
      "pro",
      "pro",
      [zN.id],
      [iN2.id],
      "pending",
      2,
    ],
    [
      "arjun.reddy",
      "pro@456",
      "Arjun Reddy",
      "+91 99450 44002",
      "principal",
      "pro",
      [zS.id],
      [iS1.id],
      "pending",
      1,
    ],
  ];

  const users = [];
  for (const [
    username,
    password,
    full_name,
    phone,
    designation,
    role,
    zone_ids,
    inst_ids,
    status,
    created,
  ] of userDefs) {
    users.push({
      id: uid(),
      username,
      username_lc: username.toLowerCase(),
      full_name,
      phone,
      designation,
      role,
      status,
      zone_ids,
      institution_ids: inst_ids,
      password_hash: await hashPassword(password),
      rejection_reason: null,
      created_at: daysAgo(created),
      created_by_id: null,
      approved_by_id: null,
      approved_by_name: null,
      approved_at: null,
      last_login_at: null,
    });
  }
  const [
    superAdmin,
    admin,
    adminS,
    proMain,
    pro2,
    pro3,
    pro4,
    pro5,
    pending1,
    pending2,
  ] = users;
  await db.collection("users").insertMany(users.map((u) => ({ ...u })));

  // --- lookup data for random lead generation -------------------------------
  const first = [
    "Aarav",
    "Diya",
    "Vihaan",
    "Ananya",
    "Aditya",
    "Ishita",
    "Kabir",
    "Saanvi",
    "Rohan",
    "Myra",
    "Arjun",
    "Kavya",
    "Reyansh",
    "Aadhya",
    "Krish",
    "Pari",
    "Dhruv",
    "Riya",
    "Yash",
    "Tara",
    "Nikhil",
    "Sneha",
    "Om",
    "Zara",
    "Ayaan",
    "Meher",
    "Ishaan",
    "Nisha",
  ];
  const last = [
    "Sharma",
    "Iyer",
    "Patel",
    "Reddy",
    "Singh",
    "Menon",
    "Kulkarni",
    "Gupta",
    "Rao",
    "Joshi",
  ];
  const parents = [
    "Suresh",
    "Lakshmi",
    "Ramesh",
    "Sunita",
    "Vikram",
    "Geeta",
    "Anil",
    "Pooja",
    "Manoj",
    "Rekha",
  ];
  const localities = {
    [zN.id]: [
      "Janakpuri, New Delhi",
      "Dwarka Sector 7, New Delhi",
      "DLF Phase 3, Gurugram",
      "Palam Vihar, Gurugram",
      "Uttam Nagar, New Delhi",
    ],
    [zS.id]: [
      "Indiranagar, Bengaluru",
      "Koramangala, Bengaluru",
      "T. Nagar, Chennai",
      "Velachery, Chennai",
      "Marathahalli, Bengaluru",
    ],
    [zW.id]: [
      "Andheri East, Mumbai",
      "Powai, Mumbai",
      "Kothrud, Pune",
      "Aundh, Pune",
      "Wakad, Pune",
    ],
  };
  const courses = {
    school: ["Grade 1", "Grade 5", "Grade 8", "Grade 9", "Grade 11 Science"],
    college: [
      "B.Tech Computer Science",
      "B.Com",
      "BBA",
      "B.Sc Physics",
      "BA English",
      "B.Tech Mechanical",
    ],
  };
  const sources = [
    "walk_in",
    "phone_call",
    "website",
    "social_media",
    "reference",
    "school_campaign",
    "other",
  ];

  // (pro, institutions, statuses) — same mix as the Python seed.
  const plan = [
    [
      proMain,
      [iN1, iN2],
      [
        "not_initiated",
        "not_initiated",
        "contacted",
        "contacted",
        "interested",
        "interested",
        "initial_payment_done",
        "final_payment_done",
        "final_payment_done",
        "lost",
        "interested",
        "contacted",
      ],
    ],
    [
      pro2,
      [iN1],
      [
        "contacted",
        "interested",
        "final_payment_done",
        "not_initiated",
        "lost",
      ],
    ],
    [
      pro3,
      [iS1, iS2],
      [
        "interested",
        "initial_payment_done",
        "final_payment_done",
        "contacted",
        "not_initiated",
      ],
    ],
    [pro4, [iS2], ["contacted", "interested", "lost", "final_payment_done"]],
    [
      pro5,
      [iW1, iW2],
      [
        "not_initiated",
        "contacted",
        "interested",
        "initial_payment_done",
        "final_payment_done",
      ],
    ],
  ];

  const leads = [];
  const history = [];
  const followUps = [];
  const payments = [];
  let nameI = 0;
  const proById = Object.fromEntries(users.map((u) => [u.id, u]));
  const adminForZone = {
    [zN.id]: admin,
    [zS.id]: adminS,
    [zW.id]: superAdmin,
  };

  const DAY_MS = 24 * 60 * 60 * 1000;
  const addDays = (dt, n) => new Date(dt.getTime() + n * DAY_MS);
  const addHours = (dt, n) => new Date(dt.getTime() + n * 60 * 60 * 1000);

  for (const [pro, pinsts, statuses] of plan) {
    for (let idx = 0; idx < statuses.length; idx++) {
      const status = statuses[idx];
      const inst = pinsts[idx % pinsts.length];
      const fn = first[nameI % first.length];
      const ln = last[(nameI * 3) % last.length];
      nameI += 1;
      const created = daysAgo(rnd.randint(3, 170));
      const sphone = `+91 9${rnd.randint(100000000, 999999999)}`;
      const lead = {
        id: uid(),
        student_name: `${fn} ${ln}`,
        student_phone: sphone,
        student_phone_key: phoneKey(sphone),
        parent_name: `${parents[nameI % parents.length]} ${ln}`,
        parent_phone: `+91 9${rnd.randint(100000000, 999999999)}`,
        student_location: rnd.choice(localities[inst.zone_id]),
        interested_class: rnd.choice(courses[inst.type]),
        academic_year: "2026-27",
        institution_id: inst.id,
        zone_id: inst.zone_id,
        lead_source: rnd.choice(sources),
        enquiry_date: formatDate(created),
        remarks: rnd.choice([
          "Parent keen on hostel facility.",
          "Asked about scholarship options.",
          "Sibling already studying with us.",
          "Prefers morning batch.",
          "",
        ]),
        status,
        assigned_pro_id: pro.id,
        created_by_id: pro.id,
        created_at: created,
        updated_at: created,
        last_followup_at: null,
        next_followup_date: null,
      };

      // Status history walking the pipeline up to the current stage.
      let t = created;
      history.push({
        id: uid(),
        lead_id: lead.id,
        previous_status: null,
        new_status: "not_initiated",
        changed_by_id: pro.id,
        changed_by_name: pro.full_name,
        changed_by_role: "pro",
        remark: "Lead created",
        created_at: t,
      });

      const targetIdx = STAGES.includes(status)
        ? STAGES.indexOf(status)
        : rnd.randint(1, 2);
      let prev = "not_initiated";
      const verifier = adminForZone[inst.zone_id];

      for (let si = 1; si <= targetIdx; si++) {
        const s = STAGES[si];
        t = addDays(t, rnd.randint(1, 4));
        if (s === "initial_payment_done" || s === "final_payment_done") {
          const ptype = s === "initial_payment_done" ? "initial" : "final";
          const amount =
            ptype === "initial"
              ? inst.type === "school"
                ? 15000
                : 25000
              : inst.type === "school"
                ? 45000
                : 85000;
          payments.push({
            id: uid(),
            lead_id: lead.id,
            lead_name: lead.student_name,
            payment_type: ptype,
            amount: Number(amount),
            payment_date: formatDate(t),
            reference_number: `TXN${rnd.randint(10000000, 99999999)}`,
            payment_mode: rnd.choice(["upi", "bank_transfer", "cash", "card"]),
            note: "",
            zone_id: inst.zone_id,
            assigned_pro_id: pro.id,
            verification_status: "verified",
            verified_by_id: verifier.id,
            verified_by_name: verifier.full_name,
            verification_date: addHours(t, 6),
            rejection_reason: null,
            created_by_id: pro.id,
            created_by_name: pro.full_name,
            created_at: t,
          });
          history.push({
            id: uid(),
            lead_id: lead.id,
            previous_status: prev,
            new_status: s,
            changed_by_id: verifier.id,
            changed_by_name: verifier.full_name,
            changed_by_role: verifier.role,
            remark: `Stage advanced automatically: ${ptype} payment verified.`,
            created_at: addHours(t, 6),
          });
        } else {
          history.push({
            id: uid(),
            lead_id: lead.id,
            previous_status: prev,
            new_status: s,
            changed_by_id: pro.id,
            changed_by_name: pro.full_name,
            changed_by_role: "pro",
            remark:
              {
                contacted: "Spoke with the parent over phone.",
                interested: "Family visited campus and liked the facilities.",
              }[s] || "",
            created_at: t,
          });
        }
        prev = s;
      }

      if (status === "lost") {
        t = addDays(t, 2);
        history.push({
          id: uid(),
          lead_id: lead.id,
          previous_status: prev,
          new_status: "lost",
          changed_by_id: pro.id,
          changed_by_name: pro.full_name,
          changed_by_role: "pro",
          remark: "Opted for another institution closer to home.",
          created_at: t,
        });
      }

      lead.updated_at = t;
      leads.push(lead);

      // Follow-ups: a completed one in the past, plus a pending one for live pipelines.
      if (status !== "not_initiated") {
        const doneAt = addDays(created, 2);
        followUps.push({
          id: uid(),
          lead_id: lead.id,
          lead_name: lead.student_name,
          lead_phone: lead.student_phone,
          institution_name: inst.name,
          pro_id: pro.id,
          pro_name: pro.full_name,
          zone_id: inst.zone_id,
          note: "Shared the fee structure and brochure.",
          followup_date: formatDate(doneAt),
          contact_method: rnd.choice(["phone_call", "whatsapp", "in_person"]),
          status: "completed",
          completed_at: doneAt,
          created_by_id: pro.id,
          created_by_name: pro.full_name,
          created_at: created,
        });
        lead.last_followup_at = doneAt;
      }

      if (
        [
          "not_initiated",
          "contacted",
          "interested",
          "initial_payment_done",
        ].includes(status)
      ) {
        const offset = rnd.choice([-3, -1, 0, 0, 1, 3, 6]);
        const fdate = formatDate(new Date(Date.now() + offset * DAY_MS));
        followUps.push({
          id: uid(),
          lead_id: lead.id,
          lead_name: lead.student_name,
          lead_phone: lead.student_phone,
          institution_name: inst.name,
          pro_id: pro.id,
          pro_name: pro.full_name,
          zone_id: inst.zone_id,
          note: {
            not_initiated: "Make the first call to the parent.",
            contacted: "Call back to schedule a campus visit.",
            interested: "Collect documents and discuss the initial payment.",
            initial_payment_done: "Remind about the final payment deadline.",
          }[status],
          followup_date: fdate,
          contact_method: rnd.choice(["phone_call", "whatsapp", "in_person"]),
          status: "pending",
          completed_at: null,
          created_by_id: pro.id,
          created_by_name: pro.full_name,
          created_at: daysAgo(1),
        });
        lead.next_followup_date = fdate;
      }
    }
  }

  // One pending (unverified) initial payment for an 'interested' lead of the demo PRO.
  const pendingLead = leads.find(
    (l) => l.assigned_pro_id === proMain.id && l.status === "interested",
  );
  payments.push({
    id: uid(),
    lead_id: pendingLead.id,
    lead_name: pendingLead.student_name,
    payment_type: "initial",
    amount: 15000.0,
    payment_date: formatDate(daysAgo(1)),
    reference_number: "UPI4471029381",
    payment_mode: "upi",
    note: "Paid via PhonePe at the campus counter.",
    zone_id: pendingLead.zone_id,
    assigned_pro_id: proMain.id,
    verification_status: "pending",
    verified_by_id: null,
    verified_by_name: null,
    verification_date: null,
    rejection_reason: null,
    created_by_id: proMain.id,
    created_by_name: proMain.full_name,
    created_at: daysAgo(1),
  });

  if (leads.length) await db.collection("leads").insertMany(leads);
  if (history.length)
    await db.collection("lead_status_history").insertMany(history);
  if (followUps.length) await db.collection("follow_ups").insertMany(followUps);
  if (payments.length) await db.collection("payments").insertMany(payments);

  // --- notifications --------------------------------------------------------
  const now = new Date();
  const notes = [
    [
      superAdmin,
      "New registration pending approval",
      "Neha Gupta (PRO) registered for Educare College of Engineering, Gurugram — North Zone.",
      "registration",
      "/super/approvals",
    ],
    [
      superAdmin,
      "New registration pending approval",
      "Arjun Reddy (PRINCIPAL) registered for Educare International School, Whitefield — South Zone.",
      "registration",
      "/super/approvals",
    ],
    [
      admin,
      "New registration pending approval",
      "Neha Gupta (PRO) registered for Educare College of Engineering, Gurugram — North Zone.",
      "registration",
      "/admin/approvals",
    ],
    [
      admin,
      "Payment awaiting verification",
      `John Sharma recorded an initial payment of ₹15,000 for ${pendingLead.student_name}.`,
      "payment",
      "/admin/admissions",
    ],
    [
      proMain,
      "Welcome to AMS",
      "Your dashboard is ready. Start by reviewing today's follow-ups.",
      "system",
      "/pro/follow-ups",
    ],
  ];
  await db.collection("notifications").insertMany(
    notes.map(([u, title, message, type, link], i) => ({
      id: uid(),
      user_id: u.id,
      title,
      message,
      type,
      link,
      is_read: false,
      dedupe_key: null,
      created_at: addHours(now, -(i + 1)),
    })),
  );

  await db.collection("audit_logs").insertMany([
    {
      id: uid(),
      actor_id: superAdmin.id,
      actor_name: "system",
      actor_role: "system",
      action: "seed",
      entity_type: "system",
      entity_id: "",
      details: "Demo data seeded",
      ip: "",
      created_at: now,
    },
  ]);

  await db.collection("settings").insertOne({
    id: "global",
    org_name: "Educare Group of Institutions",
    payment_verification_required: true,
    registration_open: true,
  });

  console.log(
    `Seeded: ${zones.length} zones, ${institutions.length} institutions, ${users.length} users, ` +
      `${leads.length} leads, ${followUps.length} follow-ups, ${payments.length} payments.`,
  );
  void proById;
  void pending1;
  void pending2;
}

if (require.main === module) {
  seed()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}

module.exports = { seed };
