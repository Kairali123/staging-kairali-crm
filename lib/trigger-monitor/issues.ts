// Issue workflow, adapted from the main CRM (which keeps it in tm_issues / tm_audit) onto this repo's state:
// one issue per trigger (account + project + function). A trigger that turns Failed or Stopped running opens a New
// issue; people move it New -> Acknowledged -> In Progress -> Fix Applied / Monitoring -> Resolved (or Ignored).
// Every change is written to the issue history with the signed-in person. An issue is never closed automatically:
// only a person resolves it, and a failure after "Fix Applied" reopens it. Pure: no I/O.
import type { MonitorState } from './model'
import { fnDashboard, type FnStat } from './fns'

export const STATUSES = ['New', 'Acknowledged', 'In Progress', 'Fix Applied / Monitoring', 'Resolved', 'Ignored'] as const
export const PRIORITIES = ['High', 'Medium', 'Low'] as const
export type IssueStatus = (typeof STATUSES)[number]
export type Priority = (typeof PRIORITIES)[number]
export const OPEN_STATUSES: readonly IssueStatus[] = ['New', 'Acknowledged', 'In Progress', 'Fix Applied / Monitoring']
export type IssueEvent = { at: string; by: string; action: string; note?: string }
export type Issue = { status: IssueStatus; priority: Priority; priorityReason: string; kind: 'Failed' | 'Stopped running'; openedAt: string; updatedAt: string; statusAt: string; resolvedAt?: string; history: IssueEvent[] }

const HISTORY = 50
const SYSTEM = 'System'
export const isOpen = (i?: Issue) => Boolean(i && OPEN_STATUSES.includes(i.status))

export function suggestPriority(r: { status: string; consecutiveFailures: number; ok24: number; fail24: number; intervalMs: number | null }): { priority: Priority; reason: string } {
  if (r.status === 'Missed' && r.intervalMs !== null && r.intervalMs <= 3600000) return { priority: 'High', reason: 'A frequent trigger has stopped running' }
  if (r.consecutiveFailures >= 5) return { priority: 'High', reason: `${r.consecutiveFailures} failures in a row` }
  if (r.ok24 > 0 && r.fail24 / (r.ok24 + r.fail24) < 0.2) return { priority: 'Low', reason: `Fails occasionally (${r.fail24} of ${r.ok24 + r.fail24} runs in 24h)` }
  return { priority: 'Medium', reason: r.consecutiveFailures >= 2 ? `${r.consecutiveFailures} failures in a row` : 'Default for a new problem' }
}

const log = (i: Issue, e: IssueEvent) => { i.history = [e, ...i.history].slice(0, HISTORY); i.updatedAt = e.at }

/** Opens issues for new problems and reopens fixed ones that failed again. Safe to run repeatedly. */
export function syncIssues(s: MonitorState, now = Date.now()): { opened: number; reopened: number } {
  const at = new Date(now).toISOString(), byKey = new Map((s.fns || []).map(f => [f.key, f]))
  let opened = 0, reopened = 0
  for (const r of fnDashboard(s, now).rows) {
    if (r.status !== 'Failed' && r.status !== 'Missed') continue
    const f = byKey.get(r.key)!, i = f.issue
    if (i?.status === 'Ignored') continue
    if (i && i.status === 'Fix Applied / Monitoring') {
      // A failure (or a new gap) after the fix was applied means the fix did not hold.
      const since = r.status === 'Failed' ? r.lastFailureAt : r.lastRunAt
      if (since && since > i.statusAt) { i.status = 'In Progress'; i.statusAt = at; log(i, { at, by: SYSTEM, action: 'Reopened: Fix Applied / Monitoring → In Progress', note: r.status === 'Failed' ? 'Failed again after the fix.' : 'Stopped running after the fix.' }); reopened++ }
      continue
    }
    if (isOpen(i)) continue
    const p = suggestPriority(r), kind = r.status === 'Failed' ? 'Failed' : 'Stopped running'
    f.issue = { status: 'New', priority: p.priority, priorityReason: p.reason, kind, openedAt: at, updatedAt: at, statusAt: at, history: [{ at, by: SYSTEM, action: `Opened (${kind})`, note: `Priority ${p.priority}: ${p.reason}` }] }
    opened++
  }
  return { opened, reopened }
}

export type IssueChange = { status?: IssueStatus; priority?: Priority; note?: string }
/** A person's change. Throws when there is no issue or nothing to change. */
export function changeIssue(f: FnStat, change: IssueChange, by: string, now = Date.now()) {
  const i = f.issue
  if (!i) throw Error('This trigger has no issue yet')
  const at = new Date(now).toISOString(), parts: string[] = []
  if (change.status && change.status !== i.status) {
    parts.push(`Status: ${i.status} → ${change.status}`)
    i.status = change.status; i.statusAt = at
    if (change.status === 'Resolved' || change.status === 'Ignored') i.resolvedAt = at; else delete i.resolvedAt
    if (change.status === 'Acknowledged' && !f.acknowledgedAt) f.acknowledgedAt = at
  }
  if (change.priority && change.priority !== i.priority) { parts.push(`Priority: ${i.priority} → ${change.priority}`); i.priority = change.priority; i.priorityReason = `Set by ${by}` }
  const note = change.note?.trim()
  if (!parts.length && !note) throw Error('Nothing to change')
  log(i, { at, by, action: parts.join(' · ') || 'Comment', note: note || undefined })
}
