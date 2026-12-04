// Saved scripts (MonitorState.projects) live in the shared tm_* tables instead of the email_trigger_state JSON:
//   tm_projects          one row per Script ID (script_id is unique). The main CRM reads these rows too.
//   tm_project_accounts  which page accounts use a script; a row here is what makes a script "the page's own".
//                        One script can be run by several accounts (shared scripts), so this is a link table.
//   tm_triggers          a script's function names = its handlers; names learned by the page are added as
//                        source='inferred', type='unknown' rows (only when that handler is not there yet).
//   tm_sheets            sheet owner and name, keyed by sheet_id.
// Until tm_project_accounts exists, nothing changes: projects stay in the JSON row exactly as before.
// Once it exists, the first save moves every project still in the JSON row into the tables (same transaction),
// and the JSON row keeps projects: [] from then on. Callers keep seeing the same Project objects.
import { projectKey, type Project } from './model'
import type { Sql } from './tables'

type Row = Record<string, unknown>
const run = async (c: Sql, sql: string, params?: unknown[]) => (await c.query(sql, params))[0] as Row[]
const iso = (v: unknown) => (v == null || v === '' ? undefined : new Date(v as string | Date).toISOString())
const at = (v?: string) => (v ? new Date(v) : null)
const text = (v: unknown) => (v == null || v === '' ? undefined : String(v))
const clean = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T

/** Shown when Google could not read a script; tm_projects keeps the status, not Google's wording. */
export const MAP_ERROR_TEXT = 'Google could not read this script with this account. Check access and retry.'

/** Gate 4: run once, with approval, before this code is deployed. */
export const CREATE_LINK_TABLE_SQL = `CREATE TABLE tm_project_accounts (
  project_id int(11) NOT NULL,
  account_email varchar(254) NOT NULL,
  added_at datetime(3) NOT NULL,
  PRIMARY KEY (project_id, account_email),
  KEY ix_tm_project_accounts_email (account_email),
  CONSTRAINT fk_tm_project_accounts_project FOREIGN KEY (project_id) REFERENCES tm_projects (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci`

let ready = false
export const resetProjectsTableCache = () => { ready = false }
/** True once tm_project_accounts exists. Only a positive answer is cached, so creating the table needs no restart. */
export async function projectsTableReady(c: Sql) {
  if (!ready) ready = Number((await run(c, "SELECT COUNT(*) AS n FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tm_project_accounts'"))[0]?.n) > 0
  return ready
}

/** ids: Script ID -> tm_projects.id. pageRows: rows this page inserted (link_source='trigger-management'). */
export type LoadedProjects = { projects: Project[]; ids: Map<string, number>; pageRows: Set<number> }

export async function loadTableProjects(c: Sql): Promise<LoadedProjects> {
  const rows = await run(c, `SELECT p.id, p.script_id, p.project_name, p.sheet_id, p.container_file_name, p.connector_hash, p.link_source,
      p.last_inventory_at, p.link_status, p.link_verified_at, a.account_email, a.added_at, s.owner_email AS sheet_owner, s.name AS sheet_name
    FROM tm_project_accounts a JOIN tm_projects p ON p.id = a.project_id LEFT JOIN tm_sheets s ON s.sheet_id = p.sheet_id
    WHERE p.script_id IS NOT NULL ORDER BY a.added_at, a.account_email`)
  const ids = new Map<string, number>(), pageRows = new Set<number>()
  for (const r of rows) { ids.set(String(r.script_id), Number(r.id)); if (r.link_source === 'trigger-management') pageRows.add(Number(r.id)) }
  const handlers = new Map<number, string[]>()
  if (ids.size) for (const r of await run(c, 'SELECT project_id, handler FROM tm_triggers WHERE project_id IN (?) AND removed_at IS NULL ORDER BY id', [[...ids.values()]])) {
    const list = handlers.get(Number(r.project_id)) || []; if (!list.includes(String(r.handler))) list.push(String(r.handler)); handlers.set(Number(r.project_id), list)
  }
  const projects = rows.map(r => {
    const email = String(r.account_email), scriptId = String(r.script_id), fns = handlers.get(Number(r.id))
    return clean<Project>({
      key: projectKey(email, scriptId), email, scriptId, name: String(r.project_name), discoveredAt: iso(r.added_at)!,
      connectorHash: text(r.connector_hash), lastInventory: iso(r.last_inventory_at), inventoryAt: iso(r.last_inventory_at),
      sheetId: text(r.sheet_id), sheetName: text(r.container_file_name) ?? text(r.sheet_name), sheetOwner: text(r.sheet_owner),
      functions: fns?.length ? [...fns] : undefined, mappedAt: iso(r.link_verified_at),
      mapError: r.link_status === 'needs_mapping' ? MAP_ERROR_TEXT : undefined,
    })
  })
  return { projects, ids, pageRows }
}

/** Table projects, plus any still waiting in the JSON row (moved into the tables on the next save). */
export function mergeLegacy(loaded: LoadedProjects, legacy: Project[]): Project[] {
  const keys = new Set(loaded.projects.map(p => p.key))
  return [...loaded.projects.map(p => ({ ...p, functions: p.functions && [...p.functions] })), ...legacy.filter(p => !keys.has(p.key))]
}

type Field = 'name' | 'sheetId' | 'sheetName' | 'sheetOwner' | 'inventoryAt' | 'mappedAt' | 'connectorHash'

/** Writes what changed between `loaded` (as read) and `after` (after the transaction's changes). */
export async function saveTableProjects(c: Sql, loaded: LoadedProjects, after: Project[]) {
  const before = new Map(loaded.projects.map(p => [p.key, p]))
  const groups = new Map<string, Project[]>()
  for (const p of after) groups.set(p.scriptId, [...(groups.get(p.scriptId) || []), p])
  for (const [scriptId, group] of groups) {
    // A field changed if any account's copy now differs from what was read (new accounts count as changed).
    const changed = (f: Field) => group.find(p => p[f] !== undefined && p[f] !== '' && p[f] !== before.get(p.key)?.[f])
    let id = loaded.ids.get(scriptId)
    if (id === undefined) {
      const found = await run(c, 'SELECT id FROM tm_projects WHERE script_id = ? LIMIT 1', [scriptId])
      if (found.length) id = Number(found[0].id) // a main-CRM row: link it, then update below
      else {
        const first = (f: Field) => group.find(p => p[f])?.[f] || null, mapped = group.find(p => p.mappedAt)
        const res = (await c.query(`INSERT INTO tm_projects (script_id, project_name, owner_email, sheet_id, container_file_name, container_type,
            connector_hash, last_inventory_at, link_status, link_verified_at, discovered_via, link_source, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'trigger-management', ?)`, [
          scriptId, group[0].name.slice(0, 200), group[0].email, first('sheetId'), first('sheetName'), first('sheetId') ? 'Sheets' : 'Unknown',
          first('connectorHash'), at(first('inventoryAt') || undefined), mapped ? (mapped.mapError ? 'needs_mapping' : 'verified') : 'unverified',
          at(mapped?.mappedAt), group.some(p => p.via === 'drive') ? 'drive' : 'manual', at(group[0].discoveredAt)]))[0] as { insertId: number }
        id = Number(res.insertId)
        for (const p of group) await addAccount(c, id, p)
        await addFunctions(c, id, group, new Set())
        await saveSheet(c, group.find(p => p.sheetId && p.sheetOwner))
        continue
      }
    }
    for (const p of group) if (!before.has(p.key)) await addAccount(c, id, p)
    const sets: string[] = [], values: unknown[] = []
    const set = (col: string, v: unknown) => { sets.push(`${col} = ?`); values.push(v) }
    const name = changed('name'), sheet = changed('sheetId'), sheetName = changed('sheetName'), inv = changed('inventoryAt'), mapped = changed('mappedAt')
    if (name) set('project_name', name.name.slice(0, 200))
    if (sheet) { set('sheet_id', sheet.sheetId); set('container_type', 'Sheets') }
    if (sheetName) set('container_file_name', sheetName.sheetName!.slice(0, 300))
    if (inv) set('last_inventory_at', at(inv.inventoryAt))
    if (mapped) { set('link_verified_at', at(mapped.mappedAt)); set('link_status', mapped.mapError ? 'needs_mapping' : 'verified') }
    if (sets.length) await c.query(`UPDATE tm_projects SET ${sets.join(', ')} WHERE id = ?`, [...values, id])
    // Connector key: on rows this page inserted, set/replace/clear it. On main-CRM rows, only fill an empty one:
    // their key belongs to the main CRM's connector and is never replaced or cleared from here.
    for (const p of group) {
      const was = before.get(p.key)?.connectorHash ?? null, now = p.connectorHash ?? null
      if (was === now) continue
      if (loaded.pageRows.has(id)) await c.query('UPDATE tm_projects SET connector_hash = ? WHERE id = ? AND (connector_hash IS NULL OR connector_hash = ?)', [now, id, was])
      else if (now) await c.query('UPDATE tm_projects SET connector_hash = ? WHERE id = ? AND connector_hash IS NULL', [now, id])
    }
    const known = new Set(group.flatMap(p => before.get(p.key)?.functions || []))
    await addFunctions(c, id, group, known)
    const owner = changed('sheetOwner') || (changed('sheetId') || changed('sheetName')) && group.find(p => p.sheetId && p.sheetOwner)
    if (owner) await saveSheet(c, owner)
  }
  // An account no longer using a script: drop only that link, never the tm_projects row.
  const kept = new Set(after.map(p => p.key))
  for (const p of loaded.projects) if (!kept.has(p.key)) {
    const id = loaded.ids.get(p.scriptId)
    if (id !== undefined) await c.query('DELETE FROM tm_project_accounts WHERE project_id = ? AND account_email = ?', [id, p.email])
  }
}

async function addAccount(c: Sql, id: number, p: Project) {
  await c.query('INSERT IGNORE INTO tm_project_accounts (project_id, account_email, added_at) VALUES (?, ?, ?)', [id, p.email, at(p.discoveredAt) || new Date()])
}
async function addFunctions(c: Sql, id: number, group: Project[], known: Set<string>) {
  const now = new Date()
  for (const handler of new Set(group.flatMap(p => p.functions || []))) if (!known.has(handler)) await c.query(
    `INSERT INTO tm_triggers (project_id, handler, type, source, first_seen_at, last_seen_at)
     SELECT ?, ?, 'unknown', 'inferred', ?, ? FROM DUAL
     WHERE NOT EXISTS (SELECT 1 FROM tm_triggers WHERE project_id = ? AND handler = ? AND removed_at IS NULL)`,
    [id, handler.slice(0, 150), now, now, id, handler.slice(0, 150)])
}
async function saveSheet(c: Sql, p?: Project) {
  if (!p?.sheetId || !p.sheetOwner) return
  await c.query(`INSERT INTO tm_sheets (sheet_id, owner_email, name, last_seen_at) VALUES (?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE owner_email = VALUES(owner_email), name = VALUES(name), last_seen_at = VALUES(last_seen_at)`,
    [p.sheetId, p.sheetOwner, (p.sheetName || '').slice(0, 255), new Date()])
}
