// Links a Script ID saved on /settings/automation/trigger-management to the shared tm_projects table.
// tm_projects is live and read by the main CRM: deploying this is a production data write (Gate 4, GATES.md).
// Only ever INSERTs a new row; a script the main CRM already has is left exactly as it is.
// Skipped when no database is configured (local file storage), since there is no tm_projects then.
import type { Project } from './model'

export type ProjectsTableResult = { table: 'off' } | { table: 'inserted' | 'exists'; id: number }
/** The slice of a mysql2 pool used here, so tests can supply a fake. */
export type Exec = { execute: (sql: string, params: unknown[]) => Promise<unknown> }

export const FIND_PROJECT_SQL = 'SELECT id FROM tm_projects WHERE script_id = ? LIMIT 1'

const dbReady = () => Boolean(process.env.DB_HOST && process.env.DB_NAME && process.env.DB_USER)

export const INSERT_PROJECT_SQL =
  "INSERT INTO tm_projects (script_id, project_name, owner_email, sheet_id, discovered_via, container_type, link_source) " +
  "VALUES (?, ?, ?, ?, 'manual', ?, 'trigger-management') " +
  // Existing row: change nothing, just return its id.
  'ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)'

export function projectRow(p: Pick<Project, 'scriptId' | 'name' | 'email' | 'sheetId'>) {
  return [p.scriptId, p.name.slice(0, 200), p.email, p.sheetId || null, p.sheetId ? 'Sheets' : 'Unknown']
}

export async function linkProjectRow(p: Pick<Project, 'scriptId' | 'name' | 'email' | 'sheetId'>, db?: Exec): Promise<ProjectsTableResult> {
  if (!db && !dbReady()) return { table: 'off' }
  const conn: Exec = db || ((await (await import('../db')).getPool()) as unknown as Exec)
  const [found] = (await conn.execute(FIND_PROJECT_SQL, [p.scriptId])) as [{ id: number }[]]
  if (found.length) return { table: 'exists', id: Number(found[0].id) }
  // ON DUPLICATE KEY only matters if another save inserted the same script between the SELECT and here.
  const [r] = (await conn.execute(INSERT_PROJECT_SQL, projectRow(p))) as [{ insertId: number }]
  return { table: 'inserted', id: Number(r.insertId) }
}
