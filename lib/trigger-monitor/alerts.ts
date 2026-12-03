// Instant emails from the 15-minute cron: a trigger starts failing, a trigger stops running,
// an account's Google connection breaks or is about to expire. Each event is emailed once.
import nodemailer from 'nodemailer'
import type { MonitorState } from './model'
import { fnDashboard, type FnRow } from './fns'

type Mark = { kind: 'fn'; key: string; value: string } | { kind: 'sync'; email: string; value?: string } | { kind: 'expiry'; email: string; value: string }
export type AlertEmail = { to: string[]; subject: string; html: string; marks: Mark[] }

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))
const ist = (s?: string | number) => (s ? new Date(s).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : '—')
const wrap = (title: string, body: string, origin: string) => `<!doctype html><html><body style="margin:0;background:#f3f5fa;font:14px/1.6 Arial;color:#182537"><div style="max-width:760px;margin:20px auto;background:#fff;padding:24px;border-radius:12px"><h2 style="margin:0 0 12px;color:#b91c1c">${esc(title)}</h2>${body}<p style="margin-top:18px"><a style="color:#4338ca" href="${esc(origin)}/settings/automation/trigger-management">Open Trigger Management</a></p><p style="color:#64748b;font-size:12px">Automated alert from Kairali CRM. Times in IST.</p></div></body></html>`

/** Decides which alerts are due. Pure: no I/O, so it is unit-tested. */
export function planAlerts(s: MonitorState, origin: string, now = Date.now(), tokenDays = 7): AlertEmail[] {
  const out: AlertEmail[] = [], defaults = s.alertEmails || []
  // 1. Trigger problems, grouped per recipient (assigned developer, else the default alert list).
  const due: { row: FnRow; mark: string }[] = []
  for (const row of fnDashboard(s, now).rows) {
    if (row.snoozed || row.issue?.status === 'Ignored') continue
    const mark = row.status === 'Failed' ? 'F:' + row.recent[row.consecutiveFailures - 1]?.at : row.status === 'Missed' ? 'M:' + row.lastRunAt : null
    if (mark && row.alertedFor !== mark) due.push({ row, mark })
  }
  const byRecipient = new Map<string, typeof due>()
  for (const d of due) for (const to of d.row.assignee ? [d.row.assignee] : defaults) byRecipient.set(to, [...(byRecipient.get(to) || []), d])
  for (const [to, items] of byRecipient) {
    const list = items.map(({ row: r }) => `<div style="padding:12px 0;border-top:1px solid #e2e8f0"><b style="color:${r.status === 'Failed' ? '#b91c1c' : '#c2410c'}">${r.status === 'Failed' ? `Failed${r.consecutiveFailures > 1 ? ` (${r.consecutiveFailures} in a row)` : ''}` : 'Stopped running?'}</b> · ${esc(r.projectName)} → <code>${esc(r.functionName)}</code><br>Account: ${esc(r.email)}${r.sheetName ? ` · Sheet: ${esc(r.sheetName)}` : ''}<br>${r.status === 'Failed' ? `Failed at ${esc(ist(r.lastFailureAt))}` : `Last run ${esc(ist(r.lastRunAt))}; usually runs every ${Math.round((r.intervalMs || 0) / 60000)} min`}${r.slow ? ' · close to the run-time limit' : ''}<br>${r.lastError ? `<code style="display:block;margin:6px 0;padding:6px 8px;background:#fef2f2;color:#991b1b;white-space:pre-wrap;word-break:break-word">${esc(r.lastError.message)}</code>` : ''}${r.diagnosis ? `<span style="color:#334155">💡 Likely cause: ${esc(r.diagnosis.cause)}<br>Try first: ${esc(r.diagnosis.steps[0])}</span><br>` : ''}<a style="color:#4338ca" href="${esc(r.logsUrl)}">Execution logs (exact error)</a>${r.scriptUrl ? ` · <a style="color:#4338ca" href="${esc(r.scriptUrl)}">Open script</a>` : ''} · <a style="color:#4338ca" href="${esc(origin)}/settings/automation/trigger-management?trigger=${encodeURIComponent(r.key)}">View in CRM</a></div>`).join('')
    const failed = items.filter(i => i.row.status === 'Failed').length, missed = items.length - failed
    out.push({ to: [to], subject: `⚠️ Trigger alert: ${[failed && `${failed} failing`, missed && `${missed} stopped`].filter(Boolean).join(', ')}`, html: wrap('Apps Script trigger alert', list, origin), marks: items.map(i => ({ kind: 'fn', key: i.row.key, value: i.mark })) })
  }
  // 2. Account connection problems: email the account owner plus the default list.
  for (const a of s.accounts) {
    if (!a.refreshToken) continue
    const to = [...new Set([a.email, ...defaults])]
    if (a.syncError && a.alertedSyncError !== a.syncError) {
      out.push({ to, subject: `⚠️ Trigger monitoring stopped for ${a.email}`, html: wrap('Trigger monitoring needs attention', `<p>The CRM could not read triggers for <b>${esc(a.email)}</b>:</p><p style="background:#fef2f2;padding:10px;border-radius:8px">${esc(a.syncError)}</p><p>Until this is fixed, failures in this account are not detected.</p>`, origin), marks: [{ kind: 'sync', email: a.email, value: a.syncError }] })
    } else if (!a.syncError && a.alertedSyncError) out.push({ to: [], subject: '', html: '', marks: [{ kind: 'sync', email: a.email }] })
    // Google OAuth apps in Testing mode issue refresh tokens that expire after 7 days.
    if (tokenDays > 0 && a.connectedAt && a.expiryWarnedFor !== a.connectedAt) {
      const expires = Date.parse(a.connectedAt) + tokenDays * 86400000
      if (now >= expires - 86400000) out.push({ to, subject: `🔑 Reconnect ${a.email} in Trigger Management`, html: wrap('Google connection expiring', `<p>The Google connection for <b>${esc(a.email)}</b> expires around <b>${esc(ist(expires))}</b>. Open Trigger Management → Accounts &amp; Projects → <b>Reconnect</b> to keep monitoring.</p>`, origin), marks: [{ kind: 'expiry', email: a.email, value: a.connectedAt }] })
    }
  }
  return out
}

export function applyMarks(s: MonitorState, marks: Mark[]) {
  for (const m of marks) {
    if (m.kind === 'fn') { const f = s.fns?.find(x => x.key === m.key); if (f) f.alertedFor = m.value; continue }
    const a = s.accounts.find(x => x.email === m.email); if (!a) continue
    if (m.kind === 'sync') a.alertedSyncError = m.value; else a.expiryWarnedFor = m.value
  }
}

/** Sends due alerts; an event is marked as alerted only after its email was accepted. */
export async function runAlerts() {
  const [{ readMonitor, monitorTransaction }, { appOrigin }, { marketingMailConfig }] = await Promise.all([import('./store'), import('./security'), import('@/lib/marketing-report-email')])
  const plan = planAlerts(await readMonitor(), appOrigin(), Date.now(), Number(process.env.TRIGGER_MONITOR_TOKEN_DAYS ?? 7))
  if (!plan.length) return { sent: 0 }
  const c = marketingMailConfig(), done: Mark[] = []
  const transport = c.configured ? nodemailer.createTransport({ host: c.host, port: c.port, secure: c.port === 465, auth: { user: c.user!, pass: c.pass! }, connectionTimeout: 15000, socketTimeout: 30000 }) : null
  let sent = 0
  try {
    for (const e of plan) {
      if (!e.to.length) { done.push(...e.marks); continue }
      if (!transport) continue
      try { await transport.sendMail({ from: c.user, to: e.to.join(','), subject: e.subject, html: e.html, text: e.subject }); done.push(...e.marks); sent++ } catch (err) { console.warn('[trigger-alerts] send failed', err) }
    }
  } finally { transport?.close() }
  if (done.length) await monitorTransaction(s => applyMarks(s, done))
  return { sent }
}
