/**
 * Trigger monitor: copy the current state (email_trigger_state row 2) into tm_settings + tm_functions.
 *
 *   npx tsx scripts/trigger-monitor-tables.ts status
 *   npx tsx scripts/trigger-monitor-tables.ts backfill                      # DRY RUN (default): counts only, writes nothing
 *   npx tsx scripts/trigger-monitor-tables.ts backfill --execute --approval <GitHub issue/PR URL>
 *   npx tsx scripts/trigger-monitor-tables.ts verify                        # tables vs row 2, counts and equality only
 *
 * Gate 4: --execute writes to the shared database and is refused without an approval reference. The tables must
 * already match docs/trigger-monitor/TABLES-MIGRATION.md. Output never contains values, tokens or e-mail addresses.
 */
import fs from 'node:fs'
import path from 'node:path'
import { emptyState, type MonitorState } from '../lib/trigger-monitor/model'
import { assertTablesReady, loadState, saveState, splitState, type Split, type Sql } from '../lib/trigger-monitor/tables'

function loadLocalEnv() {
  for (const file of ['.env.local', '.env']) {
    const p = path.join(process.cwd(), file)
    if (!fs.existsSync(p)) continue
    for (const line of fs.readFileSync(p, 'utf8').split('\n')) {
      const t = line.trim(), i = t.indexOf('=')
      if (!t || t.startsWith('#') || i === -1) continue
      let v = t.slice(i + 1).trim()
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1)
      if (!process.env[t.slice(0, i).trim()]) process.env[t.slice(0, i).trim()] = v
    }
  }
}

const summary = (sp: Split) => ({ settingsRows: sp.settings.size, functionRows: sp.fns.size, bytes: [...sp.settings.values()].reduce((n, v) => n + v.length, 0) + [...sp.fns.values()].reduce((n, r) => n + r.doc.length, 0) })
const same = (a: Split, b: Split) => a.settings.size === b.settings.size && a.fns.size === b.fns.size && [...a.settings].every(([k, v]) => b.settings.get(k) === v) && [...a.fns].every(([k, r]) => b.fns.get(k)?.doc === r.doc)

async function readBlob(c: Sql): Promise<MonitorState | null> {
  const [rows] = (await c.query('SELECT state_json FROM email_trigger_state WHERE id = ?', [2])) as [{ state_json: unknown }[], unknown]
  if (!rows[0]) return null
  const raw = rows[0].state_json
  return (typeof raw === 'string' ? JSON.parse(raw) : raw) as MonitorState
}

async function main() {
  loadLocalEnv()
  const [cmd = 'status', ...flags] = process.argv.slice(2)
  const execute = flags.includes('--execute'), approval = flags[flags.indexOf('--approval') + 1]
  if (!['status', 'backfill', 'verify'].includes(cmd)) throw Error('Usage: status | backfill [--execute --approval <url>] | verify')
  if (execute && (!flags.includes('--approval') || !/^https:\/\/github\.com\/.+\/(issues|pull)\/\d+/.test(approval || ''))) throw Error('--execute needs --approval <GitHub issue or PR URL> (Gate 4: Abhilash approval on the linked issue).')
  const { getPool } = await import('../lib/db')
  const conn = await (await getPool()).getConnection()
  const c = conn as unknown as Sql
  console.log(`database: ${process.env.DB_NAME} | mode: ${cmd}${execute ? ' --execute' : ' (read-only)'}`)
  try {
    await assertTablesReady(c)
    const blob = await readBlob(c), source = splitState(blob || emptyState())
    console.log('row 2 (source):', blob ? summary(source) : 'absent -> an empty default state would be written')
    let current: Split | null = null
    try { current = splitState(await loadState(c)) } catch { /* tables not initialised yet */ }
    console.log('tables (target):', current ? summary(current) : 'not initialised')
    if (cmd === 'status') return
    if (cmd === 'verify') { console.log(current && same(source, current) ? 'VERIFY OK: tables equal row 2' : 'VERIFY DIFFERS'); if (!current || !same(source, current)) process.exitCode = 2; return }
    if (current) throw Error('Tables are already initialised; refusing to overwrite. (Nothing was written.)')
    if (!execute) { console.log('DRY RUN: nothing written. Re-run with --execute --approval <url> after Gate 4 approval.'); return }
    await conn.beginTransaction()
    await saveState(c, { settings: new Map(), fns: new Map() }, source)
    const after = splitState(await loadState(c))
    if (!same(source, after)) { await conn.rollback(); throw Error('Read-back differs from source; rolled back, nothing written.') }
    await conn.commit()
    console.log('BACKFILL DONE and verified.', summary(after), 'approval:', approval)
  } catch (e) { try { await conn.rollback() } catch { /* nothing open */ } throw e } finally { conn.release() }
}
main().then(() => process.exit(process.exitCode ?? 0), e => { console.error('ERROR:', (e as Error).message); process.exit(1) })
