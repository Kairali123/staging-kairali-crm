/**
 * DialShree Lead Lost Alert — same layout and flow as the KServe Lead Lost Alert.
 * Lists Critical Lost leads (sent to DialShree, no final disposition and not in the latest dialer hopper
 * upload) from the last 30 days, in day tiers 0–4 / 5–6 / 7+, using the exact reconciliation of /dialShree/lead-lost.
 * Excel is attached and also downloadable from a signed link (no CRM login needed, expires in 7 days).
 */
import ExcelJS from 'exceljs'
import { createHmac, timingSafeEqual } from 'node:crypto'
import { reconcileDialShree, toPublicLead, addDaysIso, type PublicLead } from '@/lib/dialshree-lead-lost'
import { leadReason, fmtDateTime } from '@/lib/dialshree-lead-reason'

const WINDOW_DAYS = 30
const LINK_TTL_MS = 7 * 86400000

export interface DialShreeLostStats { total: number; tier3to4: number; tier5to6: number; tier7plus: number; noLog: number; notFinal: number }
export interface DialShreeLostAlertData { reportDate: string; leads: PublicLead[]; stats: DialShreeLostStats }

const tierOf = (days: number) => (days >= 7 ? '7+ Days (Critical)' : days >= 5 ? '5-6 Days (Overdue)' : '0-4 Days')
const tierColor = (days: number) => (days >= 7 ? '#dc2626' : days >= 5 ? '#d97706' : '#374151')

/** Critical Lost leads sent in the 30 days up to and including reportDate (IST), oldest first. */
export async function loadDialShreeLostAlertData(reportDate: string): Promise<DialShreeLostAlertData> {
  const pool = await (await import('@/lib/db')).getPool()
  const r = await reconcileDialShree(pool, addDaysIso(reportDate, -(WINDOW_DAYS - 1)), addDaysIso(reportDate, 1), reportDate)
  const leads = r.leads.filter(l => l.verdict.status === 'LOST' && l.isCriticalLost).map(toPublicLead)
  const stats: DialShreeLostStats = { total: leads.length, tier3to4: 0, tier5to6: 0, tier7plus: 0, noLog: 0, notFinal: 0 }
  for (const l of leads) {
    if (l.daysPending >= 7) stats.tier7plus++; else if (l.daysPending >= 5) stats.tier5to6++; else stats.tier3to4++
    if (l.callCount === 0) stats.noLog++; else stats.notFinal++
  }
  return { reportDate, leads, stats }
}

// ─── Signed download link ─────────────────────────────────────────────────────

const linkSecret = () => process.env.CRON_SECRET || process.env.NEXTAUTH_SECRET || ''
const sign = (exp: string) => createHmac('sha256', linkSecret()).update('dialshree-lost-export:' + exp).digest('base64url')

/** Download URL valid for 7 days; null when no server secret is configured. */
export function signedExportUrl(appUrl: string, now = Date.now()): string | null {
  if (linkSecret().length < 16) return null
  const exp = String(now + LINK_TTL_MS)
  return `${appUrl}/api/dialshree/lead-lost/export?exp=${exp}&sig=${sign(exp)}`
}

export function verifyExportSignature(exp: string | null, sig: string | null, now = Date.now()): boolean {
  if (!exp || !sig || linkSecret().length < 16 || !/^\d+$/.test(exp) || Number(exp) < now) return false
  const a = Buffer.from(sig), b = Buffer.from(sign(exp))
  return a.length === b.length && timingSafeEqual(a, b)
}

// ─── Excel ────────────────────────────────────────────────────────────────────

export function dialShreeLostExcelFilename(data: DialShreeLostAlertData) {
  return `DialShree_Lost_Leads_Report_${data.reportDate}.xlsx`
}

export async function buildDialShreeLostExcel(data: DialShreeLostAlertData): Promise<Buffer> {
  const { leads, stats } = data
  const wb = new ExcelJS.Workbook()
  wb.creator = 'Kairali CRM'; wb.created = new Date()

  const summary = wb.addWorksheet('Summary')
  summary.columns = [{ header: 'Metric', key: 'metric', width: 35 }, { header: 'Count', key: 'count', width: 18 }, { header: 'Description', key: 'desc', width: 60 }]
  summary.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } }
  summary.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } }
  summary.addRows([
    { metric: 'Total Critical Lost Leads', count: stats.total, desc: `No final disposition and not in the latest dialer hopper file (leads sent in the last ${WINDOW_DAYS} days)` },
    { metric: 'Up to 4 Days Pending', count: stats.tier3to4, desc: 'Pending 0–4 days since sending' },
    { metric: '5 to 6 Days Pending (Overdue)', count: stats.tier5to6, desc: 'Pending 5–6 days since sending' },
    { metric: '7+ Days Pending (Critical Escalation)', count: stats.tier7plus, desc: 'Pending 7 or more days since sending' },
    { metric: 'Lost - No Log Received', count: stats.noLog, desc: 'No call log received from DialShree at all' },
    { metric: 'Lost - Pending Outcome', count: stats.notFinal, desc: 'Calls received, but the latest call has no final disposition' },
  ])

  const sheet = wb.addWorksheet('Lost Leads', { views: [{ state: 'frozen', ySplit: 1 }] })
  sheet.columns = [
    { header: 'S.No', key: 'idx', width: 6 }, { header: 'Enquiry ID', key: 'id', width: 22 }, { header: 'Dialer Sent Lead ID', key: 'dialer', width: 20 },
    { header: 'Client Name', key: 'name', width: 24 }, { header: 'Mobile', key: 'mobile', width: 18 }, { header: 'Email ID', key: 'email', width: 26 },
    { header: 'Company', key: 'company', width: 14 }, { header: 'Data Source', key: 'source', width: 20 }, { header: 'Sent Date', key: 'sent', width: 22 },
    { header: 'Days Pending', key: 'days', width: 14 }, { header: 'Urgency Tier', key: 'tier', width: 20 }, { header: 'Call Log Count', key: 'calls', width: 15 },
    { header: 'Last Outcome', key: 'outcome', width: 28 }, { header: 'Reason', key: 'reason', width: 90 },
  ]
  sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } }
  sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } }
  leads.forEach((l, i) => {
    const row = sheet.addRow({
      idx: i + 1, id: l.id, dialer: l.dialerLeadId || '—', name: l.name_of_client || '—', mobile: l.mobile || '—', email: l.email_id || '—',
      company: l.company || '—', source: l.data_source || '—', sent: fmtDateTime(l.sent_date), days: l.daysPending, tier: tierOf(l.daysPending),
      calls: l.callCount, outcome: l.deciding?.outcome || (l.callCount ? 'blank' : 'No Log'), reason: leadReason(l),
    })
    if (l.daysPending >= 5) for (const k of ['days', 'tier']) row.getCell(k).font = { bold: true, color: { argb: l.daysPending >= 7 ? 'FFDC2626' : 'FFD97706' } }
  })
  sheet.getColumn('reason').alignment = { wrapText: true, vertical: 'top' }
  return Buffer.from(await wb.xlsx.writeBuffer())
}

// ─── Email ────────────────────────────────────────────────────────────────────

export function buildDialShreeLostAlertEmail(data: DialShreeLostAlertData, appUrl: string, maxDisplay = 10): string {
  const { leads, stats } = data
  const now = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })
  const shown = leads.slice(0, maxDisplay), hidden = leads.length - shown.length
  const downloadUrl = signedExportUrl(appUrl)
  const status = (l: PublicLead) => l.callCount === 0
    ? '<span style="color:#dc2626;font-size:11px;font-weight:700;">No Log</span>'
    : `<span style="color:#d97706;font-size:11px;font-weight:600;">Pending (${l.callCount} call${l.callCount > 1 ? 's' : ''})</span><br><span style="color:#64748b;font-size:10.5px;">Last: ${esc(l.deciding?.outcome || 'blank')}</span>`
  const dialer = (l: PublicLead) => `<span style="color:#4338ca;font-size:11px;">DialShree Lead ID: ${esc(l.dialerLeadId || '—')}</span>`

  const rows = shown.map((l, i) => `
    <tr style="background:${i % 2 === 0 ? '#fff' : '#f8faff'};">
      <td style="padding:10px 12px;font-size:12px;color:#374151;border-bottom:1px solid #e5e7eb;white-space:nowrap;">${i + 1}</td>
      <td style="padding:10px 12px;font-size:12px;color:#374151;border-bottom:1px solid #e5e7eb;">
        <strong>${esc(l.name_of_client || '—')}</strong><br>
        <span style="color:#64748b;font-size:11px;">${esc(l.mobile || '—')}</span><br>
        <span style="color:#64748b;font-size:11px;">${esc(l.email_id || '—')}</span>
      </td>
      <td style="padding:10px 12px;font-size:11px;color:#374151;border-bottom:1px solid #e5e7eb;font-family:monospace;word-break:break-all;">${esc(l.id)}</td>
      <td style="padding:10px 12px;font-size:11px;color:#4338ca;border-bottom:1px solid #e5e7eb;font-family:monospace;word-break:break-all;">${esc(l.dialerLeadId || '—')}</td>
      <td style="padding:10px 12px;font-size:12px;color:#374151;border-bottom:1px solid #e5e7eb;">${esc(l.company || '—')}</td>
      <td style="padding:10px 12px;font-size:12px;color:#374151;border-bottom:1px solid #e5e7eb;">${esc(l.data_source || '—')}</td>
      <td style="padding:10px 12px;font-size:12px;color:#374151;border-bottom:1px solid #e5e7eb;white-space:nowrap;">${esc(fmtDateTime(l.sent_date))}</td>
      <td style="padding:10px 12px;font-size:13px;font-weight:700;color:${tierColor(l.daysPending)};border-bottom:1px solid #e5e7eb;white-space:nowrap;">${l.daysPending} days<br>${status(l)}</td>
    </tr>`).join('')

  const cards = shown.map((l, i) => {
    const border = l.daysPending >= 7 ? '#ef4444' : l.daysPending >= 5 ? '#f59e0b' : '#94a3b8'
    const [bg, fg] = l.daysPending >= 7 ? ['#fee2e2', '#991b1b'] : l.daysPending >= 5 ? ['#fef3c7', '#92400e'] : ['#f1f5f9', '#334155']
    return `
    <div style="background:#fff;border:1px solid #e2e8f0;border-left:4px solid ${border};border-radius:8px;padding:12px;margin-bottom:10px;text-align:left;">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:6px;">
        <span style="font-size:11px;font-weight:700;color:#64748b;">#${i + 1} &bull; <code style="font-size:11px;color:#1e293b;word-break:break-all;">${esc(l.id)}</code></span>
        <span style="background:${bg};color:${fg};font-size:11px;font-weight:700;padding:2px 8px;border-radius:12px;white-space:nowrap;">${l.daysPending}d pending</span>
      </div>
      <div style="font-size:14px;font-weight:700;color:#0f172a;margin-bottom:2px;">${esc(l.name_of_client || 'Unknown Client')}</div>
      <div style="margin-bottom:4px;">${dialer(l)}</div>
      <div style="font-size:12px;color:#475569;margin-bottom:6px;line-height:1.5;">📞 ${esc(l.mobile || '—')} &nbsp;|&nbsp; ✉️ ${esc(l.email_id || '—')}</div>
      <div style="font-size:11px;color:#64748b;border-top:1px dashed #e2e8f0;padding-top:6px;line-height:1.7;">
        🏢 <strong>${esc(l.company || '—')}</strong> &nbsp; 📡 <strong>${esc(l.data_source || '—')}</strong> &nbsp; 📅 Sent: <strong>${esc(fmtDateTime(l.sent_date))}</strong><br>📞 ${status(l)}
      </div>
    </div>`
  }).join('')

  const th = 'padding:9px 12px;font-size:10px;color:rgba(255,255,255,0.85);font-weight:700;text-align:left;text-transform:uppercase;letter-spacing:0.5px;'
  const kpi = (value: number, label: string, bg: string, color: string, sub: string) =>
    `<td class="kpi-box" width="25%" style="text-align:center;padding:12px 6px;background:${bg};border-radius:8px;"><div style="font-size:26px;font-weight:800;color:${color};line-height:1.1;">${value}</div><div style="font-size:10.5px;font-weight:700;color:${sub};text-transform:uppercase;letter-spacing:0.5px;margin-top:4px;">${label}</div></td>`
  const side = 'border-left:4px solid #ef4444;border-right:4px solid #ef4444;'

  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>DialShree Lead Lost Alert</title>
<style>
  body { margin:0; padding:0; background:#f0f4ff; font-family:Arial,Helvetica,sans-serif; -webkit-text-size-adjust:100%; }
  table { border-collapse:collapse; }
  @media only screen and (max-width: 620px) {
    .container-table { width:100% !important; border-radius:0 !important; }
    .content-padding { padding-left:14px !important; padding-right:14px !important; }
    .kpi-box { display:block !important; width:100% !important; box-sizing:border-box !important; margin-bottom:8px !important; }
    .kpi-spacer { display:none !important; }
    .desktop-table-wrap { display:none !important; }
    .mobile-cards-wrap { display:block !important; }
    .download-btn { display:block !important; width:100% !important; box-sizing:border-box !important; text-align:center !important; }
  }
  @media only screen and (min-width: 621px) { .mobile-cards-wrap { display:none !important; } }
</style></head>
<body style="margin:0;padding:0;background:#f0f4ff;font-family:Arial,Helvetica,sans-serif;">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#f0f4ff;padding:24px 8px;"><tr><td align="center">
<table width="720" cellpadding="0" cellspacing="0" class="container-table" style="max-width:720px;width:100%;box-shadow:0 4px 20px rgba(0,0,0,0.06);border-radius:16px;overflow:hidden;">
  <tr><td style="background:linear-gradient(135deg,#1e3a8a 0%,#3b82f6 100%);padding:24px 28px;text-align:center;">
    <div style="font-size:26px;margin-bottom:6px;">🚨</div>
    <div style="font-size:20px;font-weight:800;color:#fff;letter-spacing:-0.4px;">DialShree Lead Lost Alert</div>
    <div style="font-size:12px;color:rgba(255,255,255,0.85);margin-top:4px;">Generated: ${now} IST</div>
  </td></tr>
  <tr><td style="background:#fff;${side}"><!--email-intro--></td></tr>
  <tr><td class="content-padding" style="background:#fef2f2;${side}padding:14px 24px;font-size:13px;line-height:1.5;color:#991b1b;font-weight:700;">
    ⚠️ ${stats.total} lead${stats.total !== 1 ? 's' : ''} sent to DialShree ${stats.total !== 1 ? 'have' : 'has'} not reached a final disposition (Critical Lost: not in the dialer hopper, so they will not be called again).
  </td></tr>
  <tr><td class="content-padding" style="background:#fff;padding:16px 24px;${side}">
    <table width="100%" cellpadding="0" cellspacing="0"><tr>
      ${kpi(stats.total, 'Total Critical Lost', '#fef2f2', '#dc2626', '#991b1b')}<td class="kpi-spacer" width="8"></td>
      ${kpi(stats.tier3to4, '0–4 Days', '#f1f5f9', '#334155', '#334155')}<td class="kpi-spacer" width="8"></td>
      ${kpi(stats.tier5to6, '5–6 Days (Overdue)', '#fef3c7', '#d97706', '#92400e')}<td class="kpi-spacer" width="8"></td>
      ${kpi(stats.tier7plus, '7+ Days (Critical)', '#fee2e2', '#991b1b', '#7f1d1d')}
    </tr></table>
  </td></tr>
  <tr><td class="content-padding" style="background:#fff;padding:0 24px 20px;${side}">
    <div style="font-size:13px;font-weight:700;color:#1e293b;padding:12px 0 10px;border-bottom:2px solid #e5e7eb;margin-bottom:12px;">📋 Lost Lead Details${leads.length ? ` (Previewing Top ${shown.length})` : ''}</div>
    ${leads.length ? `
    <div class="desktop-table-wrap" style="overflow-x:auto;">
      <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;min-width:560px;">
        <thead><tr style="background:#1e2a4a;"><th style="${th}">S.No</th><th style="${th}">Client Details</th><th style="${th}">Enquiry ID</th><th style="${th}">Dialer Sent Lead ID</th><th style="${th}">Company</th><th style="${th}">Source</th><th style="${th}">Sent Date</th><th style="${th}">Days Pending</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
    <div class="mobile-cards-wrap" style="display:none;">${cards}</div>` : '<div style="padding:16px;text-align:center;color:#166534;font-size:13px;font-weight:600;">✅ No Critical Lost leads.</div>'}
    ${hidden > 0 ? `<div style="margin-top:10px;padding:10px 12px;background:#f1f5f9;border-radius:6px;font-size:12px;line-height:1.4;color:#475569;text-align:center;font-weight:600;">... and <strong>${hidden}</strong> more lost leads. Download the complete Excel file below for all ${leads.length} records.</div>` : ''}
  </td></tr>
  <tr><td class="content-padding" style="background:#fffbeb;border:1px solid #fcd34d;${side}padding:18px 24px 24px;">
    <div style="font-size:13px;font-weight:700;color:#92400e;">🎯 Action Required</div>
    <ul style="font-size:12px;color:#78350f;margin:8px 0 18px;padding-left:18px;line-height:1.7;">
      <li>Download the full Excel report to review every lost lead, its last outcome and the reason it is pending.</li>
      <li>Call 7+ day leads first, then 5–6 day and 0–4 day leads; close each call with a final disposition.</li>
      <li>"No Log" means the lead reached DialShree but was never called — please check it was queued.</li>
    </ul>
    <div style="text-align:center;">
      ${downloadUrl
        ? `<a href="${esc(downloadUrl)}" target="_blank" rel="noopener noreferrer" class="download-btn" style="display:inline-block;background:#1e3a8a;color:#ffffff;text-decoration:none;font-size:12px;font-weight:700;padding:13px 24px;border-radius:8px;text-transform:uppercase;letter-spacing:0.8px;box-shadow:0 4px 10px rgba(30,58,138,0.25);">📥 Download Excel Report (All Data) &rarr;</a>
      <div style="font-size:10.5px;color:#92400e;margin-top:8px;">Link valid for 7 days. The same file is attached to this email.</div>`
        : `<a href="${esc(appUrl)}/dialShree/lead-lost" target="_blank" rel="noopener noreferrer" class="download-btn" style="display:inline-block;background:#1e3a8a;color:#ffffff;text-decoration:none;font-size:12px;font-weight:700;padding:13px 24px;border-radius:8px;">Open DialShree Lead Lost page &rarr;</a>`}
    </div>
  </td></tr>
  <tr><td style="background:#fff;${side}"><!--email-closing--></td></tr>
  <tr><td class="content-padding" style="background:#1e2a4a;padding:18px 24px;text-align:center;">
    <div style="font-size:11px;color:rgba(255,255,255,0.65);">This is an automated alert from the Kairali CRM system.</div>
    <div style="font-size:11px;color:rgba(255,255,255,0.45);margin-top:3px;">Reconciled against DialShree call logs (final disposition of the latest call). Leads sent in the last ${WINDOW_DAYS} days.</div>
  </td></tr>
</table></td></tr></table>
</body></html>`
}

function esc(s: string): string {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))
}
