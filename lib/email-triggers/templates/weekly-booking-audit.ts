/**
 * Weekly KTAHV Booking Audit — management email (invoice discrepancies, cancellation reasons,
 * approval HTs, CTA to the CRM audit page).
 */
import type { WeeklyAudit } from '@/lib/weekly-booking-audit'

const esc = (v: unknown) =>
  String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const inr = (n: number) => '₹' + Math.round(n).toLocaleString('en-IN')
const money = (c: string, n: number) => `${esc(c)} ${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`

const TH = 'padding:8px 10px;text-align:left;background:#f1f5f9;color:#475569;font:700 11px Arial;text-transform:uppercase;border-bottom:1px solid #e2e8f0'
const TD = 'padding:8px 10px;border-bottom:1px solid #eef2f7;font:13px Arial;color:#1e293b;vertical-align:top'

const EMAIL_FLAG_COLORS: Record<string, { bg: string; border: string; text: string }> = {
  TARIFF_MATH: { bg: '#fff1f2', border: '#fda4af', text: '#9f1239' },
  PI_PAYMENT_MISMATCH: { bg: '#fff7ed', border: '#fdba74', text: '#9a3412' },
  FX_SUSPECT: { bg: '#faf5ff', border: '#d8b4fe', text: '#6b21a8' },
  DISCOUNT_NO_APPROVAL: { bg: '#fffbeb', border: '#fcd34d', text: '#78350f' },
  NO_PI: { bg: '#f1f5f9', border: '#cbd5e1', text: '#334155' },
  ADVANCE_RECEIVED: { bg: '#fdf4ff', border: '#f0abfc', text: '#86198f' },
  NO_REASON: { bg: '#fef2f2', border: '#fca5a5', text: '#991b1b' },
  REVIEW_REASON: { bg: '#eef2ff', border: '#a5b4fc', text: '#3730a3' },
  NO_REMARKS: { bg: '#f0f9ff', border: '#7dd3fc', text: '#075985' },
}

function flagPill(code: string, label: string, detail?: string) {
  const c = EMAIL_FLAG_COLORS[code] || { bg: '#fffbeb', border: '#fcd34d', text: '#92400e' }
  return `<div style="margin:2px 0;padding:4px 7px;border-radius:6px;background:${c.bg};border:1px solid ${c.border};font:12px Arial;color:${c.text}"><b>${esc(label)}</b>${detail ? `<div style="color:#475569;font-size:11px;margin-top:1px">${esc(detail)}</div>` : ''}</div>`
}

function kpi(label: string, value: string | number, sub = '', color = '#0f766e', width = '20%') {
  return `<td style="width:${width};padding:5px"><div style="border:1px solid #e2e8f0;border-radius:10px;padding:11px;background:#fff">
    <div style="font:700 10px Arial;color:#64748b;text-transform:uppercase">${esc(label)}</div>
    <div style="font:800 20px Arial;color:${color};margin-top:2px">${esc(value)}</div>
    <div style="font:11px Arial;color:#64748b">${esc(sub)}</div></div></td>`
}

export const WEEKLY_AUDIT_EMAIL_MAX_ROWS = 15

export function buildWeeklyBookingAuditEmail(audit: WeeklyAudit, appUrl: string): string {
  const base = appUrl.replace(/\/+$/, '')
  const link = `${base}/fms/bookings/team/weekly-audit`
  const k = audit.kpis

  const discRows = audit.discrepancies.slice(0, WEEKLY_AUDIT_EMAIL_MAX_ROWS).map(
    (d) => `<tr><td style="${TD};font-weight:700">${esc(d.bookingId)}</td>
      <td style="${TD}">${esc(d.guestName)}<br><span style="color:#64748b">${esc(d.bookingTakenBy)}</span></td>
      <td style="${TD};text-align:right;white-space:nowrap">${money(d.currency, d.invoiceAmount)}</td>
      <td style="${TD}">${d.flags.map((f) => flagPill(f.code, f.label, f.detail)).join('')}</td></tr>`,
  ).join('')
  const discMore = audit.discrepancies.length - WEEKLY_AUDIT_EMAIL_MAX_ROWS

  const reasonRows = audit.reasonBreakdown.slice(0, 10).map(
    (r) => `<tr><td style="${TD}">${esc(r.reason)}</td><td style="${TD};text-align:right">${r.count}</td><td style="${TD};text-align:right">${inr(r.valueInr)}</td></tr>`,
  ).join('')

  const flaggedCancels = audit.cancellations.filter((c) => c.flags.length > 0)
  const cancelRows = flaggedCancels.slice(0, WEEKLY_AUDIT_EMAIL_MAX_ROWS).map(
    (c) => `<tr><td style="${TD};font-weight:700">${esc(c.bookingId)}</td>
      <td style="${TD}">${esc(c.guestName)}</td>
      <td style="${TD};text-align:right;white-space:nowrap">${money(c.currency, c.invoiceAmount)}</td>
      <td style="${TD}">${esc(c.reason || '—')}${c.autoReleased ? ' <b style="color:#0e7490">(AUTO)</b>' : ''}</td>
      <td style="${TD}">${c.flags.map((f) => flagPill(f.code, f.label)).join('')}</td></tr>`,
  ).join('')

  const apprRows = audit.approvals.slice(0, WEEKLY_AUDIT_EMAIL_MAX_ROWS).map(
    (a) => `<tr><td style="${TD};font-weight:700">${esc(a.htId)}</td><td style="${TD}">${esc(a.bookingId)}</td>
      <td style="${TD}">${esc(a.requestedBy)}</td><td style="${TD}">${esc(a.delegatedTo)}</td><td style="${TD}">${esc(a.level)}</td></tr>`,
  ).join('')

  const section = (title: string, body: string) =>
    `<div style="margin:18px 0 6px;font:800 15px Arial;color:#0f172a">${title}</div>${body}`
  const table = (head: string[], rows: string, empty: string) =>
    rows
      ? `<table width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #e2e8f0;border-radius:8px;border-collapse:separate;overflow:hidden"><tr>${head.map((h) => `<th style="${TH}">${h}</th>`).join('')}</tr>${rows}</table>`
      : `<div style="padding:14px;border:1px dashed #cbd5e1;border-radius:8px;font:13px Arial;color:#64748b">${empty}</div>`

  return `<!doctype html><html><head><meta charset="utf-8"><title>KTAHV Weekly Booking Audit</title></head>
<body style="margin:0;background:#f4f6fb;font-family:Arial,sans-serif">
<div style="max-width:860px;margin:0 auto;padding:18px">
<!--email-intro-->
<div style="background:linear-gradient(135deg,#0f766e,#115e59);border-radius:14px 14px 0 0;padding:20px 24px;color:#fff">
  <div style="font:700 11px Arial;letter-spacing:.12em;opacity:.8">KTAHV · WEEKLY BOOKING AUDIT</div>
  <div style="font:800 22px Arial;margin-top:4px">${esc(audit.from)} → ${esc(audit.to)}</div>
</div>
<div style="background:#fff;border:1px solid #e2e8f0;border-top:0;border-radius:0 0 14px 14px;padding:16px 18px 22px">
  <table width="100%" cellspacing="0" cellpadding="0"><tr>
    ${kpi('Bookings placed', k.placed, inr(k.placedValueInr))}
    ${kpi('Actual net (' + (k.actualPlacedPct ?? 0) + '%)', k.actualPlaced ?? k.placed, inr(k.actualPlacedValueInr ?? k.placedValueInr), '#15803d')}
    ${kpi('Cancelled (' + k.cancelledRatePct + '%)', k.cancelled, `PMS: ${k.pmsCancelled} · Auto: ${k.autoReleased}`, '#b91c1c')}
    ${kpi('Invoice flags', k.discrepancyBookings, `${k.discrepancyRatePct}% of placed`, k.discrepancyBookings ? '#b45309' : '#15803d')}
    ${kpi('Approval HTs', k.approvalRequests, `${k.highDiscountCount} high disc`, '#6d28d9')}
  </tr></table>

  ${section('1. Invoice discrepancies', table(['Booking', 'Guest / Sales', 'Invoice', 'Flags'], discRows, 'No invoice discrepancies found 🎉') +
    (discMore > 0 ? `<div style="font:12px Arial;color:#64748b;margin-top:6px">+ ${discMore} more in CRM</div>` : ''))}

  ${section('2. Cancellations — reasons', table(['Reason', 'Count', 'Value'], reasonRows, 'No cancellations in this period.'))}

  ${section(`3. Cancellations needing review (${flaggedCancels.length})`, table(['Booking', 'Guest', 'Invoice', 'Reason', 'Flags'], cancelRows, 'No cancellation exceptions.'))}

  ${section('4. Approval requests (HT)', table(['HT ID', 'Booking', 'Requested by', 'Delegated to', 'Level'], apprRows, 'No approval HTs raised in this period.'))}

  <div style="text-align:center;margin:24px 0 6px">
    <a href="${esc(link)}" style="background:#0f766e;color:#fff;text-decoration:none;font:700 14px Arial;padding:12px 26px;border-radius:8px;display:inline-block">Review &amp; verify in CRM →</a>
  </div>
  <div style="font:11px Arial;color:#94a3b8;text-align:center">Flags are rule-based hints for review, not confirmed errors. Generated ${esc(new Date(audit.generatedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }))} IST.</div>
</div>
<!--email-closing-->
</div></body></html>`
}
