// Trigger health from the Apps Script API (processes.list) — no code inside the monitored scripts.
// processes.list gives project name + function name + status per run, but no script ID, so a
// "trigger" here is one (account, project name, function) and is mapped to a script/sheet only
// when that script ID is known (Drive scan for standalone scripts, manual registration for bound ones).
// We keep per-function aggregates, never every run: one busy account produces ~11k runs a day.
import type { MonitorState } from './model'

export type GoogleProcess = { projectName?: string; functionName?: string; processType?: string; processStatus?: string; startTime?: string; duration?: string }
export type FnRun = { at: string; ok: boolean; status: string; durationMs?: number }
export type FnStat = {
  key: string; email: string; projectName: string; functionName: string; processType: string
  firstSeen: string; lastRunAt: string; running?: boolean
  /** Latest finished runs, newest first. */
  recent: FnRun[]
  /** Finished runs per UTC hour: { '2026-12-01T09': [ok, fail] }, last 26 hours only. */
  hours: Record<string, [number, number]>
  assignee?: string; acknowledgedAt?: string
  /** Snoozed: kept off the top of the list and out of alerts until this time. */
  snoozedUntil?: string; snoozeReason?: string
  /** Fix log, newest first. */
  notes?: { at: string; by: string; text: string }[]
  /** Which failure streak / missed gap was last alerted, so each is emailed once. */
  alertedFor?: string
}

const OK = new Set(['COMPLETED'])
const FAIL = new Set(['FAILED', 'TIMED_OUT'])
const RECENT = 10

export const fnKey = (email: string, projectName: string, functionName: string) => `${email}|${projectName}|${functionName}`
const ms = (d?: string) => (d ? Math.round(parseFloat(d) * 1000) : undefined)

/** Folds one page batch of processes into state. Re-sending the same runs is harmless:
 *  each run (function + start time) is counted once, when first seen finished. */
export function ingestProcesses(s: MonitorState, email: string, processes: GoogleProcess[], now = Date.now()) {
  s.fns ||= []; s.seenRuns ||= {}
  const seen = (s.seenRuns[email] ||= {})
  const byKey = new Map(s.fns.map(f => [f.key, f]))
  for (const p of processes) {
    if (!p.projectName || !p.functionName || !p.startTime || !p.processStatus) continue
    const key = fnKey(email, p.projectName, p.functionName), runKey = key + '|' + p.startTime
    let f = byKey.get(key)
    if (!f) {
      f = { key, email, projectName: p.projectName, functionName: p.functionName, processType: p.processType || '', firstSeen: p.startTime, lastRunAt: p.startTime, recent: [], hours: {} }
      s.fns.push(f); byKey.set(key, f)
    }
    if (p.startTime < f.firstSeen) f.firstSeen = p.startTime
    if (p.startTime >= f.lastRunAt) { f.lastRunAt = p.startTime; f.running = p.processStatus === 'RUNNING' }
    const final = OK.has(p.processStatus) || FAIL.has(p.processStatus)
    if (!final || OK.has(seen[runKey]) || FAIL.has(seen[runKey])) { if (!seen[runKey]) seen[runKey] = p.processStatus; continue }
    seen[runKey] = p.processStatus
    const ok = OK.has(p.processStatus)
    const hour = p.startTime.slice(0, 13), bucket = (f.hours[hour] ||= [0, 0])
    bucket[ok ? 0 : 1]++
    f.recent.push({ at: p.startTime, ok, status: p.processStatus, durationMs: ms(p.duration) })
    f.recent.sort((a, b) => b.at.localeCompare(a.at)); f.recent.length = Math.min(f.recent.length, RECENT)
    if (!ok && f.acknowledgedAt && p.startTime > f.acknowledgedAt) delete f.acknowledgedAt
  }
  prune(s, now)
}

function prune(s: MonitorState, now: number) {
  const hourCut = new Date(now - 26 * 3600000).toISOString().slice(0, 13)
  // The next sync re-reads from (this sync - 40 min); older run keys can never be seen again.
  const seenCut = new Date(now - 45 * 60000).toISOString()
  const fnCut = new Date(now - 30 * 86400000).toISOString()
  s.fns = (s.fns || []).filter(f => f.lastRunAt >= fnCut)
  for (const f of s.fns) for (const h of Object.keys(f.hours)) if (h < hourCut) delete f.hours[h]
  for (const runs of Object.values(s.seenRuns || {})) for (const k of Object.keys(runs)) if (k.slice(k.lastIndexOf('|') + 1) < seenCut) delete runs[k]
}

export type FnRow = ReturnType<typeof fnDashboard>['rows'][number]

/** Typical gap between runs (median of the latest finished runs), or null if too few runs. */
export function usualIntervalMs(f: FnStat): number | null {
  const gaps = f.recent.slice(0, -1).map((r, i) => Date.parse(r.at) - Date.parse(f.recent[i + 1].at)).filter(g => g > 0).sort((a, b) => a - b)
  return gaps.length >= 3 ? gaps[Math.floor(gaps.length / 2)] : null
}
/** Apps Script run-time limit: 6 min for consumer Gmail, 30 min for Workspace accounts. */
const runLimitMs = (email: string) => (email.endsWith('@gmail.com') ? 6 : 30) * 60000

/** Rows for the page: failing first. A trigger is Failed while its latest finished run failed
 *  (a later success clears it; acknowledging does not), Idle when it has not run for 24 hours. */
export function fnDashboard(s: MonitorState, now = Date.now()) {
  const hourCut = new Date(now - 24 * 3600000).toISOString().slice(0, 13)
  const rows = (s.fns || []).map(f => {
    let ok24 = 0, fail24 = 0
    for (const [h, [o, x]] of Object.entries(f.hours)) if (h >= hourCut) { ok24 += o; fail24 += x }
    let consecutiveFailures = 0
    for (const r of f.recent) { if (r.ok) break; consecutiveFailures++ }
    const last = f.recent[0]
    // Missed = a trigger that runs at least every 6 hours has not run for 3x its usual gap (min 30 min),
    // measured at the account's last successful sync so sync lag never looks like a stopped trigger.
    const account = s.accounts.find(a => a.email === f.email)
    const interval = usualIntervalMs(f)
    const syncedAt = account?.processSyncedAt && !account.syncError ? Date.parse(account.processSyncedAt) : null
    const missed = interval !== null && interval <= 6 * 3600000 && syncedAt !== null && syncedAt - Date.parse(f.lastRunAt) > Math.max(3 * interval, 30 * 60000) && !f.running
    const status = last && !last.ok ? 'Failed' : missed ? 'Missed' : now - Date.parse(f.lastRunAt) > 24 * 3600000 ? 'Idle' : 'Healthy'
    const limit = runLimitMs(f.email)
    const slow = f.recent.slice(0, 3).some(r => r.status === 'TIMED_OUT' || (r.durationMs ?? 0) >= 0.8 * limit)
    const snoozed = Boolean(f.snoozedUntil && Date.parse(f.snoozedUntil) > now)
    // Script ID is never in processes.list; match a known project by its functions, else by a unique name.
    const sameName = s.projects.filter(p => p.email === f.email && p.name === f.projectName)
    const project = sameName.find(p => p.functions?.includes(f.functionName)) || (sameName.length === 1 ? sameName[0] : undefined)
    const authuser = '?authuser=' + encodeURIComponent(f.email)
    return {
      ...f, status, snoozed, slow, intervalMs: interval, limitMs: limit, ok24, fail24, successRate: ok24 + fail24 ? (ok24 / (ok24 + fail24)) * 100 : null, consecutiveFailures,
      lastFailureAt: f.recent.find(r => !r.ok)?.at, lastSuccessAt: f.recent.find(r => r.ok)?.at,
      scriptId: project?.scriptId, sheetName: project?.sheetName, sheetOwner: project?.sheetOwner,
      sheetUrl: project?.sheetId ? `https://docs.google.com/spreadsheets/d/${project.sheetId}/edit${authuser}` : null,
      scriptUrl: project ? `https://script.google.com/home/projects/${project.scriptId}/edit${authuser}` : null,
      logsUrl: project ? `https://script.google.com/home/projects/${project.scriptId}/executions${authuser}` : `https://script.google.com/home/executions${authuser}`,
    }
  })
  // Active problems first, then snoozed problems, then healthy and idle.
  const rank = (r: { status: string; snoozed: boolean }) => (({ Failed: 0, Missed: 1 } as Record<string, number>)[r.status] ?? 4) + (r.snoozed && (r.status === 'Failed' || r.status === 'Missed') ? 2 : 0) + (r.status === 'Idle' ? 1 : 0)
  rows.sort((a, b) => rank(a) - rank(b) || b.consecutiveFailures - a.consecutiveFailures || b.fail24 - a.fail24 || a.projectName.localeCompare(b.projectName))
  return { rows }
}
