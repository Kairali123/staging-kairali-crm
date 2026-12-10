/**
 * Lead Lost Monitor — Daily Actual Lost Alert Email Template
 *
 * Sent automatically (1 email per date, never duplicated) whenever Actual Lost > 0
 * (Gap 2: Medium → Buffer unexplained lost + Gap 3: Buffer → CRM lost).
 * Lists every affected Company & Source and the lost lead details so the team
 * can jump straight into Lead Lost Monitor and fix the broken sync/trigger.
 */

function esc(s: string | null | undefined): string {
  return String(s ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] || c)
  )
}

export interface LeadLostAffectedSource {
  company: string
  source: string
  direct: number
  medium: number
  buffer: number
  crm: number
  gap2: number
  gap3: number
  actualLost: number
}

export interface LeadLostRecordItem {
  id: string
  name: string
  phone: string
  email: string
  company: string
  source: string
  date: string
  gapStage: 'Gap 2: Medium → Buffer' | 'Gap 3: Buffer → CRM'
  status: string
  reason: string
}

export interface LeadLostActualSummary {
  date: string
  companyScope: string
  totalActualLost: number
  totalGap2: number
  totalGap3: number
  affectedSources: LeadLostAffectedSource[]
  lostLeads: LeadLostRecordItem[]
  sourcesSummary: string
  shortSources: string
  isSample?: boolean
}

function formatDisplayDate(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate
  const d = new Date(`${isoDate}T00:00:00Z`)
  if (Number.isNaN(d.getTime())) return isoDate
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(d)
}

function formatIstNow(): string {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(new Date())
}

export function getSampleLeadLostActualSummary(
  date: string,
  companyScope = 'All companies'
): LeadLostActualSummary {
  const affectedSources: LeadLostAffectedSource[] = [
    {
      company: 'Kairali Ayurvedic Product',
      source: 'IVR',
      direct: 24,
      medium: 24,
      buffer: 18,
      crm: 18,
      gap2: 3,
      gap3: 0,
      actualLost: 3,
    },
  ]
  const lostLeads: LeadLostRecordItem[] = [
    {
      id: 'fea89aa9-d797-4807-b592-3ae619308f02',
      name: 'Unnamed lead',
      phone: '7561817213',
      email: '',
      company: 'Kairali Ayurvedic Product',
      source: 'IVR',
      date,
      gapStage: 'Gap 2: Medium → Buffer',
      status: "No Duplicate — It's Lost",
      reason: 'No earlier forwarded lead matched by Enquiry ID, Mobile Number or Email ID within 24 hours.',
    },
    {
      id: 'fa96525c-c644-45c3-ae79-a4078c419183',
      name: 'Unnamed lead',
      phone: '9537937824',
      email: '',
      company: 'Kairali Ayurvedic Product',
      source: 'IVR',
      date,
      gapStage: 'Gap 2: Medium → Buffer',
      status: "No Duplicate — It's Lost",
      reason: 'No earlier forwarded lead matched by Enquiry ID, Mobile Number or Email ID within 24 hours.',
    },
    {
      id: '1e4d65e3-3acd-4710-8d4d-4be745d495e8',
      name: 'Unnamed lead',
      phone: '8400990035',
      email: '',
      company: 'Kairali Ayurvedic Product',
      source: 'IVR',
      date,
      gapStage: 'Gap 2: Medium → Buffer',
      status: "No Duplicate — It's Lost",
      reason: 'No earlier forwarded lead matched by Enquiry ID, Mobile Number or Email ID within 24 hours.',
    },
  ]
  return {
    date,
    companyScope,
    totalActualLost: 3,
    totalGap2: 3,
    totalGap3: 0,
    affectedSources,
    lostLeads,
    sourcesSummary: 'Kairali Ayurvedic Product - IVR: 3 (Gap2: 3, Gap3: 0)',
    shortSources: 'Kairali Ayurvedic Product - IVR (3)',
    isSample: true,
  }
}

export function buildLeadLostActualSubject(
  subjectTemplate: string,
  summary: LeadLostActualSummary,
  companyScope: string
): string {
  const shortSources =
    summary.shortSources.length > 110
      ? `${summary.shortSources.slice(0, 107)}...`
      : summary.shortSources || 'No sources'
  const fallback = '[Lead Lost Alert] {{report_date}} — {{actual_lost_count}} Actual Lost ({{lost_sources}})'
  const rendered = (subjectTemplate || fallback)
    .replaceAll('{{report_date}}', summary.date)
    .replaceAll('{{company_name}}', companyScope || summary.companyScope || 'All companies')
    .replaceAll('{{actual_lost_count}}', String(summary.totalActualLost))
    .replaceAll('{{lost_sources}}', shortSources)
    .replace(/[\r\n]+/g, ' ')
    .trim()
  return rendered.length > 240 ? `${rendered.slice(0, 237)}...` : rendered
}

export function buildLeadLostActualAlertEmail(
  summary: LeadLostActualSummary,
  appUrl: string,
  opts?: { includeDetails?: boolean; maxDisplayLeads?: number }
): string {
  const includeDetails = opts?.includeDetails !== false
  const maxDisplayLeads = opts?.maxDisplayLeads ?? 25
  const cleanAppUrl = (appUrl || 'https://staging-kairali-crm.vercel.app').replace(/\/+$/, '')
  const monitorUrl = `${cleanAppUrl}/lead-lost-monitor?date=${encodeURIComponent(summary.date)}`
  const displayDate = formatDisplayDate(summary.date)
  const generatedAt = formatIstNow()

  const hasLoss = summary.totalActualLost > 0
  const shownLeads = summary.lostLeads.slice(0, maxDisplayLeads)
  const hiddenLeads = Math.max(0, summary.lostLeads.length - shownLeads.length)

  const th =
    'padding:9px 10px;font-size:10px;color:rgba(255,255,255,0.9);font-weight:700;text-align:left;text-transform:uppercase;letter-spacing:0.5px;white-space:nowrap;'
  const thRight =
    'padding:9px 10px;font-size:10px;color:rgba(255,255,255,0.9);font-weight:700;text-align:right;text-transform:uppercase;letter-spacing:0.5px;white-space:nowrap;'

  const sourceRows = summary.affectedSources
    .map(
      (s, idx) => `
      <tr style="background:${idx % 2 === 0 ? '#ffffff' : '#fef8f8'};">
        <td style="padding:10px;font-size:12px;color:#475569;border-bottom:1px solid #e2e8f0;">${idx + 1}</td>
        <td style="padding:10px;font-size:12px;font-weight:700;color:#0f172a;border-bottom:1px solid #e2e8f0;">${esc(s.company)}</td>
        <td style="padding:10px;font-size:12px;font-weight:700;color:#991b1b;border-bottom:1px solid #e2e8f0;">
          <span style="display:inline-block;background:#fee2e2;color:#991b1b;padding:3px 8px;border-radius:6px;font-size:11px;font-weight:700;">${esc(s.source)}</span>
        </td>
        <td style="padding:10px;font-size:12px;font-weight:700;color:${s.gap2 > 0 ? '#dc2626' : '#64748b'};text-align:right;border-bottom:1px solid #e2e8f0;">${s.gap2}</td>
        <td style="padding:10px;font-size:12px;font-weight:700;color:${s.gap3 > 0 ? '#dc2626' : '#64748b'};text-align:right;border-bottom:1px solid #e2e8f0;">${s.gap3}</td>
        <td style="padding:10px;font-size:13px;font-weight:800;color:#b91c1c;text-align:right;border-bottom:1px solid #e2e8f0;">${s.actualLost}</td>
        <td style="padding:10px;font-size:11px;color:#64748b;text-align:right;border-bottom:1px solid #e2e8f0;white-space:nowrap;">${s.direct} / ${s.buffer} / ${s.crm}</td>
      </tr>`
    )
    .join('')

  const leadRowsDesktop = shownLeads
    .map(
      (lead, idx) => `
      <tr style="background:${idx % 2 === 0 ? '#ffffff' : '#f8fafc'};">
        <td style="padding:9px 10px;font-size:11px;color:#64748b;border-bottom:1px solid #e2e8f0;">${idx + 1}</td>
        <td style="padding:9px 10px;font-size:11px;font-family:monospace;color:#0f172a;border-bottom:1px solid #e2e8f0;word-break:break-all;">${esc(lead.id || '—')}</td>
        <td style="padding:9px 10px;font-size:12px;color:#1e293b;border-bottom:1px solid #e2e8f0;">
          <strong>${esc(lead.name || 'Unnamed lead')}</strong><br>
          <span style="color:#475569;font-size:11px;">${esc(lead.phone || '—')}</span>${
            lead.email
              ? `<br><span style="color:#64748b;font-size:10.5px;">${esc(lead.email)}</span>`
              : ''
          }
        </td>
        <td style="padding:9px 10px;font-size:11.5px;color:#334155;border-bottom:1px solid #e2e8f0;">
          <strong>${esc(lead.company)}</strong><br>
          <span style="color:#991b1b;font-weight:700;">${esc(lead.source)}</span>
        </td>
        <td style="padding:9px 10px;font-size:11px;color:#991b1b;font-weight:700;border-bottom:1px solid #e2e8f0;white-space:nowrap;">${esc(lead.gapStage)}</td>
        <td style="padding:9px 10px;font-size:11px;color:#475569;border-bottom:1px solid #e2e8f0;">
          <span style="display:inline-block;background:#fee2e2;color:#991b1b;font-weight:700;padding:2px 6px;border-radius:4px;font-size:10.5px;">${esc(lead.status || "No Duplicate — It's Lost")}</span>
          ${lead.reason ? `<div style="margin-top:3px;font-size:10.5px;color:#64748b;line-height:1.4;">${esc(lead.reason)}</div>` : ''}
        </td>
      </tr>`
    )
    .join('')

  const leadCardsMobile = shownLeads
    .map(
      (lead, idx) => `
      <div style="background:#ffffff;border:1px solid #fecaca;border-left:4px solid #dc2626;border-radius:8px;padding:12px;margin-bottom:10px;text-align:left;">
        <div style="font-size:11px;font-weight:700;color:#64748b;margin-bottom:4px;">#${idx + 1} &bull; <code style="color:#0f172a;word-break:break-all;">${esc(lead.id || '—')}</code></div>
        <div style="font-size:13px;font-weight:700;color:#0f172a;margin-bottom:2px;">${esc(lead.name || 'Unnamed lead')} &bull; ${esc(lead.phone || '—')}</div>
        <div style="font-size:11.5px;color:#991b1b;font-weight:700;margin-bottom:4px;">${esc(lead.company)} · ${esc(lead.source)} (${esc(lead.gapStage)})</div>
        <div style="font-size:11px;color:#64748b;line-height:1.45;">${esc(lead.status)}${lead.reason ? ` — ${esc(lead.reason)}` : ''}</div>
      </div>`
    )
    .join('')

  const kpi = (value: number, label: string, bg: string, color: string, sub: string) =>
    `<td class="kpi-box" width="25%" style="text-align:center;padding:12px 6px;background:${bg};border-radius:8px;"><div style="font-size:26px;font-weight:800;color:${color};line-height:1.1;">${value}</div><div style="font-size:10px;font-weight:700;color:${sub};text-transform:uppercase;letter-spacing:0.5px;margin-top:4px;">${label}</div></td>`

  const borderSide = hasLoss
    ? 'border-left:4px solid #dc2626;border-right:4px solid #dc2626;'
    : 'border-left:4px solid #16a34a;border-right:4px solid #16a34a;'

  const headerGradient = hasLoss
    ? 'linear-gradient(135deg,#7f1d1d 0%,#dc2626 100%)'
    : 'linear-gradient(135deg,#065f46 0%,#16a34a 100%)'

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Lead Lost Monitor — Actual Lost Alert (${esc(summary.date)})</title>
  <style>
    body { margin:0; padding:0; background:#f1f5f9; font-family:Arial,Helvetica,sans-serif; -webkit-text-size-adjust:100%; }
    table { border-collapse:collapse; }
    @media only screen and (max-width: 620px) {
      .container-table { width:100% !important; border-radius:0 !important; }
      .content-padding { padding-left:14px !important; padding-right:14px !important; }
      .kpi-box { display:block !important; width:100% !important; box-sizing:border-box !important; margin-bottom:8px !important; }
      .kpi-spacer { display:none !important; }
      .desktop-table-wrap { display:none !important; }
      .mobile-cards-wrap { display:block !important; }
      .cta-btn { display:block !important; width:100% !important; box-sizing:border-box !important; text-align:center !important; }
    }
    @media only screen and (min-width: 621px) {
      .mobile-cards-wrap { display:none !important; }
    }
  </style>
</head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:24px 8px;">
    <tr>
      <td align="center">
        <table width="740" cellpadding="0" cellspacing="0" class="container-table" style="max-width:740px;width:100%;box-shadow:0 6px 24px rgba(15,23,42,0.08);border-radius:14px;overflow:hidden;">

          <!-- Header -->
          <tr>
            <td style="background:${headerGradient};padding:24px 28px;text-align:center;">
              ${
                summary.isSample
                  ? `<div style="display:inline-block;background:rgba(255,255,255,0.2);color:#ffffff;font-size:10px;font-weight:700;letter-spacing:1px;text-transform:uppercase;padding:4px 10px;border-radius:12px;margin-bottom:8px;">Template Preview · Sample Data</div>`
                  : ''
              }
              <div style="font-size:26px;margin-bottom:4px;">${hasLoss ? '🚨' : '✅'}</div>
              <div style="font-size:20px;font-weight:800;color:#ffffff;letter-spacing:-0.3px;">Lead Lost Monitor — Daily Actual Lost Alert</div>
              <div style="font-size:13px;color:rgba(255,255,255,0.92);margin-top:6px;font-weight:600;">
                Date: ${esc(displayDate)} (${esc(summary.date)}) &nbsp;&bull;&nbsp; Scope: ${esc(summary.companyScope)}
              </div>
              <div style="font-size:11px;color:rgba(255,255,255,0.78);margin-top:4px;">Generated: ${esc(generatedAt)} IST</div>
            </td>
          </tr>

          <!-- Optional Opening Message -->
          <tr>
            <td style="background:#ffffff;${borderSide}"><!--email-intro--></td>
          </tr>

          <!-- Alert Banner -->
          <tr>
            <td class="content-padding" style="background:${hasLoss ? '#fef2f2' : '#f0fdf4'};${borderSide}padding:14px 24px;font-size:13px;line-height:1.55;color:${hasLoss ? '#991b1b' : '#166534'};font-weight:700;">
              ${
                hasLoss
                  ? `⚠️ On <strong>${esc(displayDate)} (${esc(summary.date)})</strong>, <strong>${summary.totalActualLost} Actual Lost</strong> lead${summary.totalActualLost === 1 ? '' : 's'} detected across <strong>${summary.affectedSources.length} source${summary.affectedSources.length === 1 ? '' : 's'}</strong>: ${esc(summary.shortSources)}.`
                  : `✅ No Actual Lost leads detected on <strong>${esc(displayDate)} (${esc(summary.date)})</strong>. All leads are reconciled across Medium → Buffer → CRM.`
              }
            </td>
          </tr>

          <!-- KPI Summary -->
          <tr>
            <td class="content-padding" style="background:#ffffff;padding:16px 24px;${borderSide}">
              <table width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  ${kpi(summary.totalActualLost, 'Total Actual Lost', '#fef2f2', '#dc2626', '#991b1b')}
                  <td class="kpi-spacer" width="8"></td>
                  ${kpi(summary.totalGap2, 'Gap 2 (Med → Buf)', '#fff7ed', '#ea580c', '#9a3412')}
                  <td class="kpi-spacer" width="8"></td>
                  ${kpi(summary.totalGap3, 'Gap 3 (Buf → CRM)', '#fef3c7', '#d97706', '#92400e')}
                  <td class="kpi-spacer" width="8"></td>
                  ${kpi(summary.affectedSources.length, 'Affected Sources', '#f1f5f9', '#1e293b', '#475569')}
                </tr>
              </table>
            </td>
          </tr>

          <!-- Source-wise Breakdown -->
          <tr>
            <td class="content-padding" style="background:#ffffff;padding:4px 24px 20px;${borderSide}">
              <div style="font-size:13px;font-weight:800;color:#0f172a;padding:12px 0 10px;border-bottom:2px solid #e2e8f0;margin-bottom:12px;">
                📡 Source-wise Actual Lost Breakdown — ${esc(displayDate)}
              </div>
              ${
                summary.affectedSources.length > 0
                  ? `<div style="overflow-x:auto;">
                      <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;min-width:520px;">
                        <thead>
                          <tr style="background:#1e293b;">
                            <th style="${th}">#</th>
                            <th style="${th}">Company</th>
                            <th style="${th}">Source</th>
                            <th style="${thRight}">Gap 2</th>
                            <th style="${thRight}">Gap 3</th>
                            <th style="${thRight}">Actual Lost</th>
                            <th style="${thRight}">Dir / Buf / CRM</th>
                          </tr>
                        </thead>
                        <tbody>${sourceRows}</tbody>
                      </table>
                    </div>`
                  : `<div style="padding:16px;text-align:center;color:#166534;font-size:13px;font-weight:600;background:#f0fdf4;border-radius:8px;">All sources reconciled with 0 Actual Lost on ${esc(summary.date)}.</div>`
              }
            </td>
          </tr>

          ${
            includeDetails && shownLeads.length > 0
              ? `<!-- Individual Lost Leads -->
          <tr>
            <td class="content-padding" style="background:#ffffff;padding:0 24px 20px;${borderSide}">
              <div style="font-size:13px;font-weight:800;color:#0f172a;padding:12px 0 10px;border-bottom:2px solid #e2e8f0;margin-bottom:12px;">
                📋 Actual Lost Lead Details (${shownLeads.length} of ${summary.lostLeads.length} shown)
              </div>
              <div class="desktop-table-wrap" style="overflow-x:auto;">
                <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;min-width:580px;">
                  <thead>
                    <tr style="background:#7f1d1d;">
                      <th style="${th}">#</th>
                      <th style="${th}">Lead ID</th>
                      <th style="${th}">Name / Contact</th>
                      <th style="${th}">Company &amp; Source</th>
                      <th style="${th}">Gap Stage</th>
                      <th style="${th}">Actual Status / Reason</th>
                    </tr>
                  </thead>
                  <tbody>${leadRowsDesktop}</tbody>
                </table>
              </div>
              <div class="mobile-cards-wrap" style="display:none;">
                ${leadCardsMobile}
              </div>
              ${
                hiddenLeads > 0
                  ? `<div style="margin-top:10px;padding:10px 12px;background:#f1f5f9;border-radius:6px;font-size:12px;color:#475569;text-align:center;font-weight:600;">... and <strong>${hiddenLeads}</strong> more Actual Lost lead${hiddenLeads === 1 ? '' : 's'}. Open Lead Lost Monitor below to audit and export all records.</div>`
                  : ''
              }
            </td>
          </tr>`
              : ''
          }

          <!-- Action Required & Direct Monitor Link -->
          <tr>
            <td class="content-padding" style="background:#fffbeb;border-top:1px solid #fde68a;${borderSide}padding:18px 24px 22px;">
              <div style="font-size:13px;font-weight:800;color:#92400e;">🎯 Action Required</div>
              <ul style="font-size:12px;color:#78350f;margin:8px 0 16px;padding-left:18px;line-height:1.7;">
                <li>Open <strong>Lead Lost Monitor</strong> for <strong>${esc(summary.date)}</strong> and audit the affected source(s) listed above.</li>
                <li>Inspect the failed <strong>Gap 2 (Medium → Buffer)</strong> or <strong>Gap 3 (Buffer → CRM)</strong> leads, check Apps Script / webhook / sheet transfer triggers, and fix the sync.</li>
                <li>Re-push missed Lead IDs into Buffer/CRM and verify the Actual Lost count drops to <strong>0</strong>.</li>
              </ul>
              <div style="text-align:center;">
                <a href="${esc(monitorUrl)}" target="_blank" rel="noopener noreferrer" class="cta-btn" style="display:inline-block;background:#b91c1c;color:#ffffff;text-decoration:none;font-size:12px;font-weight:700;padding:12px 24px;border-radius:8px;letter-spacing:0.4px;box-shadow:0 4px 12px rgba(185,28,28,0.25);">
                  Open Lead Lost Monitor (${esc(summary.date)}) &rarr;
                </a>
              </div>
            </td>
          </tr>

          <!-- Optional Closing Message -->
          <tr>
            <td style="background:#ffffff;${borderSide}"><!--email-closing--></td>
          </tr>

          <!-- Footer -->
          <tr>
            <td class="content-padding" style="background:#0f172a;padding:16px 24px;text-align:center;">
              <div style="font-size:11px;color:rgba(255,255,255,0.75);">Automated Lead Lost Monitor Alert · Kairali CRM</div>
              <div style="font-size:10.5px;color:rgba(255,255,255,0.5);margin-top:3px;">1 email per date with Actual Lost &gt; 0 (deduplicated per date). Manage in Settings → Automation → Email Triggers.</div>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`.trim()
}
