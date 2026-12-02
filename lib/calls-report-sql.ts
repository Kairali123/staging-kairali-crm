// SQL source for the calls report: combines Dialer + Calling AppSheet actual calls with Planned targets
// and per-day Dialer login window + active work duration.
//
//   Planned          -> Sales_Target_Set_V2_New.new_number_of_calls / existing_number_of_calls
//   Actual (Dialer)  -> agent_stats_database_master_2.total_in_calls + connected_out_calls
//   Dialer Session   -> agent_stats_database_master_2.login_date_time (First Login),
//                       logout_date_time (Last Login/Logout), working_duration (Active Work Time)
//   Actual (AppSheet)-> lead_fms (employee AppSheet tabs, excluding 'DailShree Received Sheet'),
//                       with daily_workdone_call_followup fallback for live/unsynced dates
//   Total Actual     -> Dialer + AppSheet
import { getPool } from './db'

type DialerSessionRaw = {
  firstLogin: string | null
  lastLogin: string | null
  firstLoginSec: number | null
  lastLoginSec: number | null
  activeWorkSec: number
  loginDurationSec: number
  talkSec: number
  waitSec: number
  dispoSec: number
  pauseSec: number
  attemptedCalls: number
  campaigns: string[]
}

type Cell = {
  companyName: string | undefined
  plannedData: { totalPlannedCalls: number; breakdown: { newClientCalls: number; oldClientCalls: number } }
  actualData: {
    totalActualCalls: number
    dialerCalls: number
    appsheetCalls: number
    dialerSession?: DialerSessionRaw
    breakdown: { newClientCalls: number; oldClientCalls: number }
  }
}
export type CallsSourcePayload = Record<string, Record<string, Cell>>

const NAME_COMPANY_MAP: Record<string, string> = {
  'Mani': 'KAPPL', 'Ramadasan': 'KAPPL', 'Akshay Warrier': 'KAPPL',
  'Amit Chander': 'KAPPL', 'Kavita': 'KAPPL', 'Deepika': 'KAPPL',
  'Kirpal Singh': 'KTAHV', 'Kashish Gupta': 'KAPPL', 'Nisha Sahni': 'KAPPL',
  'Vaishali Shrivastava': 'KAPPL', 'Monika Bhan': 'KAPPL', 'Nisha G': 'KTAHV', 'Anjali Sharma': 'KAPPL',
  'Archit Rajvanshi': 'KTAHV', 'Garvit Sachdeva': 'KTAHV', 'Simran Kaur': 'KAPPL', 'Puneet Endlay': 'KAPPL',
  'Namita Tandi': 'KTAHV', 'Nibin Kumar': 'KTAHV', 'Dr. Leitanthem Niru Devi': 'KAPPL',
  'Karuna Seth': 'KAPPL',
}

// Static daily planned fallback ONLY for the current IST date when Sales_Target_Set_V2_New
// has not yet populated a planned target for that employee's current week.
// Once actual planned calls arrive in Sales_Target_Set_V2_New (p.total > 0), that auto value replaces this.
// Pushpanshu Kumar (total 40) follows the report's standard 50/50 KTAHV (20) + KAPPL (20) split.
export const CURRENT_DATE_STATIC_PLANNED: Record<string, number> = {
  'Sadik Rehman': 56,
  'Pushpanshu Kumar (KTAHV)': 20,
  'Pushpanshu Kumar (KAPPL)': 20,
  'Karuna Seth': 56,
  'Harpal Singh': 38,
  'Zaki Ahmed': 38,
  'Levil Kumar': 56,
  'Dr. Leitanthem Niru Devi': 56,
}

export function getCurrentIstDateKey(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}

export function resolvePlannedForDate(
  emp: string,
  dateKey: string,
  todayKey: string,
  autoPlanned: { total: number; nbd: number; old: number } | undefined
): { total: number; nbd: number; old: number } {
  if (autoPlanned && autoPlanned.total > 0) {
    return autoPlanned
  }
  if (dateKey === todayKey && CURRENT_DATE_STATIC_PLANNED[emp] !== undefined) {
    const fallback = CURRENT_DATE_STATIC_PLANNED[emp]
    return { total: fallback, nbd: 0, old: 0 }
  }
  return {
    total: autoPlanned?.total ?? 0,
    nbd: autoPlanned?.nbd ?? 0,
    old: autoPlanned?.old ?? 0,
  }
}

// MASTER-3 company text -> the single company the report uses.
const COMPANY_PRIORITY: Record<string, string> = {
  'KTAHV': 'KTAHV',
  'KTAHV , KAPPL': 'KAPPL',
  'VILLARAAG , KTAHV': 'VILLARAAG',
  'VILLARAAG , KTAHV , KAPPL': 'KTAHV',
  'KAPPL': 'KAPPL',
  'KTAHV , VILLARAAG': 'KTAHV',
  'VILLARAAG': 'VILLARAAG',
}

// Normalizes agent / tab names across Dialer (MASTER-2) and Calling AppSheet (lead_fms / followup).
const NAME_NORMALIZE: Record<string, string> = {
  'Dr Taniya Singh': 'Dr. Taniya Singh',
  'Dr Leitanthem Niru Devi': 'Dr. Leitanthem Niru Devi',
  'SADIK': 'Sadik Rehman',
  'PAWAN': 'Pawan Kamra',
  'PUSHPANSHU': 'Pushpanshu Kumar',
  'AMIT': 'Amit Chander',
}

const PUSHPANSHU = 'Pushpanshu Kumar'
const PUSHPANSHU_KTAHV = 'Pushpanshu Kumar (KTAHV)'
const PUSHPANSHU_KAPPL = 'Pushpanshu Kumar (KAPPL)'

// Known 7-digit DialShree campaign IDs -> clean campaign name (covers legacy numeric-only 2024 rows too).
const CAMPAIGN_ID_MAP: Record<string, string> = {
  '1952069': 'KTAHV SALES',
  '3188322': 'KAPPL SALES',
  '2636490': 'CRR SALES',
  '1602189': 'VILLARAAG NBD SALES',
  '9210949': 'VILLARAAG CRR SALES',
  '1895925': 'KTAHV CRR SALES',
  '5360814': 'COLD CALLING',
  '3478520': 'KTAHV COLD CALLING',
  '7862766': 'KAIRALI_GROUP',
  '4846776': 'KAIRALI_INTERNATIONAL',
  '2304280': 'INTERNATIONAL KTAHV NBD B2C SALES',
  '7753340': 'INTERNATIONAL KTAHV CRR B2C SALES',
  '7548326': 'INTERNATIONAL KTAHV NBD B2B SALES',
  '2256941': 'INTERNATIONAL KTAHV CRR B2B SALES',
  '5182670': 'INTERNATIONAL KAPPL NBD B2C SALES',
  '6564477': 'INTERNATIONAL KAPPL CRR B2C SALES',
  '2270288': 'INTERNATIONAL KAPPL NBD B2B SALES',
  '4180275': 'INTERNATIONAL KAPPL CRR B2B SALES',
  '4297892': 'INTERNATIONAL VILLARAAG NBD B2C SALES',
  '8564458': 'INTERNATIONAL VILLARAAG CRR B2C SALES',
  '8562059': 'INTERNATIONAL VILLARAAG NBD B2B SALES',
  '2695541': 'INTERNATIONAL VILLARAAG CRR B2B SALES',
}

export function parseDialerCampaigns(raw: unknown): string[] {
  const str = String(raw ?? '').trim()
  if (!str || /^campaigns$/i.test(str) || str.includes('e+')) return []

  const result: string[] = []
  const add = (name: string) => {
    const cleaned = name.replace(/\s+/g, ' ').trim().toUpperCase()
    if (cleaned && cleaned !== 'CAMPAIGNS' && !result.includes(cleaned)) {
      result.push(cleaned)
    }
  }

  // Collapse Indian digit-grouping commas (e.g. "1,95,20,69,53,60,814" -> "19520695360814")
  const normalized = str.replace(/(?<=\d),(?=\d)/g, '')

  // 1. Explicit "<id> - <CAMPAIGN NAME>" pairs (handles future new campaigns automatically)
  const namedRegex = /(\d{6,8})\s*-\s*([A-Za-z][A-Za-z0-9_ ]*?)(?=\s*(?:[,|]|\s-\s*\d{6,8}|$))/g
  let m: RegExpExecArray | null
  while ((m = namedRegex.exec(normalized)) !== null) {
    add(CAMPAIGN_ID_MAP[m[1]] || m[2])
  }

  // 2. Any 7-digit campaign IDs (including concatenated legacy IDs like "19520693188322")
  const digitRuns = normalized.match(/\d{7,}/g) ?? []
  for (const run of digitRuns) {
    for (let i = 0; i + 7 <= run.length; i += 7) {
      const code = run.slice(i, i + 7)
      if (CAMPAIGN_ID_MAP[code]) add(CAMPAIGN_ID_MAP[code])
    }
  }

  return result
}

const cleanName = (v: unknown) => String(v ?? '').trim().replace(/\s+/g, ' ')
const normalizeAgent = (v: unknown) => {
  const raw = cleanName(v)
  return NAME_NORMALIZE[raw] || NAME_NORMALIZE[raw.toUpperCase()] || raw
}
const toCalls = (v: unknown) => {
  const n = Math.round(parseFloat(String(v)) || 0)
  return Number.isFinite(n) ? n : 0
}
const toOptSec = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null
}

// ISO "year-week" for a YYYY-MM-DD key, e.g. "2026-44" (same arithmetic as the script's getYearWeek).
export function getYearWeek(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number)
  const date = new Date(Date.UTC(y, m - 1, d))
  date.setUTCDate(date.getUTCDate() + 4 - (date.getUTCDay() || 7))
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1))
  const weekNo = Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7)
  return `${date.getUTCFullYear()}-${weekNo}`
}

type Planned = { total: number; nbd: number; old: number }

function addEmployeeCalls(
  byDate: Map<string, Map<string, number>>,
  dateKey: string,
  name: string,
  calls: number,
  overwrite = false
) {
  if (!dateKey || !name) return
  let day = byDate.get(dateKey)
  if (!day) byDate.set(dateKey, (day = new Map()))
  if (name === PUSHPANSHU) {
    const c1 = Math.round(calls / 2)
    const c2 = calls - c1
    day.set(PUSHPANSHU_KTAHV, overwrite ? c1 : (day.get(PUSHPANSHU_KTAHV) ?? 0) + c1)
    day.set(PUSHPANSHU_KAPPL, overwrite ? c2 : (day.get(PUSHPANSHU_KAPPL) ?? 0) + c2)
  } else {
    day.set(name, overwrite ? calls : (day.get(name) ?? 0) + calls)
  }
}

export async function getCallsSourceFromSql(): Promise<CallsSourcePayload> {
  const pool = await getPool()

  const [
    [plannedRows],
    [dialerRows],
    [appsheetHistRows],
    [appsheetLiveRows],
  ]: any = await Promise.all([
    pool.query(
      `SELECT sales_user_name AS emp, DATE_FORMAT(\`date\`, '%Y-%m-%d') AS d,
              new_number_of_calls AS new_calls, existing_number_of_calls AS old_calls
         FROM Sales_Target_Set_V2_New
        WHERE sales_user_name IS NOT NULL AND TRIM(sales_user_name) <> '' AND \`date\` IS NOT NULL
        ORDER BY \`date\`, sales_id`
    ),
    pool.query(
      `SELECT DATE_FORMAT(\`date\`, '%Y-%m-%d') AS d, user_name AS emp, company, campaigns,
              total_calls, total_in_calls, connected_out_calls,
              TIME_FORMAT(login_date_time, '%h:%i %p') AS first_login,
              TIME_TO_SEC(TIME(login_date_time)) AS first_login_sec,
              TIME_FORMAT(logout_date_time, '%h:%i %p') AS last_login,
              TIME_TO_SEC(TIME(logout_date_time)) AS last_login_sec,
              COALESCE(TIME_TO_SEC(working_duration), 0) AS active_work_sec,
              COALESCE(TIME_TO_SEC(login_time), 0) AS login_duration_sec,
              COALESCE(TIME_TO_SEC(talk), 0) AS talk_sec,
              COALESCE(TIME_TO_SEC(wait), 0) AS wait_sec,
              COALESCE(TIME_TO_SEC(\`dispo\`), 0) AS dispo_sec,
              COALESCE(TIME_TO_SEC(pause), 0) AS pause_sec
         FROM agent_stats_database_master_2
        WHERE \`date\` IS NOT NULL AND user_name IS NOT NULL AND TRIM(user_name) <> ''
        ORDER BY \`date\`, id`
    ),
    // Range predicate on indexed sheet_name skips 'DailShree Received Sheet' via idx_sheet_name.
    // Swaps DD/MM/YYYY dates that were stored as YYYY-DD-MM when day <= 12 (either future vs CURDATE
    // or actual_time dated more than 1 day after the DB row's created_at insert timestamp).
    pool.query(
      `SELECT
          CASE
            WHEN DAY(actual_time) <= 12
             AND (
               DATE(actual_time) > CURDATE()
               OR (created_at IS NOT NULL AND DATE(actual_time) > DATE_ADD(DATE(created_at), INTERVAL 1 DAY))
             )
              THEN CONCAT(YEAR(actual_time), '-', LPAD(DAY(actual_time), 2, '0'), '-', LPAD(MONTH(actual_time), 2, '0'))
            ELSE DATE_FORMAT(actual_time, '%Y-%m-%d')
          END AS d,
          sheet_name,
          Assign_To_MR_Main_Agent_Name AS emp,
          COUNT(*) AS calls
         FROM lead_fms
        WHERE (sheet_name < 'DailShree Received Sheet' OR sheet_name > 'DailShree Received Sheet')
          AND actual_time IS NOT NULL
          AND actual_time >= '2024-02-01'
        GROUP BY d, sheet_name, emp`
    ),
    pool.query(
      `SELECT DATE_FORMAT(\`date\`, '%Y-%m-%d') AS d, name AS emp, total_calls_done AS calls
         FROM daily_workdone_call_followup
        WHERE \`date\` IS NOT NULL
          AND name IS NOT NULL AND TRIM(name) <> ''
          AND total_calls_done > 0
          AND updated_at IS NOT NULL
        ORDER BY \`date\`, id`
    ),
  ])

  // MASTER-3 equivalent: the latest non-empty company text recorded for each person.
  const master3: Record<string, string> = {}
  const dialerByDate = new Map<string, Map<string, number>>()
  const sessionByDate = new Map<string, Map<string, DialerSessionRaw>>()

  for (const r of dialerRows) {
    const name = normalizeAgent(r.emp)
    const companyText = String(r.company ?? '').trim()
    if (companyText) master3[name] = companyText

    const calls = toCalls((parseFloat(r.connected_out_calls) || 0) + (parseFloat(r.total_in_calls) || 0))
    addEmployeeCalls(dialerByDate, r.d, name, calls, true)

    const firstLogin = r.first_login ? String(r.first_login).trim() : null
    const lastLogin = r.last_login ? String(r.last_login).trim() : null
    const firstLoginSec = toOptSec(r.first_login_sec)
    const lastLoginSec = toOptSec(r.last_login_sec)
    const activeWorkSec = toCalls(r.active_work_sec)
    const loginDurationSec = toCalls(r.login_duration_sec)
    const talkSec = toCalls(r.talk_sec)
    const waitSec = toCalls(r.wait_sec)
    const dispoSec = toCalls(r.dispo_sec)
    const pauseSec = toCalls(r.pause_sec)
    const attemptedCalls = toCalls(r.total_calls)
    const campaigns = parseDialerCampaigns(r.campaigns)

    let sDay = sessionByDate.get(r.d)
    if (!sDay) sessionByDate.set(r.d, (sDay = new Map()))
    if (name === PUSHPANSHU) {
      const a1 = Math.round(activeWorkSec / 2)
      const l1 = Math.round(loginDurationSec / 2)
      const t1 = Math.round(talkSec / 2)
      const w1 = Math.round(waitSec / 2)
      const d1 = Math.round(dispoSec / 2)
      const p1 = Math.round(pauseSec / 2)
      const att1 = Math.round(attemptedCalls / 2)
      sDay.set(PUSHPANSHU_KTAHV, {
        firstLogin, lastLogin, firstLoginSec, lastLoginSec,
        activeWorkSec: a1, loginDurationSec: l1,
        talkSec: t1, waitSec: w1, dispoSec: d1, pauseSec: p1,
        attemptedCalls: att1,
        campaigns,
      })
      sDay.set(PUSHPANSHU_KAPPL, {
        firstLogin, lastLogin, firstLoginSec, lastLoginSec,
        activeWorkSec: activeWorkSec - a1, loginDurationSec: loginDurationSec - l1,
        talkSec: talkSec - t1, waitSec: waitSec - w1, dispoSec: dispoSec - d1, pauseSec: pauseSec - p1,
        attemptedCalls: attemptedCalls - att1,
        campaigns,
      })
    } else {
      sDay.set(name, {
        firstLogin, lastLogin, firstLoginSec, lastLoginSec,
        activeWorkSec, loginDurationSec,
        talkSec, waitSec, dispoSec, pauseSec,
        attemptedCalls,
        campaigns,
      })
    }
  }

  // AppSheet calls per date per person: historical from lead_fms, with daily_workdone_call_followup fallback for dates not in lead_fms.
  const appsheetByDate = new Map<string, Map<string, number>>()
  const leadFmsDates = new Set<string>()
  for (const r of appsheetHistRows) {
    const dateKey = String(r.d ?? '')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey) || dateKey < '2024-02-01') continue
    const name = normalizeAgent(r.emp || r.sheet_name)
    const calls = toCalls(r.calls)
    if (calls <= 0) continue
    leadFmsDates.add(dateKey)
    addEmployeeCalls(appsheetByDate, dateKey, name, calls, false)
  }

  for (const r of appsheetLiveRows) {
    const dateKey = String(r.d ?? '')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey) || leadFmsDates.has(dateKey)) continue
    const name = normalizeAgent(r.emp)
    const calls = toCalls(r.calls)
    if (calls <= 0) continue
    addEmployeeCalls(appsheetByDate, dateKey, name, calls, true)
  }

  // Planned per person per ISO week (the last row of the week wins) + the employee list.
  const employees: string[] = []
  const seen = new Set<string>()
  const plannedByEmpWeek = new Map<string, Map<string, Planned>>()
  const setPlanned = (emp: string, dateKey: string, nbd: number, old: number) => {
    if (!seen.has(emp)) { seen.add(emp); employees.push(emp) }
    let weeks = plannedByEmpWeek.get(emp)
    if (!weeks) plannedByEmpWeek.set(emp, (weeks = new Map()))
    weeks.set(getYearWeek(dateKey), { total: nbd + old, nbd, old })
  }
  for (const r of plannedRows) {
    const emp = normalizeAgent(r.emp)
    const nbd = toCalls(r.new_calls)
    const old = toCalls(r.old_calls)
    if (emp === PUSHPANSHU) {
      const n1 = Math.round(nbd / 2)
      const o1 = Math.round(old / 2)
      setPlanned(PUSHPANSHU_KTAHV, r.d, n1, o1)
      setPlanned(PUSHPANSHU_KAPPL, r.d, nbd - n1, old - o1)
    } else {
      setPlanned(emp, r.d, nbd, old)
    }
  }
  // Ensure static-fallback users exist in the roster even if they had no historical planned rows.
  for (const staticEmp of Object.keys(CURRENT_DATE_STATIC_PLANNED)) {
    if (!seen.has(staticEmp)) {
      seen.add(staticEmp)
      employees.push(staticEmp)
    }
  }

  // Company per planned person: fixed map -> "(KTAHV)/(KAPPL)" suffix -> MASTER-3 -> "".
  const companyOf: Record<string, string | undefined> = {}
  for (const emp of employees) {
    const base = emp.replace(' (KAPPL)', '').replace(' (KTAHV)', '')
    if (NAME_COMPANY_MAP[base]) companyOf[emp] = NAME_COMPANY_MAP[base]
    else if (emp.includes('(KTAHV)')) companyOf[emp] = 'KTAHV'
    else if (emp.includes('(KAPPL)')) companyOf[emp] = 'KAPPL'
    else if (master3[emp]) companyOf[emp] = COMPANY_PRIORITY[master3[emp]]
    else companyOf[emp] = ''
  }

  const todayKey = getCurrentIstDateKey()
  const allDates = Array.from(new Set([...dialerByDate.keys(), ...appsheetByDate.keys(), todayKey])).sort()
  const finalData: CallsSourcePayload = {}
  for (const dateKey of allDates) {
    const week = getYearWeek(dateKey)
    const dialerDay = dialerByDate.get(dateKey)
    const appsheetDay = appsheetByDate.get(dateKey)
    const sessionDay = sessionByDate.get(dateKey)
    const day: Record<string, Cell> = (finalData[dateKey] = {})
    for (const emp of employees) {
      const p = resolvePlannedForDate(emp, dateKey, todayKey, plannedByEmpWeek.get(emp)?.get(week))
      const dialer = dialerDay?.get(emp) ?? 0
      const appsheet = appsheetDay?.get(emp) ?? 0
      const totalActual = dialer + appsheet
      const dialerSession = sessionDay?.get(emp)
      day[emp] = {
        companyName: companyOf[emp],
        plannedData: {
          totalPlannedCalls: p.total,
          breakdown: { newClientCalls: p.nbd, oldClientCalls: p.old },
        },
        actualData: {
          totalActualCalls: totalActual,
          dialerCalls: dialer,
          appsheetCalls: appsheet,
          dialerSession,
          breakdown: { newClientCalls: totalActual, oldClientCalls: 0 },
        },
      }
    }
  }
  return finalData
}
