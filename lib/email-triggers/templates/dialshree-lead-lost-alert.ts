/**
 * DialShree Lead Lost Alert — sent to the dialer team.
 * Body: KPI summary + the most urgent unresolved leads with the reason each is pending.
 * Attachment: Excel with every unresolved (Retry Pending / Critical Lost) lead, same columns
 * as the page's download plus Reason.
 * Uses the exact reconciliation the /dialShree/lead-lost page uses.
 */
import ExcelJS from 'exceljs'
import { reconcileDialShree, toPublicLead, addDaysIso, MONTH_LONG, type PublicLead } from '@/lib/dialshree-lead-lost'
import { leadReason, fmtDateTime } from '@/lib/dialshree-lead-reason'

export interface DialShreeLostAlertData {
  windowLabel: string
  reportDate: string
  totals: { sent: number; found: number; retryPending: number; criticalLost: number }
  /** Unresolved leads, Critical Lost first, then oldest first. */
  leads: PublicLead[]
}

/** Window = 1st of the report date's month → report date (inclusive), IST. */
export async function loadDialShreeLostAlertData(reportDate: string): Promise<DialShreeLostAlertData> {
  const pool = await (await import('@/lib/db')).getPool()
  const startIso = reportDate.slice(0, 8) + '01'
  const r = await reconcileDialShree(pool, startIso, addDaysIso(reportDate, 1), reportDate)
  const leads = r.leads
    .filter(l => l.verdict.status === 'LOST')
    .map(toPublicLead)
    .sort((a, b) => Number(b.retryStage === 'CRITICAL_LOST') - Number(a.retryStage === 'CRITICAL_LOST') || b.daysPending - a.daysPending)
  const [y, m, d] = reportDate.split('-')
  return {
    windowLabel: `1–${Number(d)} ${MONTH_LONG[Number(m) - 1]} ${y}`,
    reportDate,
    totals: { sent: r.totals.sent, found: r.totals.found, retryPending: r.totals.retryPending, criticalLost: r.totals.criticalLost },
    leads,
  }
}

const COLUMNS = ['Lead ID', 'Client Name', 'Mobile', 'Company', 'Data Source', 'Sent Date', 'No. of Days', 'Status', 'Call Count', 'Outcome', 'Call Status', 'Reason']
const statusLabel = (l: PublicLead) => (l.retryStage === 'CRITICAL_LOST' ? 'CRITICAL LOST' : 'RETRY PENDING')

export function dialShreeLostExcelFilename(data: DialShreeLostAlertData) {
  return `DialShree-Lead-Lost-${data.reportDate}.xlsx`
}

export async function buildDialShreeLostExcel(data: DialShreeLostAlertData): Promise<Buffer> {
  const wb = new ExcelJS.Workbook()
  wb.creator = 'Kairali CRM'
  const sheet = wb.addWorksheet('Pending Leads', { views: [{ state: 'frozen', ySplit: 1 }] })
  sheet.columns = COLUMNS.map(h => ({ header: h, width: h === 'Reason' ? 90 : h === 'Client Name' || h === 'Outcome' ? 26 : 16 }))
  sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } }
  sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } }
  data.leads.forEach(l => sheet.addRow([
    l.id, l.name_of_client, l.mobile, l.company, l.data_source, fmtDateTime(l.sent_date), l.daysPending,
    statusLabel(l), l.callCount, l.deciding?.outcome || '', l.deciding?.call_status || '', leadReason(l),
  ]))
  sheet.getColumn(COLUMNS.length).alignment = { wrapText: true, vertical: 'top' }
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: COLUMNS.length } }
  return Buffer.from(await wb.xlsx.writeBuffer())
}

export function buildDialShreeLostAlertEmail(data: DialShreeLostAlertData, appUrl: string, maxDisplay = 15): string {
  const { totals, leads } = data
  const shown = leads.slice(0, maxDisplay)
  const hidden = leads.length - shown.length
  const td = 'padding:9px 10px;font-size:12px;color:#374151;border-bottom:1px solid #e5e7eb;vertical-align:top;'
  const th = 'padding:9px 10px;font-size:10px;color:rgba(255,255,255,0.85);font-weight:700;text-align:left;text-transform:uppercase;letter-spacing:0.5px;'
  const rows = shown.map((l, i) => {
    const critical = l.retryStage === 'CRITICAL_LOST'
    return `<tr style="background:${i % 2 ? '#f8faff' : '#fff'};">
      <td style="${td}">${i + 1}</td>
      <td style="${td}"><strong>${esc(l.name_of_client || '—')}</strong><br><span style="color:#64748b;font-size:11px;">${esc(l.mobile || '—')}</span><br><span style="color:#64748b;font-size:11px;font-family:monospace;">${esc(l.id)}</span></td>
      <td style="${td}white-space:nowrap;">${esc(l.company)}<br><span style="color:#64748b;font-size:11px;">${esc(fmtDateTime(l.sent_date))}</span></td>
      <td style="${td}white-space:nowrap;"><span style="font-size:11px;font-weight:700;padding:2px 8px;border-radius:12px;background:${critical ? '#fee2e2' : '#fef3c7'};color:${critical ? '#991b1b' : '#92400e'};">${statusLabel(l)}</span><br><span style="color:#64748b;font-size:11px;">${l.daysPending}d · ${l.callCount} call${l.callCount === 1 ? '' : 's'}</span></td>
      <td style="${td}font-size:11.5px;line-height:1.5;">${esc(leadReason(l))}</td>
    </tr>`
  }).join('')
  const kpi = (value: number, label: string, bg: string, color: string) =>
    `<td width="25%" style="text-align:center;padding:12px 6px;background:${bg};border-radius:8px;"><div style="font-size:26px;font-weight:800;color:${color};line-height:1.1;">${value}</div><div style="font-size:10px;font-weight:700;color:${color};text-transform:uppercase;letter-spacing:0.5px;margin-top:4px;">${label}</div></td>`
  const now = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })

  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>DialShree Lead Lost Alert</title></head>
<body style="margin:0;padding:0;background:#f0f4ff;font-family:Arial,Helvetica,sans-serif;">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#f0f4ff;padding:24px 8px;"><tr><td align="center">
<table width="760" cellpadding="0" cellspacing="0" style="max-width:760px;width:100%;border-radius:16px;overflow:hidden;box-shadow:0 4px 20px rgba(0,0,0,0.06);">
  <tr><td style="background:linear-gradient(135deg,#1e1b4b 0%,#4f46e5 100%);padding:24px 28px;text-align:center;">
    <div style="font-size:20px;font-weight:800;color:#fff;">📞 DialShree Lead Lost Alert</div>
    <div style="font-size:12px;color:rgba(255,255,255,0.85);margin-top:4px;">Leads sent ${esc(data.windowLabel)} · Generated ${now} IST</div>
  </td></tr>
  <tr><td style="background:#fff;"><!--email-intro--></td></tr>
  <tr><td style="background:#fff;padding:16px 24px;">
    <table width="100%" cellpadding="0" cellspacing="6"><tr>
      ${kpi(totals.sent, 'Sent', '#eef2ff', '#3730a3')}
      ${kpi(totals.found, 'Received', '#dcfce7', '#166534')}
      ${kpi(totals.retryPending, 'Retry Pending', '#fef3c7', '#92400e')}
      ${kpi(totals.criticalLost, 'Critical Lost (72h+)', '#fee2e2', '#991b1b')}
    </tr></table>
    <div style="font-size:11.5px;color:#64748b;margin-top:8px;line-height:1.5;">A lead is <strong>Received</strong> when its latest call has a final disposition. Otherwise it stays <strong>Retry Pending</strong>, and becomes <strong>Critical Lost</strong> once 72 hours have passed since it was sent. Critical Lost is part of Retry Pending.</div>
  </td></tr>
  <tr><td style="background:#fff;padding:0 24px 20px;">
    <div style="font-size:13px;font-weight:700;color:#1e293b;padding:12px 0 10px;border-bottom:2px solid #e5e7eb;margin-bottom:10px;">📋 Pending leads and why${leads.length ? ` (top ${shown.length} of ${leads.length})` : ''}</div>
    ${leads.length ? `<div style="overflow-x:auto;"><table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;min-width:600px;">
      <thead><tr style="background:#1e2a4a;"><th style="${th}">#</th><th style="${th}">Client / Lead ID</th><th style="${th}">Company / Sent</th><th style="${th}">Status</th><th style="${th}">Reason</th></tr></thead>
      <tbody>${rows}</tbody></table></div>` : '<div style="padding:16px;text-align:center;color:#166534;font-size:13px;font-weight:600;">✅ No pending leads — every lead sent in this period has a final outcome.</div>'}
    ${hidden > 0 ? `<div style="margin-top:10px;padding:10px 12px;background:#f1f5f9;border-radius:6px;font-size:12px;color:#475569;text-align:center;font-weight:600;">… and <strong>${hidden}</strong> more. The attached Excel has all ${leads.length} pending leads with their reasons.</div>` : ''}
  </td></tr>
  <tr><td style="background:#fffbeb;border-top:1px solid #fcd34d;padding:16px 24px 20px;">
    <div style="font-size:13px;font-weight:700;color:#92400e;">🎯 Action required (dialer team)</div>
    <ul style="font-size:12px;color:#78350f;margin:8px 0 14px;padding-left:18px;line-height:1.7;">
      <li>Call every <strong>Critical Lost</strong> lead first, then Retry Pending.</li>
      <li>Close each call with a final disposition (Converted, Not Interested, Cold, Transfer to …) so the lead counts as Received.</li>
      <li>"No call log received" means the lead reached DialShree but was never called — please check it was queued.</li>
    </ul>
    <div style="text-align:center;"><a href="${esc(appUrl)}/dialShree/lead-lost" target="_blank" rel="noopener noreferrer" style="display:inline-block;background:#4f46e5;color:#fff;text-decoration:none;font-size:12px;font-weight:700;padding:12px 22px;border-radius:8px;">Open DialShree Lead Lost page →</a></div>
  </td></tr>
  <tr><td style="background:#fff;"><!--email-closing--></td></tr>
  <tr><td style="background:#1e2a4a;padding:16px 24px;text-align:center;font-size:11px;color:rgba(255,255,255,0.65);">Automated alert from Kairali CRM · Full list attached as Excel</td></tr>
</table></td></tr></table>
</body></html>`
}

function esc(s: string): string {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))
}
