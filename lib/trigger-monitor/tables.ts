// Table-backed storage for the trigger monitor. Same MonitorState in, same MonitorState out as the single
// email_trigger_state row (store.ts), so no caller, API response or page behaviour changes.
//   - one tm_functions row per monitored function; `doc` holds the exact FnStat (lossless), the other
//     columns are derived from it for SQL/reporting
//   - everything else is one tm_settings row per MonitorState field, keyed 'tmon.*'
// Only these two tables are touched. The main CRM's tm_projects / tm_triggers / tm_executions / tm_issues /
// tm_accounts are NOT read or written here (they are live and shared; see docs/trigger-monitor/TABLES-MIGRATION.md).
import { createHash } from 'node:crypto'
import { emptyState, type MonitorState } from './model'
import type { FnStat } from './fns'

/** The slice of a mysql2 connection used here, so tests can supply an in-memory fake. */
export type Sql = { query: (sql: string, params?: unknown[]) => Promise<[unknown, unknown]> }
type Row = Record<string, unknown>
const run = async (c: Sql, sql: string, params?: unknown[]) => (await c.query(sql, params))[0] as Row[]

const SETTINGS: [keyof MonitorState, string][] = [
  ['version', 'tmon.version'], ['accounts', 'tmon.accounts'], ['projects', 'tmon.projects'], ['triggers', 'tmon.triggers'],
  ['executions', 'tmon.executions'], ['seenRuns', 'tmon.seen_runs'], ['heartbeat', 'tmon.heartbeat'],
  ['alertEmails', 'tmon.alert_emails'], ['truncatedBefore', 'tmon.truncated_before'],
]
const LOCK = 'tmon.lock'
const FN_COLS = ['fn_key', 'email', 'project_name', 'function_name', 'process_type', 'first_seen', 'last_run_at', 'running', 'recent_runs', 'hours', 'assignee', 'acknowledged_at', 'snoozed_until', 'snooze_reason', 'notes', 'alerted_for', 'doc'] as const

export type FnRow = { values: unknown[]; doc: string }
export type Split = { settings: Map<string, string>; fns: Map<string, FnRow> }

// Values are wrapped as {"v": ...} so a JSON-typed column (which mysql2 returns already parsed) and a
// LONGTEXT column (returned as a string) decode the same way, including bare strings and null.
const wrap = (v: unknown) => JSON.stringify({ v })
const unwrap = (raw: unknown) => (typeof raw === 'string' ? JSON.parse(raw) : raw) as { v?: unknown }
const asDoc = (raw: unknown) => (typeof raw === 'string' ? JSON.parse(raw) : raw) as FnStat

const rowKey = (key: string) => (key.length <= 500 ? key : 'sha256:' + createHash('sha256').update(key).digest('hex'))
const sqlTime = (v?: string) => { const t = v ? Date.parse(v) : NaN; return Number.isFinite(t) ? new Date(t).toISOString().slice(0, 23).replace('T', ' ') : null }
const text = (v: string | undefined, max: number) => (v === undefined ? null : v.slice(0, max))

function fnRow(f: FnStat): FnRow {
  const doc = JSON.stringify(f), key = rowKey(f.key)
  return { doc, values: [key, f.email.slice(0, 254), f.projectName.slice(0, 255), f.functionName.slice(0, 255), (f.processType || '').slice(0, 80), sqlTime(f.firstSeen) ?? '1970-01-01 00:00:00.000', sqlTime(f.lastRunAt), f.running ? 1 : 0, JSON.stringify(f.recent), JSON.stringify(f.hours), text(f.assignee, 254), sqlTime(f.acknowledgedAt), sqlTime(f.snoozedUntil), text(f.snoozeReason, 500), f.notes ? JSON.stringify(f.notes) : null, text(f.alertedFor, 255), doc] }
}

/** MonitorState -> the exact rows it is stored as. Pure. */
export function splitState(s: MonitorState): Split {
  const settings = new Map<string, string>(), fns = new Map<string, FnRow>()
  for (const [field, key] of SETTINGS) if (s[field] !== undefined) settings.set(key, wrap(s[field]))
  for (const f of s.fns || []) fns.set(rowKey(f.key), fnRow(f))
  return { settings, fns }
}

/** Stored rows -> MonitorState. Pure. Inverse of splitState. */
export function joinState(settings: Map<string, unknown>, docs: unknown[]): MonitorState {
  const s = emptyState(), out = s as unknown as Record<string, unknown>
  for (const [field, key] of SETTINGS) if (settings.has(key)) out[field] = unwrap(settings.get(key)).v
  if (docs.length) s.fns = docs.map(asDoc)
  return s
}

export async function loadState(c: Sql): Promise<MonitorState> {
  const settings = new Map<string, unknown>()
  for (const r of await run(c, "SELECT setting_key, setting_value FROM tm_settings WHERE setting_key LIKE 'tmon.%'")) settings.set(String(r.setting_key), r.setting_value)
  if (!settings.has('tmon.version')) throw Error('Trigger monitor tables are empty. Run the backfill (scripts/trigger-monitor-tables.ts) before switching TRIGGER_MONITOR_STORE.')
  const docs = (await run(c, 'SELECT doc FROM tm_functions WHERE doc IS NOT NULL')).map(r => r.doc)
  return joinState(settings, docs)
}

/** Writes only what changed between two splits. */
export async function saveState(c: Sql, before: Split, after: Split) {
  for (const [key, value] of after.settings) {
    if (before.settings.get(key) !== value) await run(c, 'INSERT INTO tm_settings (setting_key, setting_value) VALUES (?, ?) ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)', [key, value])
  }
  for (const key of before.settings.keys()) if (!after.settings.has(key)) await run(c, 'DELETE FROM tm_settings WHERE setting_key = ?', [key])
  const set = FN_COLS.slice(1).map(col => `${col} = VALUES(${col})`).join(', ')
  for (const [key, row] of after.fns) {
    if (before.fns.get(key)?.doc === row.doc) continue
    await run(c, `INSERT INTO tm_functions (${FN_COLS.join(', ')}) VALUES (${FN_COLS.map(() => '?').join(', ')}) ON DUPLICATE KEY UPDATE ${set}`, row.values)
  }
  for (const key of before.fns.keys()) if (!after.fns.has(key)) await run(c, 'DELETE FROM tm_functions WHERE fn_key = ?', [key])
}

/** Same contract as the blob path: lock, read, let the caller change state, write back. The caller owns BEGIN/COMMIT. */
export async function tablesTransaction<T>(c: Sql, fn: (s: MonitorState) => T, prune: (s: MonitorState) => void): Promise<{ result: T; state: MonitorState }> {
  await run(c, 'INSERT IGNORE INTO tm_settings (setting_key, setting_value) VALUES (?, ?)', [LOCK, wrap(null)])
  await run(c, 'SELECT setting_value FROM tm_settings WHERE setting_key = ? FOR UPDATE', [LOCK])
  const state = await loadState(c), before = splitState(state)
  const result = fn(state); prune(state)
  await saveState(c, before, splitState(state))
  return { result, state }
}

let ready: Promise<void> | undefined
/** Fails loudly (never falls back to the blob) when the tables are not in the shape this code needs. */
export function assertTablesReady(c: Sql): Promise<void> {
  return (ready ||= check(c).catch(e => { ready = undefined; throw e }))
}
export const resetReadyCache = () => { ready = undefined }
async function check(c: Sql) {
  const names = async (table: string) => new Set((await run(c, 'SELECT COLUMN_NAME AS name FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?', [table])).map(r => String(r.name)))
  const fnCols = await names('tm_functions'), settingCols = await names('tm_settings'), problems: string[] = []
  if (!settingCols.has('setting_key') || !settingCols.has('setting_value')) problems.push('tm_settings is missing or has no setting_key/setting_value')
  const missing = FN_COLS.filter(col => !fnCols.has(col))
  if (missing.length) problems.push('tm_functions is missing column(s): ' + missing.join(', '))
  // A foreign key to tm_accounts would reject functions of accounts that are not in the main CRM's tm_accounts.
  const fks = await run(c, "SELECT CONSTRAINT_NAME AS name FROM INFORMATION_SCHEMA.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'tm_functions'")
  if (fks.length) problems.push('tm_functions still has foreign key ' + fks.map(r => String(r.name)).join(', '))
  if (problems.length) throw Error('Trigger monitor tables are not ready: ' + problems.join('; ') + '. Apply docs/trigger-monitor/TABLES-MIGRATION.md first.')
}
