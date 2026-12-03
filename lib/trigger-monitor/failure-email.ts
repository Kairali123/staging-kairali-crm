// Error text for failed triggers, read from Google's "Summary of failures for Google Apps Script"
// emails in each connected account's own mailbox (processes.list never returns the error).
// Parser adapted from the main CRM (lib/trigger-monitor/failure-email.ts). Pure: no I/O.
import type { MonitorState } from './model'
import type { Diagnosis } from './fns'

export const SENDER = 'noreply-apps-scripts-notifications@google.com'
export type FnError = { at: string; message: string; trigger?: string }
export type EmailFailure = { projectName: string; functionName: string; at: string | null; message: string; trigger: string }

const ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': ' ' }
const text = (html: string) => html.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, ' ').replace(/&(amp|lt|gt|quot|nbsp|#39);/g, m => ENTITIES[m]).replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim()
const ZONES: Record<string, number> = { IST: 330, UTC: 0, GMT: 0, 'India Standard Time': 330, 'Indian Standard Time': 330, 'Coordinated Universal Time': 0, 'Greenwich Mean Time': 0 }

/** "12/2/26 4:57:14 PM IST" -> ISO UTC, or null when the shape or zone is not understood. */
export function parseEmailTime(value: string): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4}),? (\d{1,2}):(\d{2}):(\d{2}) (AM|PM) ([A-Za-z][A-Za-z ]{1,40})$/.exec(value.trim())
  const offset = m ? ZONES[m[8].trim()] : undefined
  if (!m || offset === undefined) return null
  const year = m[3].length === 2 ? 2000 + +m[3] : +m[3], hour = (+m[4] % 12) + (m[7] === 'PM' ? 12 : 0)
  const t = Date.UTC(year, +m[1] - 1, +m[2], hour, +m[5], +m[6]) - offset * 60000
  return Number.isNaN(t) ? null : new Date(t).toISOString()
}

/** Rows of the failure table. Null when the email is not a failure summary. */
export function parseFailureEmail(subject: string, html: string): EmailFailure[] | null {
  const s = /^Summary of failures for Google Apps Script:\s*(.+)$/.exec(subject.trim())
  if (!s) return null
  const projectName = s[1].trim().slice(0, 200)
  const rows = [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map(r => [...r[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(c => text(c[1])))
  const hi = rows.findIndex(r => r.includes('Start') && r.includes('Function') && r.includes('Error Message'))
  if (hi < 0) return null
  const [cStart, cFn, cErr, cTrig] = ['Start', 'Function', 'Error Message', 'Trigger'].map(n => rows[hi].indexOf(n))
  return rows.slice(hi + 1).filter(r => r.length === rows[hi].length && /^[\w$]{1,150}$/.test(r[cFn])).map(r => ({
    projectName, functionName: r[cFn], at: parseEmailTime(r[cStart]), message: r[cErr].slice(0, 600), trigger: cTrig >= 0 ? r[cTrig].slice(0, 40) : '',
  }))
}

/** Stores the errors on the matching trigger (same account, project and function); newest 5 kept. */
export function ingestFailures(s: MonitorState, email: string, failures: EmailFailure[], receivedAt: string) {
  let stored = 0
  for (const f of failures) {
    const fn = s.fns?.find(x => x.email === email && x.projectName === f.projectName && x.functionName === f.functionName)
    if (!fn) continue
    const at = f.at || receivedAt
    fn.errors ||= []
    if (fn.errors.some(e => e.at === at && e.message === f.message)) continue
    fn.errors.push({ at, message: f.message, trigger: f.trigger || undefined })
    fn.errors.sort((a, b) => b.at.localeCompare(a.at)); fn.errors.length = Math.min(fn.errors.length, 5)
    stored++
  }
  return stored
}

/** "at secondHTId(SencondStage:59:36)" -> "file SencondStage, line 59". */
export function errorLocation(message: string) {
  const m = /at [\w$.]+ \(([^:()]+):(\d+)(?::\d+)?\)/.exec(message) || /\(([^:()]+):(\d+)(?::\d+)?\)/.exec(message)
  return m ? `file ${m[1]}, line ${m[2]}` : null
}

/** Cause and fix read from Google's error text. First match wins; null when no rule fits. */
export function errorHint(message: string): Diagnosis {
  const where = errorLocation(message), at = where ? ` (${where})` : ''
  const open = where ? `Open the script and go to ${where}.` : 'Open Execution logs to find the failing line.'
  const rules: [RegExp, string, string[]][] = [
    [/cannot read propert(y|ies) of (undefined|null)/i, `The code used a value that was empty${at}: usually a blank cell, a missing or renamed tab/column, or an API reply without that field.`, [open, 'Check the value before using it, e.g. `if (!value) continue;` or `String(value || \'\')` before .split / .toString.', 'Compare the sheet layout (tab names, column order, headers) with what the code expects.']],
    [/exceeded maximum execution time/i, `The run hit Google's time limit${at}.`, ['Read and write the sheet in bulk (getValues / setValues once), not cell by cell.', 'Process a fixed batch per run and save where you stopped (PropertiesService).']],
    [/service invoked too many times|limit exceeded|quota/i, `A Google daily quota was reached${at}.`, ['Reduce how often the trigger runs or how many emails / fetches each run makes.', 'The quota resets after 24 hours; spread the work across runs.']],
    [/authori[sz]ation is required|do not have permission|not authori[sz]ed|access denied|permission/i, `The trigger owner is missing a permission${at}.`, ['Sign in as the trigger owner, run the function once from the editor and accept the permission prompt.', 'Check the owner still has edit access to every sheet or file the code opens.']],
    [/is not a function|is not defined|cannot find method|unexpected token|syntaxerror/i, `A code error${at}: a function or variable name is wrong, or the code was edited and broke.`, [open, 'Check recent edits around that line; fix the name or restore the previous version (File → Version history).']],
    [/request failed for|address unavailable|dns error|returned code|bad request|timeout|timed out/i, `An external website or API call failed${at}.`, ['Wrap UrlFetchApp.fetch in try/catch with muteHttpExceptions: true and 2–3 retries.', 'Check the API key, URL and the service status.']],
    [/server error|service error|service .* failed|try again/i, `A temporary Google service error${at}.`, ['Usually clears on the next run. If it repeats, add a retry with Utilities.sleep.']],
    [/range not found|coordinates of the range|out of bounds|number of (rows|columns) in the (data|range)/i, `The code read or wrote outside the sheet's data${at}: the sheet size or layout changed.`, [open, 'Use getLastRow / getLastColumn instead of fixed sizes, and check the data has the expected number of columns.']],
  ]
  const hit = rules.find(([re]) => re.test(message))
  return hit ? { cause: hit[1], steps: hit[2] } : { cause: `The script stopped with an error${at}.`, steps: [open, 'Read the error message above, fix the code, then run it once manually to confirm.'] }
}
