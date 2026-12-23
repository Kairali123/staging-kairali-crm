/**
 * Weekly KTAHV Booking Audit — management email template.
 * Mirrors the CRM Weekly Booking Audit page:
 * - Period + ISO week number in brackets
 * - Colored KPIs incl. Actual Bookings (Net after cancellations), PMS vs Auto-Release split, Discount Overview
 * - Employee Accountability summary table
 * - Fixed per-flag color codes + color legend
 * - Calculated discount amount display
 * - Red Pending Review / Green Verified / Amber Query status badges with reviewer, IST timestamp & note
 */
import type { ReviewMark, WeeklyAudit } from '@/lib/weekly-booking-audit'

const esc = (v: unknown) =>
  String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const inr = (n: number) => '₹' + Math.round(n).toLocaleString('en-IN')
const money = (c: string, n: number) => `${esc(c)} ${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`

function getIsoWeekNumber(ymd: string): number {
  const d = new Date(`${ymd}T00:00:00Z`)
  if (isNaN(d.getTime())) return 1
  const dayNum = d.getUTCDay() || 7
  d.setUTCDate(d.getUTCDate() + 4 - dayNum)
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1))
  return Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7)
}

function formatIstDateTime(iso?: string | null): string {
  if (!iso) return ''
  const dt = new Date(iso)
  if (isNaN(dt.getTime())) return String(iso)
  return (
    dt.toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }) + ' IST'
  )
}

const TH =
  'padding:8px 10px;text-align:left;background:#f1f5f9;color:#475569;font:700 10px Arial;text-transform:uppercase;letter-spacing:.04em;border-bottom:1px solid #e2e8f0'
const TD =
  'padding:8px 10px;border-bottom:1px solid #eef2f7;font:12px Arial;color:#1e293b;vertical-align:top'

const EMAIL_FLAG_COLORS: Record<string, { bg: string; border: string; text: string; dot: string; shortLabel: string }> = {
  TARIFF_MATH: { bg: '#fff1f2', border: '#fda4af', text: '#9f1239', dot: '#f43f5e', shortLabel: 'Tariff math mismatch' },
  PI_PAYMENT_MISMATCH: { bg: '#fff7ed', border: '#fdba74', text: '#9a3412', dot: '#f97316', shortLabel: 'PI vs collection differ' },
  FX_SUSPECT: { bg: '#faf5ff', border: '#d8b4fe', text: '#6b21a8', dot: '#a855f7', shortLabel: 'FX / INR-stored suspect' },
  DISCOUNT_NO_APPROVAL: { bg: '#fffbeb', border: '#fcd34d', text: '#78350f', dot: '#f59e0b', shortLabel: 'Discount ≥ 20% unapproved' },
  NO_PI: { bg: '#f1f5f9', border: '#cbd5e1', text: '#334155', dot: '#64748b', shortLabel: 'No PI generated' },
  ADVANCE_RECEIVED: { bg: '#fdf4ff', border: '#f0abfc', text: '#86198f', dot: '#d946ef', shortLabel: 'Advance received' },
  NO_REASON: { bg: '#fef2f2', border: '#fca5a5', text: '#991b1b', dot: '#ef4444', shortLabel: 'Reason missing' },
  REVIEW_REASON: { bg: '#eef2ff', border: '#a5b4fc', text: '#3730a3', dot: '#6366f1', shortLabel: 'Test / duplicate reason' },
  NO_REMARKS: { bg: '#f0f9ff', border: '#7dd3fc', text: '#075985', dot: '#0ea5e9', shortLabel: 'Remarks missing' },
}

const DISCREPANCY_LEGEND_CODES = ['TARIFF_MATH', 'PI_PAYMENT_MISMATCH', 'FX_SUSPECT', 'DISCOUNT_NO_APPROVAL', 'NO_PI']
const CANCEL_LEGEND_CODES = ['ADVANCE_RECEIVED', 'NO_REASON', 'REVIEW_REASON', 'NO_REMARKS']

function flagPill(code: string, label: string, detail?: string) {
  const c = EMAIL_FLAG_COLORS[code] || { bg: '#fffbeb', border: '#fcd34d', text: '#92400e', dot: '#f59e0b', shortLabel: label }
  return `<div style="margin:2px 0;padding:5px 8px;border-radius:6px;background:${c.bg};border:1px solid ${c.border};font:11px Arial;color:${c.text}">
    <div><span style="display:inline-block;width:7px;height:7px;border-radius:50%;background:${c.dot};margin-right:5px;vertical-align:middle"></span><b>${esc(label)}</b></div>
    ${detail ? `<div style="color:#475569;font-size:11px;margin-top:2px">${esc(detail)}</div>` : ''}
  </div>`
}

function flagLegendHtml(codes: string[]) {
  const pills = codes
    .map((code) => {
      const c = EMAIL_FLAG_COLORS[code]
      if (!c) return ''
      return `<span style="display:inline-block;margin:2px 4px 2px 0;padding:2px 7px;border-radius:99px;background:${c.bg};border:1px solid ${c.border};font:700 10px Arial;color:${c.text}"><span style="display:inline-block;width:6px;height:6px;border-radius:50%;background:${c.dot};margin-right:4px;vertical-align:middle"></span>${esc(c.shortLabel)}</span>`
    })
    .join('')
  return `<div style="margin:4px 0 8px;font:700 10px Arial;color:#64748b">FLAG COLOR CODE: ${pills}</div>`
}

function reviewCellHtml(review?: ReviewMark) {
  if (!review) {
    return `<span style="display:inline-block;padding:3px 8px;border-radius:99px;background:#fef2f2;border:1px solid #fca5a5;font:700 10px Arial;color:#b91c1c"><span style="display:inline-block;width:6px;height:6px;border-radius:50%;background:#dc2626;margin-right:4px;vertical-align:middle"></span>Pending Review</span>`
  }
  const isVerified = review.status === 'Verified'
  const bg = isVerified ? '#ecfdf5' : '#fffbeb'
  const border = isVerified ? '#a7f3d0' : '#fcd34d'
  const badgeBg = isVerified ? '#059669' : '#d97706'
  return `<div style="padding:6px 8px;border-radius:7px;background:${bg};border:1px solid ${border}">
    <div>
      <span style="display:inline-block;padding:2px 7px;border-radius:99px;background:${badgeBg};color:#fff;font:700 10px Arial">${esc(review.status)}</span>
      <span style="font:600 10px Arial;color:#334155;margin-left:4px">by ${esc(review.reviewedBy)}</span>
    </div>
    ${review.reviewedAt ? `<div style="font:10px Arial;color:#64748b;margin-top:3px">${esc(formatIstDateTime(review.reviewedAt))}</div>` : ''}
    ${review.note ? `<div style="margin-top:4px;padding:4px 6px;border-radius:4px;background:#fff;border:1px solid #e2e8f0;font:11px Arial;color:#1e293b"><b>Note:</b> ${esc(review.note)}</div>` : ''}
  </div>`
}

function kpiCard(opts: {
  label: string
  value: string | number
  badge?: string
  sub?: string
  bg: string
  border: string
  valColor: string
  badgeBg: string
  badgeColor: string
  width?: string
}) {
  return `<td style="width:${opts.width || '33.33%'};padding:5px;vertical-align:top">
    <div style="border:1px solid ${opts.border};border-radius:10px;padding:12px;background:${opts.bg}">
      <div style="font:700 10px Arial;color:#475569;text-transform:uppercase;letter-spacing:.04em">${esc(opts.label)}</div>
      <div style="margin-top:4px">
        <span style="font:800 22px Arial;color:${opts.valColor}">${esc(opts.value)}</span>
        ${opts.badge ? `<span style="display:inline-block;margin-left:6px;padding:2px 7px;border-radius:99px;background:${opts.badgeBg};color:${opts.badgeColor};font:700 10px Arial;vertical-align:middle">${esc(opts.badge)}</span>` : ''}
      </div>
      ${opts.sub ? `<div style="font:11px Arial;color:#475569;margin-top:4px">${esc(opts.sub)}</div>` : ''}
    </div>
  </td>`
}

export const WEEKLY_AUDIT_EMAIL_MAX_ROWS = 15

export function buildWeeklyBookingAuditEmail(audit: WeeklyAudit, appUrl: string): string {
  const base = appUrl.replace(/\/+$/, '')
  const link = `${base}/fms/bookings/team/weekly-audit`
  const k = audit.kpis
  const weekNo = getIsoWeekNumber(audit.to)

  const actualPlaced = k.actualPlaced ?? k.placed
  const actualPlacedValueInr = k.actualPlacedValueInr ?? k.placedValueInr
  const actualPlacedPct = k.actualPlacedPct ?? (k.placed > 0 ? Number(((actualPlaced / k.placed) * 100).toFixed(1)) : 0)

  const discRows = audit.discrepancies
    .slice(0, WEEKLY_AUDIT_EMAIL_MAX_ROWS)
    .map((d) => {
      const discBadgeBg = d.discountPercent >= 20 ? '#ffe4e6' : d.discountPercent > 0 ? '#e0f2fe' : '#f1f5f9'
      const discBadgeColor = d.discountPercent >= 20 ? '#9f1239' : d.discountPercent > 0 ? '#075985' : '#475569'
      return `<tr>
        <td style="${TD};font-weight:700;color:#115e59;white-space:nowrap">${esc(d.bookingId)}<div style="font:10px Arial;color:#94a3b8;font-weight:400">${esc(d.bookingDate)}</div></td>
        <td style="${TD}"><b>${esc(d.guestName)}</b><div style="margin-top:2px"><span style="display:inline-block;padding:1px 6px;border-radius:99px;background:#eef2ff;border:1px solid #c7d2fe;color:#3730a3;font:700 10px Arial">${esc(d.bookingTakenBy)}</span></div></td>
        <td style="${TD};text-align:right;white-space:nowrap;font-weight:700">${money(d.currency, d.invoiceAmount)}</td>
        <td style="${TD};text-align:right;white-space:nowrap">
          <span style="display:inline-block;padding:2px 5px;border-radius:4px;background:${discBadgeBg};color:${discBadgeColor};font:700 11px Arial">${d.discountPercent}%</span> / ${Math.round(d.receivedPercent)}%
          ${d.discountAmount > 0 ? `<div style="font:10px Arial;color:#64748b;margin-top:2px">Disc: ${money(d.currency, d.discountAmount)}</div>` : ''}
        </td>
        <td style="${TD}">${d.flags.map((f) => flagPill(f.code, f.label, f.detail)).join('')}</td>
        <td style="${TD}">${reviewCellHtml(d.review)}</td>
      </tr>`
    })
    .join('')
  const discMore = audit.discrepancies.length - WEEKLY_AUDIT_EMAIL_MAX_ROWS

  const reasonRows = audit.reasonBreakdown
    .slice(0, 10)
    .map((r) => {
      const share = Math.round((r.count / Math.max(k.cancelled, 1)) * 100)
      return `<tr>
        <td style="${TD};font-weight:600">${esc(r.reason)}</td>
        <td style="${TD};text-align:right;white-space:nowrap">${r.count} (${share}%)</td>
        <td style="${TD};text-align:right;white-space:nowrap">${inr(r.valueInr)}</td>
      </tr>`
    })
    .join('')

  const flaggedCancels = audit.cancellations.filter((c) => c.flags.length > 0)
  const cancelRows = flaggedCancels
    .slice(0, WEEKLY_AUDIT_EMAIL_MAX_ROWS)
    .map((c) => {
      const typePill = c.autoReleased
        ? '<span style="display:inline-block;padding:2px 6px;border-radius:99px;background:#cffafe;border:1px solid #a5f3fc;color:#155e75;font:700 10px Arial">Auto Released</span>'
        : '<span style="display:inline-block;padding:2px 6px;border-radius:99px;background:#ffe4e6;border:1px solid #fecdd3;color:#9f1239;font:700 10px Arial">PMS Cancelled</span>'
      return `<tr>
        <td style="${TD};font-weight:700;color:#115e59;white-space:nowrap">${esc(c.bookingId)}<div style="font:10px Arial;color:#94a3b8;font-weight:400">${esc(c.cancelledOn)}</div></td>
        <td style="${TD}"><b>${esc(c.guestName)}</b><div style="font:10px Arial;color:#64748b">${esc(c.bookingTakenBy)}</div></td>
        <td style="${TD};text-align:right;white-space:nowrap;font-weight:700">${money(c.currency, c.invoiceAmount)}</td>
        <td style="${TD}">${typePill}<div style="font-weight:600;margin-top:3px">${esc(c.reason || '—')}</div>${c.remarks ? `<div style="font:11px Arial;color:#64748b;margin-top:1px">${esc(c.remarks)}</div>` : ''}</td>
        <td style="${TD}">${c.flags.map((f) => flagPill(f.code, f.label, f.detail)).join('')}</td>
        <td style="${TD}">${reviewCellHtml(c.review)}</td>
      </tr>`
    })
    .join('')

  const empList = Array.isArray(audit.employeeSummary) ? audit.employeeSummary : []
  const empRows = empList
    .slice(0, 12)
    .map(
      (e) => `<tr>
        <td style="${TD};font-weight:700">${esc(e.employeeName)}</td>
        <td style="${TD};text-align:right;white-space:nowrap"><b>${e.placedCount}</b> (${e.placedSharePct}%)<div style="font:10px Arial;color:#64748b">${inr(e.placedValueInr)}</div></td>
        <td style="${TD};text-align:right;white-space:nowrap">
          <span style="color:#be123c;font-weight:700">PMS: ${e.pmsCancelledCount}</span> · <span style="color:#0e7490;font-weight:700">Auto: ${e.autoReleasedCount}</span>
          <div style="font:10px Arial;color:#64748b">${e.cancelRatePct}% · ${inr(e.cancelledValueInr)}</div>
        </td>
        <td style="${TD};text-align:right;white-space:nowrap">Avg <b>${e.avgDiscountPct}%</b> · Max ${e.maxDiscountPct}%<div style="font:10px Arial;color:#64748b">${e.totalDiscountInr > 0 ? inr(e.totalDiscountInr) : '—'}${e.highDiscountCount > 0 ? ` · ${e.highDiscountCount} ≥20%` : ''}</div></td>
        <td style="${TD};text-align:right;white-space:nowrap"><b>${e.discrepancyCount}</b> (${e.discrepancyRatePct}%)<div style="font:10px Arial;color:#64748b">V:${e.verifiedCount} · Q:${e.queryCount}</div></td>
      </tr>`,
    )
    .join('')

  const apprRows = audit.approvals
    .slice(0, WEEKLY_AUDIT_EMAIL_MAX_ROWS)
    .map(
      (a) => `<tr>
        <td style="${TD};font-weight:700">${esc(a.htId)}</td>
        <td style="${TD}">${esc(a.bookingId)}</td>
        <td style="${TD}">${esc(a.requestedBy)}</td>
        <td style="${TD}">${esc(a.delegatedTo)}</td>
        <td style="${TD}">${esc(a.level)}</td>
        <td style="${TD}">${esc(a.status)}</td>
      </tr>`,
    )
    .join('')

  const section = (title: string, body: string) =>
    `<div style="margin:20px 0 6px;font:800 15px Arial;color:#0f172a">${title}</div>${body}`
  const table = (head: string[], rows: string, empty: string) =>
    rows
      ? `<table width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #e2e8f0;border-radius:8px;border-collapse:separate;overflow:hidden"><tr>${head.map((h) => `<th style="${TH}">${h}</th>`).join('')}</tr>${rows}</table>`
      : `<div style="padding:14px;border:1px dashed #cbd5e1;border-radius:8px;font:13px Arial;color:#64748b">${empty}</div>`

  return `<!doctype html><html><head><meta charset="utf-8"><title>KTAHV Weekly Booking Audit</title></head>
<body style="margin:0;background:#f4f6fb;font-family:Arial,sans-serif">
<div style="max-width:940px;margin:0 auto;padding:18px">
<!--email-intro-->
<div style="background:linear-gradient(135deg,#0f766e,#115e59);border-radius:14px 14px 0 0;padding:20px 24px;color:#fff">
  <div style="font:700 11px Arial;letter-spacing:.12em;opacity:.85">KTAHV · WEEKLY BOOKING AUDIT</div>
  <div style="font:800 22px Arial;margin-top:4px">${esc(audit.from)} → ${esc(audit.to)} <span style="font:700 14px Arial;background:rgba(255,255,255,.18);padding:3px 9px;border-radius:99px;vertical-align:middle">W${weekNo}</span></div>
</div>
<div style="background:#fff;border:1px solid #e2e8f0;border-top:0;border-radius:0 0 14px 14px;padding:16px 18px 22px">

  <!-- Row 1 KPIs: Bookings Placed, Actual Bookings (Net), Cancelled Split (PMS vs Auto Released) -->
  <table width="100%" cellspacing="0" cellpadding="0"><tr>
    ${kpiCard({
      label: 'Bookings Placed',
      value: k.placed,
      badge: '100%',
      sub: inr(k.placedValueInr),
      bg: '#f0fdfa',
      border: '#99f6e4',
      valColor: '#0f766e',
      badgeBg: '#ccfbf1',
      badgeColor: '#115e59',
      width: '28%',
    })}
    ${kpiCard({
      label: 'Actual Bookings (Net)',
      value: actualPlaced,
      badge: `${actualPlacedPct}%`,
      sub: `${inr(actualPlacedValueInr)} · after cancel`,
      bg: '#ecfdf5',
      border: '#a7f3d0',
      valColor: '#047857',
      badgeBg: '#d1fae5',
      badgeColor: '#065f46',
      width: '28%',
    })}
    <td style="width:44%;padding:5px;vertical-align:top">
      <div style="border:1px solid #fecdd3;border-radius:10px;padding:11px 12px;background:#fff1f2">
        <div style="font:700 10px Arial;color:#9f1239;text-transform:uppercase;letter-spacing:.04em">Cancelled (PMS vs Auto Released)</div>
        <div style="margin-top:3px">
          <span style="font:800 22px Arial;color:#be123c">${k.cancelled}</span>
          <span style="display:inline-block;margin-left:6px;padding:2px 7px;border-radius:99px;background:#ffe4e6;color:#9f1239;font:700 10px Arial;vertical-align:middle">${k.cancelledRatePct ?? 0}% of placed</span>
          <span style="font:600 11px Arial;color:#475569;margin-left:6px">${inr(k.cancelledValueInr)}</span>
        </div>
        <table width="100%" cellspacing="0" cellpadding="0" style="margin-top:6px"><tr>
          <td style="width:50%;padding-right:4px"><div style="background:#fff;border:1px solid #fecdd3;border-radius:6px;padding:5px 7px;font:11px Arial"><b style="color:#be123c">PMS: ${k.pmsCancelled ?? 0}</b> (${k.pmsCancelledPct ?? 0}%)<div style="font:10px Arial;color:#64748b">${inr(k.pmsCancelledValueInr ?? 0)}</div></div></td>
          <td style="width:50%;padding-left:4px"><div style="background:#fff;border:1px solid #a5f3fc;border-radius:6px;padding:5px 7px;font:11px Arial"><b style="color:#0e7490">Auto: ${k.autoReleased}</b> (${k.autoReleasedPct ?? 0}%)<div style="font:10px Arial;color:#64748b">${inr(k.autoReleasedValueInr ?? 0)}</div></div></td>
        </tr></table>
      </div>
    </td>
  </tr></table>

  <!-- Row 2 KPIs: Invoice Flags, Discount Overview, Approval HTs -->
  <table width="100%" cellspacing="0" cellpadding="0" style="margin-top:4px"><tr>
    ${kpiCard({
      label: 'Invoice Flags',
      value: k.discrepancyBookings,
      badge: `${k.discrepancyRatePct ?? 0}%`,
      sub: `Verified ${k.discrepancyVerifiedCount ?? 0} · Query ${k.discrepancyQueryCount ?? 0}`,
      bg: k.discrepancyBookings ? '#fffbeb' : '#ecfdf5',
      border: k.discrepancyBookings ? '#fde68a' : '#a7f3d0',
      valColor: k.discrepancyBookings ? '#b45309' : '#047857',
      badgeBg: k.discrepancyBookings ? '#fef3c7' : '#d1fae5',
      badgeColor: k.discrepancyBookings ? '#92400e' : '#065f46',
      width: '33.33%',
    })}
    ${kpiCard({
      label: 'Discount Overview',
      value: `${k.avgDiscountPct ?? 0}%`,
      badge: `${k.highDiscountCount ?? 0} ≥20%`,
      sub: `${k.discountedBookings ?? 0} discounted bookings`,
      bg: '#f0f9ff',
      border: '#bae6fd',
      valColor: '#0369a1',
      badgeBg: '#e0f2fe',
      badgeColor: '#075985',
      width: '33.33%',
    })}
    ${kpiCard({
      label: 'Approval HTs',
      value: k.approvalRequests,
      badge: `${k.approvalRatePct ?? 0}%`,
      sub: `Cancel review pending: ${k.cancellationsNeedingReview}`,
      bg: '#f5f3ff',
      border: '#ddd6fe',
      valColor: '#6d28d9',
      badgeBg: '#ede9fe',
      badgeColor: '#5b21b6',
      width: '33.33%',
    })}
  </tr></table>

  ${section(
    `1. Invoice Discrepancies (${audit.discrepancies.length})`,
    flagLegendHtml(DISCREPANCY_LEGEND_CODES) +
      table(['Booking', 'Client / Sales', 'Invoice', 'Disc / Recv', 'Flags', 'Review & Note'], discRows, 'No invoice discrepancies found 🎉') +
      (discMore > 0 ? `<div style="font:12px Arial;color:#64748b;margin-top:6px">+ ${discMore} more in CRM</div>` : ''),
  )}

  ${section('2. Cancellations — Reason Breakdown', table(['Reason', 'Count (%)', 'Value'], reasonRows, 'No cancellations in this period.'))}

  ${section(
    `3. Cancellations Needing Review (${flaggedCancels.length})`,
    flagLegendHtml(CANCEL_LEGEND_CODES) +
      table(['Booking', 'Client / Sales', 'Invoice', 'Type / Reason', 'Flags', 'Review & Note'], cancelRows, 'No cancellation exceptions.'),
  )}

  ${empList.length > 0 ? section('4. Employee Accountability Summary', table(['Sales Person', 'Placed', 'Cancelled (PMS / Auto)', 'Discounts', 'Discrepancies'], empRows, '')) : ''}

  ${section(`${empList.length > 0 ? '5' : '4'}. Approval Requests (HT)`, table(['HT ID', 'Booking', 'Requested By', 'Delegated To', 'Level', 'Status'], apprRows, 'No approval HTs raised in this period.'))}

  <div style="text-align:center;margin:24px 0 6px">
    <a href="${esc(link)}" style="background:#0f766e;color:#fff;text-decoration:none;font:700 14px Arial;padding:12px 26px;border-radius:8px;display:inline-block">Review &amp; Verify in CRM →</a>
  </div>
  <div style="font:11px Arial;color:#94a3b8;text-align:center">Flags are rule-based hints for review, not confirmed errors. Generated ${esc(formatIstDateTime(audit.generatedAt))}.</div>
</div>
<!--email-closing-->
</div></body></html>`
}
