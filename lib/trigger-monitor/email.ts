import { type MonitorState } from './model'
import { fnDashboard, type FnRow } from './fns'

// "Daily Trigger Health & Failure Alert" email. Table layout and inline styles only, so it renders the same in
// Gmail, Outlook and mobile clients. Problems first: each one with its likely cause, first step and direct links.
const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))
const ist = (s?: string) => (s ? new Date(s).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—')
const MAX_CARDS = 15
const FONT = "font-family:Arial,Helvetica,sans-serif;"

function button(href: string | null, label: string, primary = false) {
  if (!href) return ''
  const style = primary ? 'background:#4f46e5;color:#ffffff;border:1px solid #4f46e5;' : 'background:#ffffff;color:#3730a3;border:1px solid #c7d2fe;'
  return `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer" style="${style}display:inline-block;margin:4px 6px 0 0;padding:7px 12px;border-radius:6px;font-size:12px;font-weight:700;text-decoration:none;${FONT}">${esc(label)}</a>`
}
const pill = (text: string, bg: string, fg: string) => `<span style="display:inline-block;white-space:nowrap;margin:0 2px 2px 0;padding:2px 8px;border-radius:10px;background:${bg};color:${fg};font-size:11px;font-weight:700;${FONT}">${esc(text)}</span>`

function card(r: FnRow, origin: string) {
  const failed = r.status === 'Failed', edge = failed ? '#dc2626' : '#ea580c'
  const statusPill = failed ? pill(r.consecutiveFailures > 1 ? `Failed · ${r.consecutiveFailures} in a row` : 'Failed', '#fee2e2', '#991b1b') : pill('Stopped running?', '#ffedd5', '#9a3412')
  const issue = r.issue && r.issue.status !== 'Resolved' && r.issue.status !== 'Ignored' ? ` ${pill(`Issue: ${r.issue.status}`, '#e0e7ff', '#3730a3')} ${pill(`${r.issue.priority} priority`, r.issue.priority === 'High' ? '#dc2626' : '#f1f5f9', r.issue.priority === 'High' ? '#ffffff' : '#334155')}` : ''
  const fact = (label: string, value: string) => `<td class="stack" style="padding:4px 12px 4px 0;vertical-align:top;${FONT}"><div style="font-size:10px;color:#64748b;text-transform:uppercase;letter-spacing:0.4px;">${esc(label)}</div><div style="font-size:12.5px;color:#0f172a;font-weight:600;">${esc(value)}</div></td>`
  const facts = failed
    ? fact('Last failure', ist(r.lastFailureAt)) + fact('Last success', ist(r.lastSuccessAt)) + fact('Last 24h', `${r.ok24} passed / ${r.fail24} failed`)
    : fact('Last run', ist(r.lastRunAt)) + fact('Usually every', r.intervalMs ? `${Math.round(r.intervalMs / 60000)} min` : '—') + fact('Last 24h', `${r.ok24} passed / ${r.fail24} failed`)
  const error = r.lastError ? `<tr><td style="padding:10px 12px;background:#fef2f2;border-radius:6px;${FONT}"><div style="font-size:12px;font-weight:700;color:#991b1b;">❌ Error from Google</div><div style="font-family:Consolas,Menlo,monospace;font-size:12px;color:#7f1d1d;margin-top:2px;line-height:1.5;white-space:pre-wrap;word-break:break-word;">${esc(r.lastError.message)}</div></td></tr><tr><td style="height:8px;line-height:8px;font-size:0;">&nbsp;</td></tr>` : ''
  const cause = r.diagnosis ? `<tr><td style="padding:10px 12px;background:#eef2ff;border-radius:6px;${FONT}"><div style="font-size:12px;font-weight:700;color:#3730a3;">💡 Likely cause</div><div style="font-size:12.5px;color:#1e293b;margin-top:2px;line-height:1.5;">${esc(r.diagnosis.cause)}</div><div style="font-size:12.5px;color:#1e293b;margin-top:6px;line-height:1.5;"><strong>Try first:</strong> ${esc(r.diagnosis.steps[0])}</div></td></tr><tr><td style="height:8px;line-height:8px;font-size:0;">&nbsp;</td></tr>` : ''
  return `<tr><td style="padding:0 0 12px 0;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e2e8f0;border-left:4px solid ${edge};border-radius:8px;background:#ffffff;">
    <tr><td style="padding:14px 16px 6px 16px;${FONT}">
      <div style="font-size:15px;font-weight:700;color:#0f172a;line-height:1.35;word-break:break-word;">${esc(r.projectName)} <span style="color:#94a3b8;">→</span> <span style="font-family:Consolas,Menlo,monospace;">${esc(r.functionName)}</span></div>
      <div style="margin-top:6px;">${statusPill}${issue}${r.slow ? ' ' + pill('Slow', '#fef3c7', '#92400e') : ''}</div>
      <div style="margin-top:6px;font-size:12px;color:#475569;word-break:break-word;">Sheet: <strong>${esc(r.sheetName || 'Not linked')}</strong> · Account: ${esc(r.email)} · Developer: ${esc(r.assignee || 'Unassigned')}</div>
    </td></tr>
    <tr><td style="padding:4px 16px 8px 16px;"><table role="presentation" cellpadding="0" cellspacing="0"><tr>${facts}</tr></table></td></tr>
    <tr><td style="padding:0 16px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${error}${cause}</table></td></tr>
    <tr><td style="padding:0 16px 14px 16px;">${button(r.logsUrl, 'Execution logs (exact error)', true)}${button(r.scriptUrl, 'Open script')}${button(r.sheetUrl, 'Open sheet')}${button(`${origin}/settings/automation/trigger-management?trigger=${encodeURIComponent(r.key)}`, 'View in CRM')}</td></tr>
  </table>
</td></tr>`
}

/** Daily digest: problems first, with project/sheet, likely cause and direct links for the developer. */
export function renderTriggerDigest(state: MonitorState, origin: string, now = Date.now()) {
  const rows = fnDashboard(state, now).rows
  const failing = rows.filter(r => r.status === 'Failed' && !r.snoozed), stopped = rows.filter(r => r.status === 'Missed' && !r.snoozed)
  const attention = [...failing, ...stopped], shown = attention.slice(0, MAX_CARDS)
  const slow = rows.filter(r => r.slow && r.status === 'Healthy' && !r.snoozed), snoozed = rows.filter(r => r.snoozed).length
  const active = rows.filter(r => r.status !== 'Idle').length
  const openIssues = rows.filter(r => r.issue && r.issue.status !== 'Resolved' && r.issue.status !== 'Ignored').length
  const ok = rows.reduce((n, r) => n + r.ok24, 0), fail = rows.reduce((n, r) => n + r.fail24, 0)
  const rate = ok + fail ? `${((ok / (ok + fail)) * 100).toFixed(1)}%` : '—'
  const date = new Date(now).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  const dash = `${origin}/settings/automation/trigger-management`

  const kpi = (value: string | number, label: string, color: string, bg: string) => `<td class="kpi" width="25%" style="padding:4px;" valign="top"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${bg};border-radius:8px;"><tr><td align="center" style="padding:12px 6px;${FONT}"><div style="font-size:24px;font-weight:800;color:${color};line-height:1.1;">${esc(value)}</div><div style="font-size:10.5px;font-weight:700;color:${color};text-transform:uppercase;letter-spacing:0.5px;margin-top:4px;">${esc(label)}</div></td></tr></table></td>`
  const banner = attention.length
    ? `<td style="background:#fef2f2;border-left:4px solid #dc2626;padding:12px 16px;${FONT}font-size:14px;font-weight:700;color:#991b1b;">⚠️ ${attention.length} trigger${attention.length === 1 ? '' : 's'} need${attention.length === 1 ? 's' : ''} attention${failing.length && stopped.length ? ` (${failing.length} failing, ${stopped.length} stopped running)` : ''}.</td>`
    : `<td style="background:#f0fdf4;border-left:4px solid #16a34a;padding:12px 16px;${FONT}font-size:14px;font-weight:700;color:#166534;">✅ All monitored triggers are healthy.</td>`

  const slowList = slow.length ? `<tr><td class="px" style="padding:8px 28px 0 28px;${FONT}"><div style="font-size:14px;font-weight:700;color:#0f172a;margin-bottom:6px;">⏱ Running slow (${slow.length})</div><div style="font-size:12.5px;color:#475569;line-height:1.6;">Close to Google's run-time limit; split the work before they start timing out.<br>${slow.slice(0, 10).map(r => `• ${esc(r.projectName)} → <span style="font-family:Consolas,Menlo,monospace;">${esc(r.functionName)}</span> (${esc(r.email)})`).join('<br>')}${slow.length > 10 ? `<br>… and ${slow.length - 10} more` : ''}</div></td></tr>` : ''

  const th = `padding:8px 10px;font-size:10.5px;color:#475569;text-transform:uppercase;letter-spacing:0.4px;text-align:left;background:#f1f5f9;${FONT}`
  const td = `padding:8px 10px;font-size:12.5px;color:#0f172a;border-top:1px solid #e2e8f0;vertical-align:top;${FONT}`
  const accountRows = state.accounts.map(a => {
    const mine = rows.filter(r => r.email === a.email), bad = attention.filter(r => r.email === a.email).length
    const status = !a.refreshToken ? pill('Not connected', '#f1f5f9', '#475569') : a.syncError ? pill('Sync error', '#fee2e2', '#991b1b') : pill('Connected', '#dcfce7', '#166534')
    return `<tr><td style="${td}word-break:break-word;">${esc(a.email)}${a.syncError ? `<div style="font-size:11.5px;color:#b91c1c;margin-top:2px;word-break:normal;">${esc(a.syncError)}</div>` : ''}</td><td style="${td}">${status}</td><td class="hide-sm" style="${td}" align="center">${mine.filter(r => r.status !== 'Idle').length}</td><td style="${td}color:${bad ? '#b91c1c' : '#0f172a'};font-weight:${bad ? 700 : 400};" align="center">${bad}</td><td class="hide-sm" style="${td}white-space:nowrap;">${esc(ist(a.processSyncedAt))}</td></tr>`
  }).join('')

  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Daily Trigger Health</title>
<style>
  @media only screen and (max-width: 600px) {
    .px { padding-left: 12px !important; padding-right: 12px !important; }
    .kpi { display: inline-block !important; width: 50% !important; box-sizing: border-box !important; }
    .stack { display: block !important; padding-right: 0 !important; }
    .hide-sm { display: none !important; }
  }
</style></head>
<body style="margin:0;padding:0;background:#f1f5f9;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;"><tr><td align="center" style="padding:24px 8px;">
<table role="presentation" width="720" cellpadding="0" cellspacing="0" style="width:100%;max-width:720px;background:#ffffff;border-radius:14px;overflow:hidden;">
  <tr><td bgcolor="#3730a3" style="background:#3730a3;background-image:linear-gradient(135deg,#1e1b4b 0%,#4f46e5 100%);padding:24px 28px;${FONT}">
    <div style="font-size:12px;color:#c7d2fe;font-weight:700;letter-spacing:1px;text-transform:uppercase;">Kairali CRM · Trigger Management</div>
    <div style="font-size:22px;color:#ffffff;font-weight:800;margin-top:4px;">Daily Trigger Health</div>
    <div style="font-size:12.5px;color:#e0e7ff;margin-top:4px;">${esc(date)} · Last 24 hours · Times in IST</div>
  </td></tr>
  <tr><td><!--email-intro--></td></tr>
  <tr><td class="px" style="padding:20px 28px 0 28px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${banner}</tr></table></td></tr>
  <tr><td class="px" style="padding:14px 24px 0 24px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
    ${kpi(active, 'Active triggers', '#3730a3', '#eef2ff')}${kpi(failing.length, 'Failing', '#b91c1c', '#fef2f2')}${kpi(stopped.length, 'Stopped running', '#c2410c', '#fff7ed')}${kpi(rate, 'Success (24h)', '#166534', '#f0fdf4')}
  </tr></table></td></tr>
  <tr><td class="px" style="padding:6px 28px 0 28px;${FONT}font-size:12px;color:#64748b;">${ok} successful and ${fail} failed runs in the last 24 hours${openIssues ? ` · ${openIssues} open issue${openIssues === 1 ? '' : 's'}` : ''}${snoozed ? ` · ${snoozed} snoozed (not listed)` : ''}</td></tr>
  ${attention.length ? `<tr><td class="px" style="padding:20px 28px 4px 28px;${FONT}font-size:16px;font-weight:800;color:#0f172a;">Needs attention</td></tr>
  <tr><td class="px" style="padding:4px 28px 0 28px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${shown.map(r => card(r, origin)).join('')}</table></td></tr>
  ${attention.length > shown.length ? `<tr><td class="px" style="padding:0 28px 8px 28px;${FONT}font-size:12.5px;color:#475569;">… and ${attention.length - shown.length} more. <a href="${esc(dash)}" style="color:#4338ca;font-weight:700;">See all in Trigger Management</a></td></tr>` : ''}` : ''}
  ${slowList}
  <tr><td class="px" style="padding:20px 28px 4px 28px;${FONT}font-size:16px;font-weight:800;color:#0f172a;">Accounts</td></tr>
  <tr><td class="px" style="padding:4px 28px 0 28px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e2e8f0;border-radius:8px;border-collapse:separate;overflow:hidden;">
    <tr><th style="${th}">Account</th><th style="${th}">Status</th><th class="hide-sm" style="${th}text-align:center;">Triggers</th><th style="${th}text-align:center;">Need attention</th><th class="hide-sm" style="${th}">Last sync</th></tr>
    ${accountRows || `<tr><td colspan="5" style="${td}">No accounts added yet.</td></tr>`}
  </table></td></tr>
  <tr><td align="center" class="px" style="padding:24px 28px 8px 28px;">${button(dash, 'Open Trigger Management', true)}</td></tr>
  <tr><td><!--email-closing--></td></tr>
  <tr><td class="px" style="padding:16px 28px 22px 28px;border-top:1px solid #e2e8f0;${FONT}font-size:11.5px;color:#64748b;line-height:1.6;">Likely causes are a best guess from the run pattern — Google's API does not share the error text; Execution logs show the exact error and line. Opening Google links needs a browser signed in to the trigger's account.<br>Automated email from Kairali CRM.</td></tr>
</table>
</td></tr></table>
</body></html>`
  return { html, failures: failing.length, hasData: true }
}
