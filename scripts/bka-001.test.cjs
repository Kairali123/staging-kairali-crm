"use strict"

const assert = require("node:assert/strict")
const { describe, it } = require("node:test")
const path = require("node:path")
const fs = require("node:fs")
const ts = require("typescript")

const root = path.resolve(__dirname, "..")

function loadTs(relPath, mocks = {}) {
  const fullPath = path.join(root, relPath)
  const source = fs.readFileSync(fullPath, "utf8")
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
    fileName: fullPath,
  }).outputText

  const mod = { exports: {} }
  const customRequire = (spec) => {
    if (Object.prototype.hasOwnProperty.call(mocks, spec)) return mocks[spec]
    if (spec.startsWith("@/")) {
      const target = spec.slice(2)
      if (Object.prototype.hasOwnProperty.call(mocks, target)) return mocks[target]
      const tsFile = target.endsWith(".ts") ? target : `${target}.ts`
      if (fs.existsSync(path.join(root, tsFile))) return loadTs(tsFile, mocks)
    }
    if (spec.startsWith(".")) {
      const base = path.resolve(path.dirname(fullPath), spec)
      for (const cand of [base, `${base}.ts`, `${base}.js`]) {
        if (fs.existsSync(cand) && fs.statSync(cand).isFile()) {
          if (cand.endsWith(".ts")) return loadTs(path.relative(root, cand), mocks)
          return require(cand)
        }
      }
    }
    return require(spec)
  }
  const fn = new Function("require", "module", "exports", "__filename", "__dirname", transpiled)
  fn(customRequire, mod, mod.exports, fullPath, path.dirname(fullPath))
  return mod.exports
}

const htMock = {
  TEAM_HT_SPREADSHEET_ID: "1Kx1lrsi53ddPedkeHWF2LRgzKPqH5GFwWuVXn_oaWGs",
  TEAM_HT_SHEET_NAME: "TeamHelpTicketCreate",
  istDateString(at = new Date()) {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(at)
  },
  istTimestampSql(at = new Date()) {
    return "2026-12-23 10:00:00"
  },
  subtractIstDays(base, days) {
    const d = new Date(`${base}T00:00:00Z`)
    d.setUTCDate(d.getUTCDate() - days)
    return d.toISOString().slice(0, 10)
  },
  getGoogleSheetsClient() {
    throw new Error("should use injected sheets mock")
  },
  async appendTeamHelpTicketRow(sheets, spreadsheetId, sheetName, row) {
    await sheets.spreadsheets.values.append({
      spreadsheetId,
      range: `'${sheetName}'!A:M`,
      requestBody: {
        values: [[
          row.timestamp, row.creatorName, row.creatorEmail, row.department,
          row.issueText, row.issueLevel, row.delegatedTo, row.delegatedEmail,
          row.solution1, row.solution2, row.solution3, row.attachment, row.htCreationId,
        ]],
      },
    })
  },
}

const approvalHt = loadTs("lib/booking-approval-ht.ts", { "@/lib/ht-automation": htMock })
const weeklyAudit = loadTs("lib/weekly-booking-audit.ts", { "@/lib/ht-automation": htMock })
const emailTpl = loadTs("lib/email-triggers/templates/weekly-booking-audit.ts", {})
const seedMod = loadTs("lib/email-triggers/weekly-booking-audit-default.ts", {})
const { triggerSchema } = loadTs("lib/email-triggers/schema.ts", {})

describe("BKA-001 Request Approval HT", () => {
  const sampleBooking = {
    bookingId: "KTAHV-PMS-9910",
    guestName: "Ramesh Nair",
    arrivalDate: "2026-12-25",
    departureDate: "2026-12-30",
    nights: 5,
    programme: "Panchakarma",
    currency: "INR",
    invoiceAmount: 120000,
    discountPercent: 25,
    receivedPercent: 40,
    bookingTakenBy: "Sadik Rehman",
    piNumber: "PI-9910",
    piLink: "https://drive.google.com/file/d/abc/view",
  }

  it("locks all columns except E, fixes delegate to Anoop Vijayaraj, and neutralises formulas", () => {
    assert.deepEqual(
      approvalHt.HT_COLUMNS.filter((c) => c.editable).map((c) => c.col),
      ["E"],
    )
    const cells = approvalHt.buildApprovalCells({
      booking: sampleBooking,
      actor: { name: "Sadik Rehman", email: "sadik@kairali.com" },
      issueText: "=HYPERLINK(\"bad\") Need 25% discount approval",
      now: new Date("2026-12-23T04:30:00Z"),
    })
    assert.equal(cells.A, "2026-12-23 10:00:00")
    assert.equal(cells.B, "Sadik Rehman")
    assert.equal(cells.C, "sadik@kairali.com")
    assert.equal(cells.D, "Sales")
    assert.ok(cells.E.includes("KTAHV-PMS-9910"))
    assert.ok(!cells.E.startsWith("="))
    assert.equal(cells.F, "HIGH") // 2 days before arrival
    assert.equal(cells.G, "Anoop Vijayaraj")
    assert.equal(cells.H, "gm.hv@kairali.com")
    assert.ok(cells.I.includes("KTAHV-PMS-9910"))
    assert.equal(cells.L, sampleBooking.piLink)
  })

  it("returns MEDIUM level when check-in is more than 3 days away", () => {
    const level = approvalHt.issueLevelFor(
      { ...sampleBooking, arrivalDate: "2027-01-10" },
      new Date("2026-12-23T04:30:00Z"),
    )
    assert.equal(level, "MEDIUM")
  })

  it("appends A:M with unique HT ID and blocks duplicate within 24h", async () => {
    const appended = []
    let inserted = null
    const pool = {
      async query(sql, params) {
        if (sql.includes("GET_LOCK")) return [[{ acquired: 1 }]]
        if (sql.includes("RELEASE_LOCK")) return [[{ released: 1 }]]
        if (sql.includes("FROM ht_booking_approval_requests")) return [inserted ? [inserted] : []]
        if (sql.startsWith("INSERT INTO ht_booking_approval_requests")) {
          inserted = { id: 42, ht_id: null, requested_by: params[1], created_at: new Date().toISOString() }
          return [{ insertId: 42 }]
        }
        if (sql.includes("SET ht_id = ?")) {
          inserted.ht_id = params[0]
          return [{}]
        }
        return [{}]
      },
    }
    const sheets = {
      spreadsheets: {
        values: {
          async append(req) {
            appended.push(req)
          },
        },
      },
    }

    const res = await approvalHt.createApprovalHt({
      pool,
      booking: sampleBooking,
      actor: { name: "Sadik Rehman", email: "sadik@kairali.com" },
      issueText: "Special discount approval for KTAHV-PMS-9910",
      sheets,
      now: new Date("2026-12-23T04:30:00Z"),
    })
    assert.equal(res.htId, "HT-BKA-20261223-00042")
    assert.equal(appended.length, 1)
    assert.equal(appended[0].spreadsheetId, "1Kx1lrsi53ddPedkeHWF2LRgzKPqH5GFwWuVXn_oaWGs")
    assert.equal(appended[0].range, "'TeamHelpTicketCreate'!A:M")
    assert.equal(appended[0].requestBody.values[0][12], "HT-BKA-20261223-00042")

    await assert.rejects(
      () =>
        approvalHt.createApprovalHt({
          pool,
          booking: sampleBooking,
          actor: { name: "Sadik Rehman", email: "sadik@kairali.com" },
          issueText: "Duplicate attempt",
          sheets,
          now: new Date("2026-12-23T04:30:00Z"),
        }),
      (err) => err.status === 409 && err.htId === "HT-BKA-20261223-00042",
    )
  })
})

describe("BKA-001 Weekly Booking Audit & Email Template", () => {
  it("flags tariff math, FX suspect, unapproved high discount, and missing PI", () => {
    const flags = weeklyAudit.evaluateDiscrepancies({
      invoice: 320000,
      currency: "USD",
      before: 400000,
      discountAmt: 20000,
      discountPct: 25,
      approvedBy: "",
      piNumber: "",
      piLink: "",
      paymentInvoice: 3800,
    })
    const codes = flags.map((f) => f.code)
    assert.deepEqual(codes, ["TARIFF_MATH", "FX_SUSPECT", "DISCOUNT_NO_APPROVAL", "NO_PI"])
  })

  it("flags test/duplicate cancellation reasons and advance-received cancellations", () => {
    const flags = weeklyAudit.evaluateCancellation({
      reason: "Test",
      remarks: "",
      receivedAmount: 15000,
      autoReleased: false,
    })
    assert.deepEqual(flags.map((f) => f.code), ["REVIEW_REASON", "ADVANCE_RECEIVED", "NO_REMARKS"])
  })

  it("renders weekly audit email HTML and seeds a Paused schema-valid Monday trigger", () => {
    const html = emailTpl.buildWeeklyBookingAuditEmail(
      {
        from: "2026-12-16",
        to: "2026-12-22",
        generatedAt: "2026-12-23T04:30:00.000Z",
        kpis: {
          placed: 12,
          placedValueInr: 1450000,
          cancelled: 2,
          cancelledValueInr: 220000,
          autoReleased: 1,
          discrepancyBookings: 1,
          cancellationsNeedingReview: 1,
          approvalRequests: 1,
        },
        discrepancies: [],
        cancellations: [],
        reasonBreakdown: [{ reason: "Budget Is High", count: 1, valueInr: 120000 }],
        approvals: [{ htId: "HT-BKA-20261223-00001", bookingId: "KTAHV-PMS-1", requestedBy: "Sadik", delegatedTo: "Anoop Vijayaraj", level: "HIGH", status: "created", createdAt: "2026-12-23T04:30:00Z" }],
      },
      "https://staging-kairali-crm.vercel.app",
    )
    assert.ok(html.includes("2026-12-16 → 2026-12-22"))
    assert.ok(html.includes("https://staging-kairali-crm.vercel.app/fms/bookings/team/weekly-audit"))
    assert.ok(html.includes("HT-BKA-20261223-00001"))

    const state = { triggers: [], runs: [] }
    const seeded = seedMod.seedWeeklyBookingAuditTrigger(state, new Date("2026-12-23T04:30:00Z"))
    assert.equal(seeded, true)
    assert.equal(state.triggers.length, 1)
    const trig = state.triggers[0]
    assert.equal(trig.status, "Paused")
    assert.equal(trig.frequency, "Weekly")
    assert.equal(trig.weekday, "Monday")
    assert.equal(trig.time, "09:30")
    assert.equal(trig.to, "")
    const parsed = triggerSchema.safeParse(trig)
    assert.equal(parsed.success, true, parsed.success ? "" : JSON.stringify(parsed.error.issues))
  })
})
