// Groups the one-row-per-function list into Sheet › Project › Function, the way people think about it.
// Adapted from the main CRM's dashboard grouping. Pure and browser-safe.
//  - Projects attached to the same sheet share one block.
//  - A project whose sheet is unknown is its own block, never merged with another by name.
//  - A project is the script (when its Script ID is linked), else the account + project name.
export type GroupableRow = {
  key: string; email: string; projectName: string; functionName: string; status: string; snoozed: boolean
  scriptId?: string; sheetId?: string; sheetName?: string; sheetUrl: string | null; scriptUrl: string | null
  ok24: number; fail24: number
}
export type ProjectBlock<T extends GroupableRow> = { key: string; name: string; email: string; scriptUrl: string | null; linked: boolean; status: string; functions: T[]; ok24: number; fail24: number }
export type SheetGroup<T extends GroupableRow> = { key: string; name: string; isSheet: boolean; sheetUrl: string | null; ownerLabel: string; status: string; projects: ProjectBlock<T>[]; functions: T[]; ok24: number; fail24: number }

/** Worst first. A snoozed problem ranks below active problems but above healthy. */
const RANK: Record<string, number> = { Failed: 0, Missed: 1, Healthy: 4, Idle: 5 }
export const rankOf = (r: { status: string; snoozed: boolean }) => (RANK[r.status] ?? 9) + (r.snoozed && r.status !== 'Healthy' && r.status !== 'Idle' ? 2 : 0)
const worst = <R extends { status: string; snoozed: boolean }>(rows: R[]) => [...rows].sort((a, b) => rankOf(a) - rankOf(b))[0]
const sum = (rows: GroupableRow[], k: 'ok24' | 'fail24') => rows.reduce((n, r) => n + r[k], 0)

export function groupBySheet<T extends GroupableRow>(rows: T[]): SheetGroup<T>[] {
  const projectKey = (r: T) => (r.scriptId ? `script:${r.scriptId}` : `name:${r.email}|${r.projectName}`)
  const blockKey = (r: T) => (r.sheetId ? `sheet:${r.sheetId}` : `project:${projectKey(r)}`)
  const blocks = new Map<string, T[]>()
  for (const r of rows) blocks.set(blockKey(r), [...(blocks.get(blockKey(r)) ?? []), r])
  return [...blocks.entries()].map(([key, members]): SheetGroup<T> => {
    const byProject = new Map<string, T[]>()
    for (const r of members) byProject.set(projectKey(r), [...(byProject.get(projectKey(r)) ?? []), r])
    const projects = [...byProject.entries()].map(([pk, fns]): ProjectBlock<T> => {
      const sorted = [...fns].sort((a, b) => rankOf(a) - rankOf(b) || a.functionName.localeCompare(b.functionName))
      const top = worst(sorted)
      return { key: pk, name: fns[0].projectName, email: fns[0].email, scriptUrl: fns.find(f => f.scriptUrl)?.scriptUrl ?? null, linked: Boolean(fns[0].scriptId), status: top.snoozed && top.status !== 'Healthy' ? 'Snoozed' : top.status, functions: sorted, ok24: sum(fns, 'ok24'), fail24: sum(fns, 'fail24') }
    }).sort((a, b) => rankOf(worst(a.functions)) - rankOf(worst(b.functions)) || a.name.localeCompare(b.name))
    const functions = projects.flatMap(p => p.functions)
    const emails = [...new Set(members.map(m => m.email))]
    const top = worst(functions)
    return {
      key, isSheet: key.startsWith('sheet:'), name: members.find(m => m.sheetName)?.sheetName || members[0].projectName,
      sheetUrl: members.find(m => m.sheetUrl)?.sheetUrl ?? null, ownerLabel: emails.length === 1 ? emails[0] : `${emails.length} accounts`,
      status: top.snoozed && top.status !== 'Healthy' ? 'Snoozed' : top.status, projects, functions, ok24: sum(members, 'ok24'), fail24: sum(members, 'fail24'),
    }
  }).sort((a, b) => rankOf(worst(a.functions)) - rankOf(worst(b.functions)) || a.name.localeCompare(b.name))
}
