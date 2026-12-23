/**
 * BKA-001 — Weekly KTAHV booking audit.
 * Read-only over the existing FMS tables; only the reviewer marks live in `booking_weekly_audit_reviews`.
 */
import type { Pool } from "mysql2/promise"
import { istDateString, subtractIstDays } from "@/lib/ht-automation"
import { normalizeUserName } from "@/lib/utils"

/** Discount (%) at or above which a booking without a recorded approver is flagged. Owner can tune. */
export const HIGH_DISCOUNT_PCT = 20
const REL_TOLERANCE = 0.01

export type DiscrepancyCode =
  | "TARIFF_MATH"
  | "PI_PAYMENT_MISMATCH"
  | "FX_SUSPECT"
  | "DISCOUNT_NO_APPROVAL"
  | "NO_PI"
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
  beforeDiscountAmount: number
  discountAmount: number
  discountPercent: number
  receivedAmount: number
  receivedPercent: number
  bookingTakenBy: string
  salesPhone: string
  approvedBy: string
  status: string
}

export interface DiscrepancyRow extends AuditBookingRow {
  flags: AuditFlag<DiscrepancyCode>[]
  review?: ReviewMark
}

export type CancellationType = "auto_released" | "pms_cancelled"

export interface CancellationRow extends AuditBookingRow {
  cancelledOn: string
  reason: string
  remarks: string
  autoReleased: boolean
  cancellationType: CancellationType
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

export interface EmployeeBookingSnapshot {
  bookingId: string
  guestName: string
  bookingDate: string
  arrivalDate: string
  departureDate: string
  currency: string
  invoiceAmount: number
  invoiceInr: number
  discountPercent: number
  discountAmount: number
  receivedPercent: number
  approvedBy: string
  cancelled: boolean
  cancellationType?: CancellationType
  cancelledOn?: string
  cancelReason?: string
  hasDiscrepancy: boolean
  flagLabels: string[]
  review?: ReviewMark
}

export interface EmployeeAuditSummary {
  employeeName: string
  salesPhone: string
  placedCount: number
  placedValueInr: number
  placedSharePct: number
  cancelledCount: number
  pmsCancelledCount: number
  autoReleasedCount: number
  cancelledValueInr: number
  cancelRatePct: number
  discountedCount: number
  avgDiscountPct: number
  maxDiscountPct: number
  totalDiscountInr: number
  highDiscountCount: number
  unapprovedHighDiscountCount: number
  discrepancyCount: number
  discrepancyRatePct: number
  verifiedCount: number
  queryCount: number
  bookings: EmployeeBookingSnapshot[]
}

export interface DailyAuditTrendPoint {
  date: string
  label: string
  placed: number
  actualPlaced: number
  pmsCancelled: number
  autoReleased: number
  cancelled: number
  invoiceFlags: number
  discountedCount: number
  avgDiscountPct: number
  highDiscountCount: number
}

export interface WeeklyAudit {
  from: string
  to: string
  generatedAt: string
  kpis: {
    placed: number
    placedValueInr: number
    actualPlaced: number
    actualPlacedValueInr: number
    actualPlacedPct: number
    cancelled: number
    cancelledValueInr: number
    cancelledRatePct: number
    pmsCancelled: number
    pmsCancelledValueInr: number
    pmsCancelledPct: number
    autoReleased: number
    autoReleasedValueInr: number
    autoReleasedPct: number
    discrepancyBookings: number
    discrepancyRatePct: number
    discrepancyVerifiedCount: number
    discrepancyQueryCount: number
    cancellationsNeedingReview: number
    cancellationsVerifiedCount: number
    discountedBookings: number
    avgDiscountPct: number
    highDiscountCount: number
    approvalRequests: number
    approvalRatePct: number
  }
  discrepancies: DiscrepancyRow[]
  cancellations: CancellationRow[]
  reasonBreakdown: Array<{ reason: string; count: number; valueInr: number }>
  employeeSummary: EmployeeAuditSummary[]
  dailyTrend: DailyAuditTrendPoint[]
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
const pct = (part: number, whole: number) => (whole > 0 ? Number(((part / whole) * 100).toFixed(1)) : 0)

function normalizePhoneForWa(raw: unknown): string {
  const digits = String(raw ?? "").replace(/\D/g, "")
  if (!digits) return ""
  if (digits.length === 10) return `91${digits}`
  if (digits.length >= 11 && digits.length <= 15) return digits
  return ""
}

export function evaluateDiscrepancies(
  r: { invoice: number; currency: string; before: number; discountAmt: number; discountPct: number; approvedBy: string; piNumber: string; piLink: string; paymentInvoice: number },
): AuditFlag<DiscrepancyCode>[] {
  const flags: AuditFlag<DiscrepancyCode>[] = []
  const foreign = r.currency !== "INR"

  if (r.before > 0 && r.invoice > 0) {
    const tol = Math.max(1, r.invoice * REL_TOLERANCE)
    const effectiveDiscountAmt =
      r.discountAmt > 0
        ? r.discountAmt
        : r.discountPct > 0
          ? Number(((r.before * r.discountPct) / 100).toFixed(2))
          : 0
    const expected = r.before - effectiveDiscountAmt
    if (Math.abs(expected - r.invoice) > tol) {
      flags.push({
        code: "TARIFF_MATH",
        label: "Tariff math mismatch",
        detail:
          r.discountAmt === 0 && r.discountPct > 0
            ? `Gross ${r.before} − ${r.discountPct}% (${Math.round(effectiveDiscountAmt)}) = ${Math.round(expected)}, but invoice is ${r.invoice}`
            : `Gross ${r.before} − discount ${Math.round(effectiveDiscountAmt)} = ${Math.round(expected)}, but invoice is ${r.invoice}`,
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

function baseRow(r: any, phoneMap: Map<string, string>): AuditBookingRow {
  const rawSales = str(r.booking_taken_by) || str(r.nb_bvs_doer) || str(r.booker_name)
  const bookingTakenBy = normalizeUserName(rawSales) || "Unassigned"
  const beforeDiscountAmount = num(r.total_amt_before_disc)
  const rawDiscountAmount = num(r.discount_amount)
  const discountPercent = num(r.discount_percent)
  const discountAmount =
    rawDiscountAmount > 0
      ? rawDiscountAmount
      : beforeDiscountAmount > 0 && discountPercent > 0
        ? Number(((beforeDiscountAmount * discountPercent) / 100).toFixed(2))
        : 0
  return {
    bookingId: str(r.reservation_id),
    guestName: str(r.client_name),
    bookingDate: day(r.booking_datetime),
    arrivalDate: day(r.arrival_date),
    departureDate: day(r.departure_date),
    currency: str(r.currency || "INR").toUpperCase() || "INR",
    invoiceAmount: num(r.invoice_amount),
    beforeDiscountAmount,
    discountAmount,
    discountPercent,
    receivedAmount: num(r.nb_pch_total_recv_amount),
    receivedPercent: num(r.nb_pch_recv_amount_pct),
    bookingTakenBy,
    salesPhone: phoneMap.get(bookingTakenBy.toLowerCase()) || "",
    approvedBy: str(r.nb_aphs_approved_by),
    status: str(r.booking_status),
  }
}

export async function computeWeeklyAudit(pool: Pool, fromIn?: string | null, toIn?: string | null): Promise<WeeklyAudit> {
  const { from, to } = resolveRange(fromIn, toIn)
  await ensureAuditTables(pool)

  // Auto-released reservations: match by auto_cancelled_date, created_at, OR booking_date_time
  // (since a booking placed last week may be auto-released inside the selected audit window).
  const [autoRows]: any[] = await pool.query(
    `SELECT reservation_id, auto_cancelled_date, created_at, booking_date_time, auto_cancelled_reason
       FROM ktahv_pms_auto_release
      WHERE response_from_touchq_api = 'Reservations Cancelled'
        AND (position = 'archive' OR auto_release_status_in_pms = 'Updated')
        AND (
          (auto_cancelled_date IS NOT NULL AND DATE(auto_cancelled_date) BETWEEN ? AND ?)
          OR (created_at IS NOT NULL AND DATE(created_at) BETWEEN ? AND ?)
          OR (booking_date_time IS NOT NULL AND DATE(booking_date_time) BETWEEN ? AND ?)
        )`,
    [from, to, from, to, from, to],
  )
  const autoReleaseDateMap = new Map<string, string>()
  const autoReleaseReasonMap = new Map<string, string>()
  for (const x of Array.isArray(autoRows) ? autoRows : []) {
    const id = str(x.reservation_id)
    if (!id) continue
    const acd = day(x.auto_cancelled_date)
    const crd = day(x.created_at)
    const bdt = day(x.booking_date_time)
    const bestDate =
      (acd >= from && acd <= to ? acd : "") ||
      (crd >= from && crd <= to ? crd : "") ||
      acd ||
      crd ||
      bdt
    if (!autoReleaseDateMap.has(id)) {
      autoReleaseDateMap.set(id, bestDate)
    }
    const rsn = str(x.auto_cancelled_reason)
    if (rsn && !autoReleaseReasonMap.has(id)) {
      autoReleaseReasonMap.set(id, rsn)
    }
  }
  const autoIds = [...autoReleaseDateMap.keys()]
  const autoSet = new Set(autoIds)

  const inClause = autoIds.length ? ` OR nb.reservation_id IN (${autoIds.map(() => "?").join(",")})` : ""
  // Note: DO NOT LEFT JOIN ktahv_invoicing_format directly here because ktahv_invoicing_format can have
  // multiple rows per booking_id (edited PIs), which duplicates booking rows in Invoice Discrepancies.
  const [rows]: any[] = await pool.query(
    `SELECT nb.*, nbs.nb_bvs_action_status, nbs.nb_bvs_doer_remarks, nbs.nb_bvs_actual,
            nbs.nb_bvs_reason_of_cancellation, nbs.nb_bvs_doer, nbs.nb_bvs_pi_number, nbs.nb_bvs_pi_link
       FROM ktahv_bookings_fms_v3_part1 nb
       LEFT JOIN ktahv_bookings_fms_v3_nb_booking_verification_stage nbs ON nb.reservation_id = nbs.reservation_id
      WHERE (DATE(nb.booking_datetime) BETWEEN ? AND ?
         OR (LOWER(IFNULL(nbs.nb_bvs_action_status,'')) LIKE '%cancel%' AND DATE(nbs.nb_bvs_actual) BETWEEN ? AND ?)
         OR (LOWER(IFNULL(nb.booking_status,'')) LIKE '%cancel%' AND DATE(COALESCE(nbs.nb_bvs_actual, nb.booking_datetime)) BETWEEN ? AND ?)${inClause})
      ORDER BY nb.booking_datetime DESC`,
    [from, to, from, to, from, to, ...autoIds],
  )

  // Deduplicate rows defensively by reservation_id
  const all: any[] = []
  const seenIds = new Set<string>()
  for (const r of Array.isArray(rows) ? rows : []) {
    const id = str(r.reservation_id)
    if (!id || seenIds.has(id)) continue
    seenIds.add(id)
    all.push(r)
  }

  // Fetch PI URLs, collection invoice amounts, reviews, and employee phones in parallel
  const ids = all.map((r) => str(r.reservation_id)).filter(Boolean)
  const [invRows, payRows, revRows, userRows]: any[] = await Promise.all([
    ids.length
      ? pool.query(
          `SELECT booking_id, invoice_url_new FROM ktahv_invoicing_format
            WHERE invoice_url_new IS NOT NULL AND TRIM(invoice_url_new) <> ''
              AND booking_id IN (${ids.map(() => "?").join(",")})`,
          ids,
        )
      : Promise.resolve([[]]),
    ids.length
      ? pool.query(
          `SELECT booking_id, invoice_amount FROM payment_collection
            WHERE UPPER(company) = 'KTAHV' AND invoice_amount IS NOT NULL AND booking_id IN (${ids.map(() => "?").join(",")})
            ORDER BY timestamp ASC`,
          ids,
        )
      : Promise.resolve([[]]),
    pool.query(`SELECT booking_id, kind, status, note, reviewed_by, reviewed_at FROM booking_weekly_audit_reviews`),
    pool.query(`SELECT user_name, user_mobile_no FROM userlogin WHERE user_mobile_no IS NOT NULL AND TRIM(user_mobile_no) <> ''`).catch(() => [[]]),
  ])

  const invUrlMap = new Map<string, string>()
  for (const ir of Array.isArray(invRows?.[0]) ? invRows[0] : []) {
    const bid = str(ir.booking_id)
    const url = str(ir.invoice_url_new)
    if (bid && url) invUrlMap.set(bid, url)
  }

  const payInvoice = new Map<string, number>()
  for (const p of Array.isArray(payRows?.[0]) ? payRows[0] : []) {
    const v = num(p.invoice_amount)
    if (v > 0) payInvoice.set(str(p.booking_id), v)
  }

  const reviews = new Map<string, ReviewMark>()
  for (const v of Array.isArray(revRows?.[0]) ? revRows[0] : []) {
    reviews.set(`${v.booking_id}|${v.kind}`, {
      status: v.status,
      note: str(v.note),
      reviewedBy: str(v.reviewed_by),
      reviewedAt: v.reviewed_at instanceof Date ? v.reviewed_at.toISOString() : str(v.reviewed_at),
    })
  }

  const phoneMap = new Map<string, string>()
  for (const u of Array.isArray(userRows?.[0]) ? userRows[0] : []) {
    const canonical = normalizeUserName(str(u.user_name)).toLowerCase()
    const wa = normalizePhoneForWa(u.user_mobile_no)
    if (canonical && wa && !phoneMap.has(canonical)) {
      phoneMap.set(canonical, wa)
    }
  }

  const discrepancies: DiscrepancyRow[] = []
  const cancellations: CancellationRow[] = []
  const empMap = new Map<string, EmployeeAuditSummary>()

  const getEmp = (name: string, phone: string): EmployeeAuditSummary => {
    const key = name || "Unassigned"
    let cur = empMap.get(key)
    if (!cur) {
      cur = {
        employeeName: key,
        salesPhone: phone,
        placedCount: 0,
        placedValueInr: 0,
        placedSharePct: 0,
        cancelledCount: 0,
        pmsCancelledCount: 0,
        autoReleasedCount: 0,
        cancelledValueInr: 0,
        cancelRatePct: 0,
        discountedCount: 0,
        avgDiscountPct: 0,
        maxDiscountPct: 0,
        totalDiscountInr: 0,
        highDiscountCount: 0,
        unapprovedHighDiscountCount: 0,
        discrepancyCount: 0,
        discrepancyRatePct: 0,
        verifiedCount: 0,
        queryCount: 0,
        bookings: [],
      }
      empMap.set(key, cur)
    }
    if (!cur.salesPhone && phone) cur.salesPhone = phone
    return cur
  }

  let placed = 0
  let placedValueInr = 0
  let actualPlaced = 0
  let actualPlacedValueInr = 0
  let discountedBookings = 0
  let discountPctSum = 0
  let highDiscountCount = 0

  for (const r of all) {
    const row = baseRow(r, phoneMap)
    const id = row.bookingId
    if (!id) continue
    const emp = getEmp(row.bookingTakenBy, row.salesPhone)
    const invInr = Math.round(toInr(row.invoiceAmount, row.currency))

    const cancelled =
      /cancel/i.test(str(r.nb_bvs_action_status)) || /cancel/i.test(row.status) || autoSet.has(id)
    const placedInRange = row.bookingDate >= from && row.bookingDate <= to
    if (placedInRange) {
      placed++
      placedValueInr += toInr(row.invoiceAmount, row.currency)
      if (!cancelled) {
        actualPlaced++
        actualPlacedValueInr += toInr(row.invoiceAmount, row.currency)
      }
      emp.placedCount++
      emp.placedValueInr += invInr

      if (row.discountPercent > 0) {
        discountedBookings++
        discountPctSum += row.discountPercent
        emp.discountedCount++
        emp.maxDiscountPct = Math.max(emp.maxDiscountPct, row.discountPercent)
        emp.totalDiscountInr += Math.round(toInr(row.discountAmount, row.currency))
      }
      if (row.discountPercent >= HIGH_DISCOUNT_PCT) {
        highDiscountCount++
        emp.highDiscountCount++
        if (!row.approvedBy) emp.unapprovedHighDiscountCount++
      }
    }

    if (cancelled) {
      const autoDate = autoReleaseDateMap.get(id) || ""
      const nbsAct = day(r.nb_bvs_actual)
      const cancelledOn =
        (nbsAct >= from && nbsAct <= to ? nbsAct : "") ||
        (autoDate >= from && autoDate <= to ? autoDate : "") ||
        nbsAct ||
        autoDate ||
        row.bookingDate
      if ((cancelledOn >= from && cancelledOn <= to) || (autoSet.has(id) && placedInRange)) {
        const reasonRaw = str(r.nb_bvs_reason_of_cancellation) || autoReleaseReasonMap.get(id) || ""
        const remarks = str(r.nb_bvs_doer_remarks)
        const autoReleased =
          autoSet.has(id) || /auto[\s_-]*release/i.test(reasonRaw) || /auto[\s_-]*release/i.test(remarks)
        const cancellationType: CancellationType = autoReleased ? "auto_released" : "pms_cancelled"
        const reason = reasonRaw || (autoReleased ? "Auto Release (PMS)" : "")
        const flags = evaluateCancellation({ reason, remarks, receivedAmount: row.receivedAmount, autoReleased })
        const review = reviews.get(`${id}|cancellation`)

        cancellations.push({
          ...row,
          cancelledOn,
          reason,
          remarks,
          autoReleased,
          cancellationType,
          flags,
          review,
        })

        emp.cancelledCount++
        if (autoReleased) emp.autoReleasedCount++
        else emp.pmsCancelledCount++
        emp.cancelledValueInr += invInr
        if (review?.status === "Verified") emp.verifiedCount++
        else if (review?.status === "Query") emp.queryCount++

        emp.bookings.push({
          bookingId: id,
          guestName: row.guestName,
          bookingDate: row.bookingDate,
          arrivalDate: row.arrivalDate,
          departureDate: row.departureDate,
          currency: row.currency,
          invoiceAmount: row.invoiceAmount,
          invoiceInr: invInr,
          discountPercent: row.discountPercent,
          discountAmount: row.discountAmount,
          receivedPercent: row.receivedPercent,
          approvedBy: row.approvedBy,
          cancelled: true,
          cancellationType,
          cancelledOn,
          cancelReason: reason,
          hasDiscrepancy: false,
          flagLabels: flags.map((f) => f.label),
          review,
        })
      }
      continue
    }

    if (!placedInRange) continue
    const flags = evaluateDiscrepancies({
      invoice: row.invoiceAmount,
      currency: row.currency,
      before: row.beforeDiscountAmount,
      discountAmt: row.discountAmount,
      discountPct: row.discountPercent,
      approvedBy: row.approvedBy,
      piNumber: str(r.nb_bvs_pi_number),
      piLink: str(invUrlMap.get(id) || r.nb_bvs_pi_link),
      paymentInvoice: payInvoice.get(id) || 0,
    })
    const review = flags.length ? reviews.get(`${id}|discrepancy`) : undefined
    if (flags.length) {
      discrepancies.push({ ...row, flags, review })
      emp.discrepancyCount++
      if (review?.status === "Verified") emp.verifiedCount++
      else if (review?.status === "Query") emp.queryCount++
    }

    emp.bookings.push({
      bookingId: id,
      guestName: row.guestName,
      bookingDate: row.bookingDate,
      arrivalDate: row.arrivalDate,
      departureDate: row.departureDate,
      currency: row.currency,
      invoiceAmount: row.invoiceAmount,
      invoiceInr: invInr,
      discountPercent: row.discountPercent,
      discountAmount: row.discountAmount,
      receivedPercent: row.receivedPercent,
      approvedBy: row.approvedBy,
      cancelled: false,
      hasDiscrepancy: flags.length > 0,
      flagLabels: flags.map((f) => f.label),
      review,
    })
  }

  // Finalize employee percentages & sort by cancellations + discounts
  const employeeSummary: EmployeeAuditSummary[] = [...empMap.values()]
    .map((e) => {
      const denom = Math.max(e.placedCount, e.cancelledCount)
      const discVals = e.bookings.filter((b) => !b.cancelled && b.discountPercent > 0).map((b) => b.discountPercent)
      const avgDisc = discVals.length ? Number((discVals.reduce((a, b) => a + b, 0) / discVals.length).toFixed(1)) : 0
      return {
        ...e,
        placedSharePct: pct(e.placedCount, placed),
        cancelRatePct: pct(e.cancelledCount, denom),
        avgDiscountPct: avgDisc,
        discrepancyRatePct: pct(e.discrepancyCount, e.placedCount),
        bookings: e.bookings.sort((a, b) => b.bookingDate.localeCompare(a.bookingDate)),
      }
    })
    .sort((a, b) => b.cancelledCount - a.cancelledCount || b.highDiscountCount - a.highDiscountCount || b.placedCount - a.placedCount)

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

  const pmsCancelledList = cancellations.filter((c) => !c.autoReleased)
  const autoReleasedList = cancellations.filter((c) => c.autoReleased)
  const cancelledValueInr = cancellations.reduce((s, c) => s + toInr(c.invoiceAmount, c.currency), 0)
  const pmsCancelledValueInr = pmsCancelledList.reduce((s, c) => s + toInr(c.invoiceAmount, c.currency), 0)
  const autoReleasedValueInr = autoReleasedList.reduce((s, c) => s + toInr(c.invoiceAmount, c.currency), 0)

  const discrepancyVerifiedCount = discrepancies.filter((d) => d.review?.status === "Verified").length
  const discrepancyQueryCount = discrepancies.filter((d) => d.review?.status === "Query").length
  const cancellationsNeedingReview = cancellations.filter((c) => c.flags.length > 0 && !c.review).length
  const cancellationsVerifiedCount = cancellations.filter((c) => c.review?.status === "Verified").length

  // Build day-by-day trend across every calendar day in [from..to]
  const dayBuckets = new Map<
    string,
    {
      placed: number
      actualPlaced: number
      pmsCancelled: number
      autoReleased: number
      invoiceFlags: number
      discountedCount: number
      discountPctSum: number
      highDiscountCount: number
    }
  >()
  {
    const cursor = new Date(`${from}T00:00:00Z`)
    const endDt = new Date(`${to}T00:00:00Z`)
    let guard = 0
    while (cursor <= endDt && guard < 100) {
      const k = cursor.toISOString().slice(0, 10)
      dayBuckets.set(k, {
        placed: 0,
        actualPlaced: 0,
        pmsCancelled: 0,
        autoReleased: 0,
        invoiceFlags: 0,
        discountedCount: 0,
        discountPctSum: 0,
        highDiscountCount: 0,
      })
      cursor.setUTCDate(cursor.getUTCDate() + 1)
      guard++
    }
  }

  for (const emp of employeeSummary) {
    for (const b of emp.bookings) {
      if (b.bookingDate && dayBuckets.has(b.bookingDate)) {
        const bk = dayBuckets.get(b.bookingDate)!
        bk.placed++
        if (!b.cancelled) bk.actualPlaced++
        if (b.discountPercent > 0) {
          bk.discountedCount++
          bk.discountPctSum += b.discountPercent
        }
        if (b.discountPercent >= HIGH_DISCOUNT_PCT) bk.highDiscountCount++
        if (b.hasDiscrepancy) bk.invoiceFlags++
      }
    }
  }
  for (const c of cancellations) {
    const dtKey = c.cancelledOn || c.bookingDate
    if (dtKey && dayBuckets.has(dtKey)) {
      const bk = dayBuckets.get(dtKey)!
      if (c.autoReleased) bk.autoReleased++
      else bk.pmsCancelled++
    }
  }

  const dailyTrend: DailyAuditTrendPoint[] = [...dayBuckets.entries()].map(([date, v]) => {
    const dObj = new Date(`${date}T00:00:00Z`)
    const label = dObj.toLocaleDateString("en-IN", { day: "2-digit", month: "short", timeZone: "UTC" })
    return {
      date,
      label,
      placed: v.placed,
      actualPlaced: v.actualPlaced,
      pmsCancelled: v.pmsCancelled,
      autoReleased: v.autoReleased,
      cancelled: v.pmsCancelled + v.autoReleased,
      invoiceFlags: v.invoiceFlags,
      discountedCount: v.discountedCount,
      avgDiscountPct: v.discountedCount > 0 ? Number((v.discountPctSum / v.discountedCount).toFixed(1)) : 0,
      highDiscountCount: v.highDiscountCount,
    }
  })

  return {
    from,
    to,
    generatedAt: new Date().toISOString(),
    kpis: {
      placed,
      placedValueInr: Math.round(placedValueInr),
      actualPlaced,
      actualPlacedValueInr: Math.round(actualPlacedValueInr),
      actualPlacedPct: pct(actualPlaced, placed),
      cancelled: cancellations.length,
      cancelledValueInr: Math.round(cancelledValueInr),
      cancelledRatePct: pct(cancellations.length, Math.max(placed, cancellations.length)),
      pmsCancelled: pmsCancelledList.length,
      pmsCancelledValueInr: Math.round(pmsCancelledValueInr),
      pmsCancelledPct: pct(pmsCancelledList.length, cancellations.length),
      autoReleased: autoReleasedList.length,
      autoReleasedValueInr: Math.round(autoReleasedValueInr),
      autoReleasedPct: pct(autoReleasedList.length, cancellations.length),
      discrepancyBookings: discrepancies.length,
      discrepancyRatePct: pct(discrepancies.length, placed),
      discrepancyVerifiedCount,
      discrepancyQueryCount,
      cancellationsNeedingReview,
      cancellationsVerifiedCount,
      discountedBookings,
      avgDiscountPct: discountedBookings > 0 ? Number((discountPctSum / discountedBookings).toFixed(1)) : 0,
      highDiscountCount,
      approvalRequests: approvals.length,
      approvalRatePct: pct(approvals.length, Math.max(placed, 1)),
    },
    discrepancies,
    cancellations,
    reasonBreakdown,
    employeeSummary,
    dailyTrend,
    approvals,
  }
}
