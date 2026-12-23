/**
 * BKA-001 — "Request Approval" from FMS Bookings (Work Not Done / Active PMS Bookings).
 *
 * Creates one Help Ticket (HT) row in the Team HT Google Sheet
 * (`TeamHelpTicketCreate`, columns A:L, plus the unique HT id in column M — the
 * same column Lead Lost HT already uses for its HT id).
 *
 * Every column except E (Challenge/Issue) is derived on the SERVER from the
 * booking record and the signed session; the browser can never override them.
 */
import type { Pool } from "mysql2/promise"
import {
  TEAM_HT_SHEET_NAME,
  TEAM_HT_SPREADSHEET_ID,
  appendTeamHelpTicketRow,
  getGoogleSheetsClient,
  istDateString,
  istTimestampSql,
} from "@/lib/ht-automation"

/** Fixed approver for every approval HT (owner decision 2026-12-23). Email as already used in CRM stage config. */
export const APPROVAL_DELEGATE = { name: "Anoop Vijayaraj", email: "gm.hv@kairali.com" } as const
export const APPROVAL_DEPARTMENT = "Sales"
export const MAX_ISSUE_LEN = 1000
export const DUPLICATE_WINDOW_HOURS = 24

export const HT_COLUMNS: ReadonlyArray<{ col: string; header: string; editable: boolean }> = [
  { col: "A", header: "Timestamp", editable: false },
  { col: "B", header: "Pls Choose Your Name", editable: false },
  { col: "C", header: "Email Id", editable: false },
  { col: "D", header: "Department", editable: false },
  { col: "E", header: "Challenge/Issue", editable: true },
  { col: "F", header: "Challenge/Issue Level", editable: false },
  { col: "G", header: "Challenge/Issue Delegated to", editable: false },
  { col: "H", header: "Email ID of Delegated Person", editable: false },
  { col: "I", header: "Solution 1", editable: false },
  { col: "J", header: "Solution 2", editable: false },
  { col: "K", header: "Solution 3", editable: false },
  { col: "L", header: "Attachment", editable: false },
]

export interface ApprovalBooking {
  bookingId: string
  guestName: string
  arrivalDate: string // YYYY-MM-DD or ""
  departureDate: string
  nights: number
  programme: string
  currency: string
  invoiceAmount: number
  discountPercent: number
  receivedPercent: number
  bookingTakenBy: string
  piNumber: string
  piLink: string
}

export interface ApprovalActor {
  name: string
  email: string
}

export interface ApprovalRowPreview {
  cells: Record<string, string> // A..L
  htIdPreview: string
}

export async function ensureApprovalRequestTable(pool: Pool): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS ht_booking_approval_requests (
      id INT AUTO_INCREMENT PRIMARY KEY,
      ht_id VARCHAR(40) NULL,
      booking_id VARCHAR(100) NOT NULL,
      requested_by VARCHAR(255) NOT NULL,
      requested_by_email VARCHAR(255) NOT NULL DEFAULT '',
      delegated_to VARCHAR(255) NOT NULL,
      delegated_email VARCHAR(255) NOT NULL,
      issue_level VARCHAR(10) NOT NULL,
      issue_text TEXT NOT NULL,
      status ENUM('creating','created','failed') NOT NULL DEFAULT 'creating',
      error_message VARCHAR(500) NULL,
      sheet_spreadsheet_id VARCHAR(255) NOT NULL DEFAULT '',
      sheet_name VARCHAR(255) NOT NULL DEFAULT '',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uk_ht_id (ht_id),
      INDEX idx_booking (booking_id, created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `)
}

function ymd(v: unknown): string {
  if (!v) return ""
  if (v instanceof Date) {
    return isNaN(v.getTime()) ? "" : istDateString(v)
  }
  const m = String(v).trim().match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (m) return `${m[1]}-${m[2]}-${m[3]}`
  const d = new Date(String(v))
  return isNaN(d.getTime()) ? "" : istDateString(d)
}

function diffDays(a: string, b: string): number {
  if (!a || !b) return 0
  return Math.max(0, Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000))
}

function ddmmyyyy(d: string): string {
  const m = d.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  return m ? `${m[3]}-${m[2]}-${m[1]}` : d || "-"
}

export async function loadApprovalBooking(pool: Pool, bookingId: string): Promise<ApprovalBooking | null> {
  const [rows]: any[] = await pool.execute(
    `SELECT nb.reservation_id, nb.client_name, nb.arrival_date, nb.departure_date, nb.prog_pkg_name,
            nb.invoice_amount, nb.currency, nb.discount_percent, nb.nb_pch_recv_amount_pct,
            nbs.nb_bvs_doer, nbs.nb_bvs_pi_number, nbs.nb_bvs_pi_link, inv.invoice_url_new
       FROM ktahv_bookings_fms_v3_part1 nb
       LEFT JOIN ktahv_bookings_fms_v3_nb_booking_verification_stage nbs
              ON nb.reservation_id = nbs.reservation_id
       LEFT JOIN ktahv_invoicing_format inv
              ON nb.reservation_id COLLATE utf8mb4_unicode_ci = inv.booking_id COLLATE utf8mb4_unicode_ci
      WHERE nb.reservation_id = ?
      LIMIT 1`,
    [bookingId],
  )
  const r = Array.isArray(rows) ? rows[0] : null
  if (!r) return null
  const arrival = ymd(r.arrival_date)
  const departure = ymd(r.departure_date)
  return {
    bookingId: String(r.reservation_id).trim(),
    guestName: String(r.client_name || "").trim(),
    arrivalDate: arrival,
    departureDate: departure,
    nights: diffDays(arrival, departure),
    programme: String(r.prog_pkg_name || "").trim(),
    currency: String(r.currency || "INR").trim().toUpperCase() || "INR",
    invoiceAmount: Number(r.invoice_amount) || 0,
    discountPercent: Number(r.discount_percent) || 0,
    receivedPercent: Number(r.nb_pch_recv_amount_pct) || 0,
    bookingTakenBy: String(r.nb_bvs_doer || "").trim(),
    piNumber: String(r.nb_bvs_pi_number || "").trim(),
    piLink: String(r.invoice_url_new || r.nb_bvs_pi_link || "").trim(),
  }
}

/** Single-line, no control chars, bounded. Neutralises sheet formulas (values are written USER_ENTERED). */
export function cleanSheetText(value: unknown, max = MAX_ISSUE_LEN): string {
  let s = String(value ?? "")
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim()
  if (s.length > max) s = s.slice(0, max).trim()
  if (/^[=+\-@]/.test(s)) s = `'${s}`
  return s
}

export function defaultIssueText(b: ApprovalBooking): string {
  const money = `${b.currency} ${b.invoiceAmount.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`
  return cleanSheetText(
    [
      `Approval Request - Booking ${b.bookingId}`,
      `Guest ${b.guestName || "-"}`,
      `Stay ${ddmmyyyy(b.arrivalDate)} to ${ddmmyyyy(b.departureDate)} (${b.nights} nights)`,
      `Package ${b.programme || "-"}`,
      `PI ${money}${b.piNumber ? ` (${b.piNumber})` : ""}`,
      `Discount ${b.discountPercent}%`,
      `Received ${Math.round(b.receivedPercent)}%`,
      `Booking taken by ${b.bookingTakenBy || "-"}`,
    ].join(" | "),
  )
}

/** HIGH when check-in is within 3 days (or already started), otherwise MEDIUM. */
export function issueLevelFor(b: ApprovalBooking, now: Date = new Date()): "HIGH" | "MEDIUM" {
  if (!b.arrivalDate) return "MEDIUM"
  const days = diffDays(istDateString(now), b.arrivalDate)
  const past = b.arrivalDate < istDateString(now)
  return past || days <= 3 ? "HIGH" : "MEDIUM"
}

export function buildApprovalCells(params: {
  booking: ApprovalBooking
  actor: ApprovalActor
  issueText?: string
  now?: Date
}): Record<string, string> {
  const { booking: b, actor } = params
  const now = params.now || new Date()
  const edited = cleanSheetText(params.issueText ?? "")
  let issue = edited || defaultIssueText(b)
  // The edited reason must stay tied to its booking.
  if (!issue.includes(b.bookingId)) issue = cleanSheetText(`Booking ${b.bookingId} | ${issue}`)
  return {
    A: istTimestampSql(now),
    B: cleanSheetText(actor.name, 150),
    C: cleanSheetText(actor.email, 150),
    D: APPROVAL_DEPARTMENT,
    E: issue,
    F: issueLevelFor(b, now),
    G: APPROVAL_DELEGATE.name,
    H: APPROVAL_DELEGATE.email,
    I: cleanSheetText(`Review booking ${b.bookingId} in CRM and approve`, 300),
    J: "Approve with revised discount or approval till date",
    K: cleanSheetText(`Reject and inform ${b.bookingTakenBy || actor.name}`, 300),
    L: cleanSheetText(b.piLink, 500),
  }
}

export function formatHtId(id: number, now: Date = new Date()): string {
  return `HT-BKA-${istDateString(now).replace(/-/g, "")}-${String(id).padStart(5, "0")}`
}

export async function findRecentRequest(pool: Pool, bookingId: string) {
  const [rows]: any[] = await pool.query(
    `SELECT ht_id, requested_by, created_at FROM ht_booking_approval_requests
      WHERE booking_id = ?
        AND ((status = 'created' AND created_at >= (NOW() - INTERVAL ? HOUR))
          OR (status = 'creating' AND created_at >= (NOW() - INTERVAL 10 MINUTE)))
      ORDER BY id DESC LIMIT 1`,
    [bookingId, DUPLICATE_WINDOW_HOURS],
  )
  return Array.isArray(rows) && rows[0] ? rows[0] : null
}

/** Inserts the log row, appends to the sheet, and finalises status. Throws on sheet failure after marking the log row failed. */
export async function createApprovalHt(params: {
  pool: Pool
  booking: ApprovalBooking
  actor: ApprovalActor
  issueText?: string
  sheets?: any
  now?: Date
}): Promise<{ htId: string; cells: Record<string, string> }> {
  const { pool, booking, actor } = params
  const now = params.now || new Date()
  const cells = buildApprovalCells({ booking, actor, issueText: params.issueText, now })

  const lockName = `ht_bka_${booking.bookingId}`.slice(0, 60)
  const [lockRows]: any[] = await pool.query("SELECT GET_LOCK(?, 5) AS acquired", [lockName])
  if (!lockRows?.[0]?.acquired) throw Object.assign(new Error("Another request for this booking is in progress"), { status: 409 })
  try {
    const dup = await findRecentRequest(pool, booking.bookingId)
    if (dup) {
      throw Object.assign(
        new Error(`Approval already requested for this booking (${dup.ht_id || "in progress"}) in the last ${DUPLICATE_WINDOW_HOURS} hours`),
        { status: 409, htId: dup.ht_id },
      )
    }

    const [ins]: any = await pool.query(
      `INSERT INTO ht_booking_approval_requests
        (booking_id, requested_by, requested_by_email, delegated_to, delegated_email, issue_level, issue_text, status,
         sheet_spreadsheet_id, sheet_name)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'creating', ?, ?)`,
      [
        booking.bookingId, cells.B, cells.C, cells.G, cells.H, cells.F, cells.E,
        TEAM_HT_SPREADSHEET_ID, TEAM_HT_SHEET_NAME,
      ],
    )
    const rowId = Number(ins.insertId)
    const htId = formatHtId(rowId, now)
    await pool.query("UPDATE ht_booking_approval_requests SET ht_id = ? WHERE id = ?", [htId, rowId])

    try {
      const sheets = params.sheets || getGoogleSheetsClient()
      await appendTeamHelpTicketRow(sheets, TEAM_HT_SPREADSHEET_ID, TEAM_HT_SHEET_NAME, {
        timestamp: cells.A,
        creatorName: cells.B,
        creatorEmail: cells.C,
        department: cells.D,
        issueText: cells.E,
        issueLevel: cells.F,
        delegatedTo: cells.G,
        delegatedEmail: cells.H,
        solution1: cells.I,
        solution2: cells.J,
        solution3: cells.K,
        attachment: cells.L,
        htCreationId: htId,
      })
      await pool.query("UPDATE ht_booking_approval_requests SET status = 'created' WHERE id = ?", [rowId])
    } catch (err: any) {
      await pool
        .query("UPDATE ht_booking_approval_requests SET status = 'failed', error_message = ? WHERE id = ?", [
          String(err?.message || "Sheet append failed").slice(0, 480),
          rowId,
        ])
        .catch(() => {})
      throw Object.assign(new Error("HT could not be written to the Google Sheet. Please retry or contact IT."), { status: 502 })
    }
    return { htId, cells }
  } finally {
    await pool.query("SELECT RELEASE_LOCK(?)", [lockName]).catch(() => {})
  }
}
