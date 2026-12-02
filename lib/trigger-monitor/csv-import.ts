// Bulk "link scripts" from a CSV, adapted from the main CRM's registry import. Pure: parse + validate only.
// Columns (header names are flexible): account (owner email), script (Script ID or any script URL), project_name (optional).
// Nothing is matched by name: a script is linked only from the exact ID in the file, and Google then confirms its
// title, sheet and functions.
export const MAX_ROWS = 500
const MAX_CSV = 500_000
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const HEADERS: Record<'account' | 'script' | 'name', string[]> = {
  account: ['account', 'owner_email', 'owner', 'email', 'trigger_owner'],
  script: ['script', 'script_id', 'script_url', 'script_link', 'apps_script_project'],
  name: ['project_name', 'project', 'name', 'title'],
}
export const CSV_TEMPLATE = 'account,script,project_name\nowner@kairali.com,https://script.google.com/home/projects/PASTE_SCRIPT_ID/edit,Leads automation\n'

/** RFC-4180-style CSV: quoted cells, doubled quotes, CRLF or LF, BOM. */
export function parseCsv(text: string): string[][] {
  if (text.length > MAX_CSV) throw Error('The file is too large (maximum 500 KB).')
  const rows: string[][] = [], input = text.replace(/^﻿/, '')
  let row: string[] = [], cell = '', quoted = false
  for (let i = 0; i < input.length; i++) {
    const c = input[i]
    if (quoted) { if (c === '"') { if (input[i + 1] === '"') { cell += '"'; i++ } else quoted = false } else cell += c }
    else if (c === '"') quoted = true
    else if (c === ',') { row.push(cell); cell = '' }
    else if (c === '\n' || c === '\r') { if (c === '\r' && input[i + 1] === '\n') i++; row.push(cell); cell = ''; if (row.some(x => x.trim())) rows.push(row); row = [] }
    else cell += c
  }
  row.push(cell); if (row.some(x => x.trim())) rows.push(row)
  return rows
}

export const scriptIdFromText = (input: string) => {
  const t = input.trim(), m = t.match(/\/(?:home\/projects|d|projects)\/([\w-]{10,200})/)
  return m ? m[1] : /^[\w-]{10,200}$/.test(t) ? t : null
}

export type CsvRow = { line: number; account: string; scriptId: string | null; name: string; status: 'new' | 'exists' | 'error'; errors: string[] }

/** Validates every row against the registered accounts and already-linked scripts. */
export function previewScriptCsv(text: string, accounts: string[], linkedKeys: Set<string>): CsvRow[] {
  const table = parseCsv(text)
  if (table.length < 2) throw Error('The file needs a header row and at least one row.')
  if (table.length > MAX_ROWS + 1) throw Error(`Too many rows (maximum ${MAX_ROWS}).`)
  const head = table[0].map(h => h.trim().toLowerCase().replace(/[\s-]+/g, '_'))
  const col = (k: keyof typeof HEADERS) => head.findIndex(h => HEADERS[k].includes(h))
  const idx = { account: col('account'), script: col('script'), name: col('name') }
  if (idx.account < 0) throw Error('Missing a column named "account" (the Google account that owns the trigger).')
  if (idx.script < 0) throw Error('Missing a column named "script" (Script ID or script URL).')
  const known = new Set(accounts), seen = new Set<string>()
  return table.slice(1).map((r, i): CsvRow => {
    const errors: string[] = []
    const account = (r[idx.account] ?? '').trim().toLowerCase(), rawScript = (r[idx.script] ?? '').trim(), name = idx.name >= 0 ? (r[idx.name] ?? '').trim().slice(0, 200) : ''
    if (!EMAIL.test(account)) errors.push('account is not a valid email')
    else if (!known.has(account)) errors.push('account is not added on this page yet')
    const scriptId = scriptIdFromText(rawScript)
    if (!scriptId) errors.push('script is not a Script ID or Apps Script project URL')
    const key = `${account}:${scriptId}`
    if (scriptId && seen.has(key)) errors.push('duplicate of an earlier row')
    if (scriptId) seen.add(key)
    return { line: i + 2, account, scriptId, name, status: errors.length ? 'error' : linkedKeys.has(key) ? 'exists' : 'new', errors }
  })
}
