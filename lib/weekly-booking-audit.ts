/**
 * BKA-001 — Weekly KTAHV booking audit.
 * Read-only over the existing FMS tables; only the reviewer marks live in `booking_weekly_audit_reviews`.
 */
import type { Pool } from "mysql2/promise"
import { istDateString, subtractIstDays } from "@/lib/ht-automation"

/** Discount (%) at or above which a booking without a recorded approver is flagged. Owner can tune. */
export const HIGH_DISCOUNT_PCT = 20
const REL_TOLERANCE = 0.01

export type DiscrepancyCode = "TARIFF_MATH" | "PI_PAYMENT_MISMATCH" | "FX_SUSPECT" | "DISCOUNT_NO_APPROVAL" | "NO_PI"
export type CancelFlagCode = "NO_REASON" | "REVIEW_REASON" | "ADVANCE_RECEIVED" | "NO_REMARKS"

export interface AuditFlag<C extends string = string> {
  code: C
  label: string
  detail: string
}

export interface AuditBookingRow {
  bookingId: string
  guestName: string
  bookingDate: string
  arrivalDate: string
  departureDate: string
  currency: string
  invoiceAmount: number
  discountPercent: number
  receivedPercent: number
  bookingTakenBy: string
  status: string
}

export interface DiscrepancyRow extends AuditBookingRow {
  flags: AuditFlag<DiscrepancyCode>[]
  review?: ReviewMark
}

export interface CancellationRow extends AuditBookingRow {
  cancelledOn: string
  reason: string
  remarks: string
  autoReleased: boolean
  receivedAmount: number
  flags: AuditFlag<CancelFlagCode>[]
  review?: ReviewMark
}

export interface ReviewMark {
  status: "Verified" | "Query"
  note: string
  reviewedBy: string
  reviewedAt: string
}

export interface ApprovalRequestRow {
  htId: string
  bookingId: string
  requestedBy: string
  delegatedTo: string
  level: string
  status: string
  createdAt: string
}

export interface WeeklyAudit {
  from: string
  to: string
  generatedAt: string
  kpis: {
    placed: number
    placedValueInr: number
    cancelled: number
    cancelledValueInr: number
    autoReleased: number
    discrepancyBookings: number
    cancellationsNeedingReview: number
    approvalRequests: number
  }
  discrepancies: DiscrepancyRow[]
  cancellations: CancellationRow[]
  reasonBreakdown: Array<{ reason: string; count: number; valueInr: number }>
  approvals: ApprovalRequestRow[]
}

const FX: Record<string, number> = { INR: 1, USD: 85.74, EUR: 89.26, EURO: 89.26 }
export const toInr = (amount: number, currency: string) => amount * (FX[(currency || "INR").toUpperCase()] ?? 1)

export function isValidDay(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const d = new Date(`${s}T00:00:00Z`)
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s
}

export function resolveRange(from?: string | null, to?: string | null): { from: string; to: string } {
  const end = to && isValidDay(to) ? to : istDateString()
  let start = from && isValidDay(from) ? from : subtractIstDays(end, 6)
  if (start > end) start = end
  if ((Date.parse(end) - Date.parse(start)) / 86400000 > 92) start = subtractIstDays(end, 92)
  return { from: start, to: end }
}

const day = (v: unknown): string => {
  if (!v) return ""
  if (v instanceof Date) return isNaN(v.getTime()) ? "" : istDateString(v)
  const m = String(v).match(/^(\d{4}-\d{2}-\d{2})/)
  if (m) return m[1]
  const d = new Date(String(v))
  return isNaN(d.getTime()) ? "" : istDateString(d)
}
const num = (v: unknown) => Number(v) || 0
const str = (v: unknown) => String(v ?? "").trim()

export function evaluateDiscrepancies(
  r: { invoice: number; currency: string; before: number; discountAmt: number; discountPct: number; approvedBy: string; piNumber: string; piLink: string; paymentInvoice: number },
): AuditFlag<DiscrepancyCode>[] {
  const flags: AuditFlag<DiscrepancyCode>[] = []
  const foreign = r.currency !== "INR"

  if (r.before > 0 && r.invoice > 0) {
    const expected = r.before - r.discountAmt
    if (Math.abs(expected - r.invoice) > Math.max(1, r.invoice * REL_TOLERANCE)) {
      flags.push({
        code: "TARIFF_MATH",
        label: "Tariff math mismatch",
        detail: `Gross ${r.before} − discount ${r.discountAmt} = ${Math.round(expected)}, but invoice is ${r.invoice}`,
      })
    }
  }
  if (r.paymentInvoice > 0 && r.invoice > 0) {
    if (foreign && r.invoice > r.paymentInvoice * 5) {
      flags.push({
        code: "FX_SUSPECT",
        label: "Foreign-currency amount looks INR-stored",
        detail: `Invoice ${r.currency} ${r.invoice} vs collection record ${r.paymentInvoice}`,
      })
    } else if (Math.abs(r.paymentInvoice - r.invoice) > Math.max(1, r.invoice * REL_TOLERANCE)) {
      flags.push({
        code: "PI_PAYMENT_MISMATCH",
        label: "PI vs collection invoice differ",
        detail: `Booking invoice ${r.invoice} vs collection record ${r.paymentInvoice}`,
      })
    }
  } else if (foreign && r.invoice > 25000) {
    flags.push({
      code: "FX_SUSPECT",
      label: "Foreign-currency amount looks INR-stored",
      detail: `${r.currency} ${r.invoice} has no collection record to compare`,
    })
  }
  if (r.discountPct >= HIGH_DISCOUNT_PCT && !r.approvedBy) {
    flags.push({
      code: "DISCOUNT_NO_APPROVAL",
      label: `Discount ≥ ${HIGH_DISCOUNT_PCT}% without approval`,
      detail: `Discount ${r.discountPct}% and no approver recorded`,
    })
  }
  if (!r.piNumber && !r.piLink) {
    flags.push({ code: "NO_PI", label: "No PI generated", detail: "No PI number or link on the booking" })
  }
  return flags
}

const WEAK_REASON = /^(test|testing|na|n\/a|none|nil|\.|-|duplicate|duplicate booking created by mistake)$/i

export function evaluateCancellation(c: { reason: string; remarks: string; receivedAmount: number; autoReleased: boolean }): AuditFlag<CancelFlagCode>[] {
  const flags: AuditFlag<CancelFlagCode>[] = []
  if (!c.reason && !c.autoReleased) flags.push({ code: "NO_REASON", label: "Reason missing", detail: "No cancellation reason recorded" })
  if (c.reason && WEAK_REASON.test(c.reason)) {
    flags.push({ code: "REVIEW_REASON", label: "Test/duplicate reason", detail: `Reason “${c.reason}” needs confirmation` })
  }
  if (c.receivedAmount > 0) {
    flags.push({ code: "ADVANCE_RECEIVED", label: "Advance received", detail: `Collected ${c.receivedAmount} before cancellation — check refund/credit` })
  }
  if (!c.remarks && !c.autoReleased) flags.push({ code: "NO_REMARKS", label: "Remarks missing", detail: "No remarks entered" })
  return flags
}

export async function ensureAuditTables(pool: Pool) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS booking_weekly_audit_reviews (
      id INT AUTO_INCREMENT PRIMARY KEY,
      booking_id VARCHAR(100) NOT NULL,
      kind ENUM('discrepancy','cancellation') NOT NULL,
      status ENUM('Verified','Query') NOT NULL,
      note VARCHAR(500) NOT NULL DEFAULT '',
      reviewed_by VARCHAR(255) NOT NULL,
      reviewed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uk_booking_kind (booking_id, kind)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `)
}

function baseRow(r: any): AuditBookingRow {
  return {
    bookingId: str(r.reservation_id),
    guestName: str(r.client_name),
    bookingDate: day(r.booking_datetime),
    arrivalDate: day(r.arrival_date),
    departureDate: day(r.departure_date),
    currency: str(r.currency || "INR").toUpperCase() || "INR",
    invoiceAmount: num(r.invoice_amount),
    discountPercent: num(r.discount_percent),
    receivedPercent: num(r.nb_pch_recv_amount_pct),
    bookingTakenBy: str(r.nb_bvs_doer) || str(r.booking_taken_by),
    status: str(r.booking_status),
  }
}

export async function computeWeeklyAudit(pool: Pool, fromIn?: string | null, toIn?: string | null): Promise<WeeklyAudit> {
  const { from, to } = resolveRange(fromIn, toIn)
  await ensureAuditTables(pool)

  // Auto-released reservations whose booking date falls in the range.
  const [autoRows]: any[] = await pool.query(
    `SELECT DISTINCT reservation_id FROM ktahv_pms_auto_release
      WHERE response_from_touchq_api = 'Reservations Cancelled'
        AND (position = 'archive' OR auto_release_status_in_pms = 'Updated')
        AND booking_date_time IS NOT NULL AND DATE(booking_date_time) BETWEEN ? AND ?`,
    [from, to],
  )
  const autoIds: string[] = (Array.isArray(autoRows) ? autoRows : []).map((x: any) => str(x.reservation_id)).filter(Boolean)
  const autoSet = new Set(autoIds)

  const inClause = autoIds.length ? ` OR nb.reservation_id IN (${autoIds.map(() => "?").join(",")})` : ""
  const [rows]: any[] = await pool.query(
    `SELECT nb.*, nbs.nb_bvs_action_status, nbs.nb_bvs_doer_remarks, nbs.nb_bvs_actual,
            nbs.nb_bvs_reason_of_cancellation, nbs.nb_bvs_doer, nbs.nb_bvs_pi_number, nbs.nb_bvs_pi_link,
            inv.invoice_url_new
       FROM ktahv_bookings_fms_v3_part1 nb
       LEFT JOIN ktahv_bookings_fms_v3_nb_booking_verification_stage nbs ON nb.reservation_id = nbs.reservation_id
       LEFT JOIN ktahv_invoicing_format inv
              ON nb.reservation_id COLLATE utf8mb4_unicode_ci = inv.booking_id COLLATE utf8mb4_unicode_ci
      WHERE (DATE(nb.booking_datetime) BETWEEN ? AND ?
         OR (LOWER(IFNULL(nbs.nb_bvs_action_status,'')) LIKE '%cancel%' AND DATE(nbs.nb_bvs_actual) BETWEEN ? AND ?)${inClause})
      ORDER BY nb.booking_datetime DESC`,
    [from, to, from, to, ...autoIds],
  )
  const all: any[] = Array.isArray(rows) ? rows : []

  // Collection-record invoice amounts for the PI comparison.
  const ids = all.map((r) => str(r.reservation_id)).filter(Boolean)
  const payInvoice = new Map<string, number>()
  if (ids.length) {
    const [pay]: any[] = await pool.query(
      `SELECT booking_id, invoice_amount FROM payment_collection
        WHERE UPPER(company) = 'KTAHV' AND invoice_amount IS NOT NULL AND booking_id IN (${ids.map(() => "?").join(",")})
        ORDER BY timestamp ASC`,
      ids,
    )
    for (const p of Array.isArray(pay) ? pay : []) {
      const v = num(p.invoice_amount)
      if (v > 0) payInvoice.set(str(p.booking_id), v) // last one wins
    }
  }

  const [revRows]: any[] = await pool.query(`SELECT booking_id, kind, status, note, reviewed_by, reviewed_at FROM booking_weekly_audit_reviews`)
  const reviews = new Map<string, ReviewMark>()
  for (const v of Array.isArray(revRows) ? revRows : []) {
    reviews.set(`${v.booking_id}|${v.kind}`, {
      status: v.status,
      note: str(v.note),
      reviewedBy: str(v.reviewed_by),
      reviewedAt: v.reviewed_at instanceof Date ? v.reviewed_at.toISOString() : str(v.reviewed_at),
    })
  }

  const discrepancies: DiscrepancyRow[] = []
  const cancellations: CancellationRow[] = []
  let placed = 0
  let placedValueInr = 0

  for (const r of all) {
    const row = baseRow(r)
    const id = row.bookingId
    if (!id) continue
    const cancelled =
      /cancel/i.test(str(r.nb_bvs_action_status)) || /cancel/i.test(row.status) || autoSet.has(id)
    const placedInRange = row.bookingDate >= from && row.bookingDate <= to
    if (placedInRange) {
      placed++
      placedValueInr += toInr(row.invoiceAmount, row.currency)
    }

    if (cancelled) {
      const cancelledOn = day(r.nb_bvs_actual) || row.bookingDate
      if ((cancelledOn >= from && cancelledOn <= to) || (autoSet.has(id) && placedInRange)) {
        const autoReleased = autoSet.has(id)
        const reason = str(r.nb_bvs_reason_of_cancellation) || (autoReleased ? "Auto Release (PMS)" : "")
        const remarks = str(r.nb_bvs_doer_remarks)
        const receivedAmount = num(r.nb_pch_total_recv_amount)
        cancellations.push({
          ...row,
          cancelledOn,
          reason,
          remarks,
          autoReleased,
          receivedAmount,
          flags: evaluateCancellation({ reason, remarks, receivedAmount, autoReleased }),
          review: reviews.get(`${id}|cancellation`),
        })
      }
      continue
    }

    if (!placedInRange) continue
    const flags = evaluateDiscrepancies({
      invoice: row.invoiceAmount,
      currency: row.currency,
      before: num(r.total_amt_before_disc),
      discountAmt: num(r.discount_amount),
      discountPct: row.discountPercent,
      approvedBy: str(r.nb_aphs_approved_by),
      piNumber: str(r.nb_bvs_pi_number),
      piLink: str(r.invoice_url_new || r.nb_bvs_pi_link),
      paymentInvoice: payInvoice.get(id) || 0,
    })
    if (flags.length) discrepancies.push({ ...row, flags, review: reviews.get(`${id}|discrepancy`) })
  }

  const reasonMap = new Map<string, { count: number; valueInr: number }>()
  for (const c of cancellations) {
    const key = c.reason || "(No reason recorded)"
    const cur = reasonMap.get(key) || { count: 0, valueInr: 0 }
    cur.count++
    cur.valueInr += toInr(c.invoiceAmount, c.currency)
    reasonMap.set(key, cur)
  }
  const reasonBreakdown = [...reasonMap.entries()]
    .map(([reason, v]) => ({ reason, count: v.count, valueInr: Math.round(v.valueInr) }))
    .sort((a, b) => b.count - a.count || b.valueInr - a.valueInr)

  let approvals: ApprovalRequestRow[] = []
  try {
    const [ar]: any[] = await pool.query(
      `SELECT ht_id, booking_id, requested_by, delegated_to, issue_level, status, created_at
         FROM ht_booking_approval_requests WHERE DATE(created_at) BETWEEN ? AND ? ORDER BY id DESC LIMIT 200`,
      [from, to],
    )
    approvals = (Array.isArray(ar) ? ar : []).map((a: any) => ({
      htId: str(a.ht_id),
      bookingId: str(a.booking_id),
      requestedBy: str(a.requested_by),
      delegatedTo: str(a.delegated_to),
      level: str(a.issue_level),
      status: str(a.status),
      createdAt: a.created_at instanceof Date ? a.created_at.toISOString() : str(a.created_at),
    }))
  } catch {
    approvals = [] // table is created on first Request Approval
  }

  const cancelledValueInr = cancellations.reduce((s, c) => s + toInr(c.invoiceAmount, c.currency), 0)
  return {
    from,
    to,
    generatedAt: new Date().toISOString(),
    kpis: {
      placed,
      placedValueInr: Math.round(placedValueInr),
      cancelled: cancellations.length,
      cancelledValueInr: Math.round(cancelledValueInr),
      autoReleased: cancellations.filter((c) => c.autoReleased).length,
      discrepancyBookings: discrepancies.length,
      cancellationsNeedingReview: cancellations.filter((c) => c.flags.length > 0 && !c.review).length,
      approvalRequests: approvals.length,
    },
    discrepancies,
    cancellations,
    reasonBreakdown,
    approvals,
  }
}
