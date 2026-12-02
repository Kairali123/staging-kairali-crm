// Calls report model: shared by the /api/calls-report route (server) and the page (types only).
// The raw payload is { "YYYY-MM-DD": { "<employee>": { companyName, plannedData, actualData } } }.

export interface CallsEmployeeRow {
  empName: string
  company: string
  plannedCalls: number
  actualCalls: number
  dialerCalls: number
  appsheetCalls: number
  varianceCalls: number
  variancePercent: number
  newClientsPlanned: number
  newClientsActual: number
  oldClientsPlanned: number
  oldClientsActual: number
  /** Formatted 12-hour time of first Dialer login on that date, e.g. "10:19 AM". */
  firstLogin: string | null
  /** Formatted 12-hour time of last Dialer logout/activity on that date, e.g. "05:46 PM". */
  lastLogin: string | null
  /** Seconds since midnight for firstLogin (used to compute earliest/average across dates). */
  firstLoginSec: number | null
  /** Seconds since midnight for lastLogin (used to compute latest/average across dates). */
  lastLoginSec: number | null
  /** Active work duration on Dialer in seconds (talk + wait + dispo, excluding pause). */
  dialerActiveSec: number
  /** Total logged-in duration on Dialer in seconds (including pause). */
  dialerLoginSec: number
  /** Talk time on Dialer in seconds. */
  dialerTalkSec: number
  /** Ready / wait time on Dialer in seconds. */
  dialerWaitSec: number
  /** Disposition / wrap-up time on Dialer in seconds. */
  dialerDispoSec: number
  /** Break / pause duration on Dialer in seconds. */
  dialerPauseSec: number
  /** Total Dialer call attempts (connected + not connected + inbound). */
  dialerAttemptedCalls: number
  /** Normalized Dialer campaign names active during this employee's session on that date. */
  dialerCampaigns: string[]
}

export interface CallsDateGroup {
  date: string          // "2024-02-21"
  displayDate: string   // "21 Feb 2024"
  month: string         // "FEBRUARY"
  year: string          // "2024"
  employees: CallsEmployeeRow[]
  totalPlanned: number
  totalActual: number
  totalDialer: number
  totalAppsheet: number
  totalVariance: number
  totalNewPlanned: number
  totalNewActual: number
  totalOldPlanned: number
  totalOldActual: number
  totalDialerActiveSec: number
  dialerLoggedInCount: number
  earliestFirstLogin: string | null
  latestLastLogin: string | null
}

// Flat row per employee + month + year + company, used by filters, KPIs and the graph view.
export interface CallsRow {
  empName: string
  company: string
  month: string
  year: string
  plannedCalls: number
  actualCalls: number
  dialerCalls: number
  appsheetCalls: number
  varianceCalls: number
  variancePercent: number
  newClientsPlanned: number
  oldClientsPlanned: number
  newClientsActual: number
  oldClientsActual: number
  dialerActiveSec: number
  dialerLoginSec: number
  dialerTalkSec: number
  dialerWaitSec: number
  dialerDispoSec: number
  dialerPauseSec: number
  dialerAttemptedCalls: number
  dialerLoginDays: number
  firstLogin: string | null
  lastLogin: string | null
  firstLoginSecSum: number
  firstLoginCount: number
  lastLoginSecSum: number
  lastLoginCount: number
  rank?: number
}

export interface CallsReport {
  callsData: CallsRow[]
  dateGroups: CallsDateGroup[]
}

const MONTH_NAMES = [
  'JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE',
  'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER',
]
const MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function formatDisplayDate(dateStr: string): string {
  const [y, m, d] = dateStr.split('-')
  return `${d} ${MONTH_ABBR[parseInt(m, 10) - 1]} ${y}`
}

const num = (v: unknown) => {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

const optSec = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) && n >= 0 ? n : null
}

/** Converts seconds-since-midnight (0..86399) to "hh:mm AM/PM". */
export function secToClock12(sec: number | null | undefined): string | null {
  if (sec === null || sec === undefined || !Number.isFinite(sec) || sec < 0) return null
  const totalMin = Math.round(sec / 60) % (24 * 60)
  const h24 = Math.floor(totalMin / 60)
  const mins = totalMin % 60
  const period = h24 >= 12 ? 'PM' : 'AM'
  const h12 = h24 % 12 || 12
  return `${String(h12).padStart(2, '0')}:${String(mins).padStart(2, '0')} ${period}`
}

/** Formats duration in seconds as "Xh Ym" or "Ym". */
export function formatWorkDuration(sec: number | null | undefined): string {
  if (!sec || !Number.isFinite(sec) || sec <= 0) return '0m'
  const totalMin = Math.max(1, Math.round(sec / 60))
  const h = Math.floor(totalMin / 60)
  const m = totalMin % 60
  if (h <= 0) return `${m}m`
  return m > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${h}h 00m`
}

export function buildCallsReport(json: Record<string, Record<string, any>>): CallsReport {
  const groups: CallsDateGroup[] = []
  const flat = new Map<string, CallsRow>()

  for (const dateStr of Object.keys(json).sort()) {
    const [y, m] = dateStr.split('-')
    const monthName = MONTH_NAMES[parseInt(m, 10) - 1]
    if (!monthName) continue // not a date key
    const employees: CallsEmployeeRow[] = []

    for (const [empName, data] of Object.entries(json[dateStr] || {})) {
      const company = (data?.companyName ?? '').toString().trim().toUpperCase().replace(/\s+/g, '')
      const plannedCalls = num(data?.plannedData?.totalPlannedCalls)
      const hasSplit = data?.actualData?.dialerCalls !== undefined || data?.actualData?.appsheetCalls !== undefined
      const dialerCalls = num(data?.actualData?.dialerCalls)
      const appsheetCalls = num(data?.actualData?.appsheetCalls)
      const actualCalls = hasSplit ? (dialerCalls + appsheetCalls) : num(data?.actualData?.totalActualCalls)
      const newClientsPlanned = num(data?.plannedData?.breakdown?.newClientCalls)
      const oldClientsPlanned = num(data?.plannedData?.breakdown?.oldClientCalls)
      const newClientsActual = num(data?.actualData?.breakdown?.newClientCalls)
      const oldClientsActual = num(data?.actualData?.breakdown?.oldClientCalls)
      const varianceCalls = actualCalls - plannedCalls
      const variancePercent = plannedCalls !== 0 ? (varianceCalls / plannedCalls) * 100 : 0

      const session = data?.actualData?.dialerSession
      const firstLoginSec = optSec(session?.firstLoginSec)
      const lastLoginSec = optSec(session?.lastLoginSec)
      const firstLogin = typeof session?.firstLogin === 'string' && session.firstLogin.trim()
        ? session.firstLogin.trim()
        : secToClock12(firstLoginSec)
      const lastLogin = typeof session?.lastLogin === 'string' && session.lastLogin.trim()
        ? session.lastLogin.trim()
        : secToClock12(lastLoginSec)
      const dialerActiveSec = num(session?.activeWorkSec)
      const dialerLoginSec = num(session?.loginDurationSec)
      const dialerTalkSec = num(session?.talkSec)
      const dialerWaitSec = num(session?.waitSec)
      const dialerDispoSec = num(session?.dispoSec)
      const dialerPauseSec = num(session?.pauseSec)
      const dialerAttemptedCalls = num(session?.attemptedCalls)
      const dialerCampaigns = Array.isArray(session?.campaigns)
        ? session.campaigns.filter((c: unknown): c is string => typeof c === 'string' && c.trim().length > 0)
        : []
      const hasDialerSession = firstLogin !== null || lastLogin !== null || dialerActiveSec > 0 || dialerLoginSec > 0

      employees.push({
        empName, company,
        plannedCalls, actualCalls, dialerCalls, appsheetCalls, varianceCalls, variancePercent,
        newClientsPlanned, newClientsActual, oldClientsPlanned, oldClientsActual,
        firstLogin, lastLogin, firstLoginSec, lastLoginSec,
        dialerActiveSec, dialerLoginSec,
        dialerTalkSec, dialerWaitSec, dialerDispoSec, dialerPauseSec,
        dialerAttemptedCalls, dialerCampaigns,
      })

      const key = `${empName}||${monthName}||${y}||${company}`
      const existing = flat.get(key)
      if (existing) {
        existing.plannedCalls += plannedCalls
        existing.actualCalls += actualCalls
        existing.dialerCalls += dialerCalls
        existing.appsheetCalls += appsheetCalls
        existing.newClientsPlanned += newClientsPlanned
        existing.oldClientsPlanned += oldClientsPlanned
        existing.newClientsActual += newClientsActual
        existing.oldClientsActual += oldClientsActual
        existing.dialerActiveSec += dialerActiveSec
        existing.dialerLoginSec += dialerLoginSec
        existing.dialerTalkSec += dialerTalkSec
        existing.dialerWaitSec += dialerWaitSec
        existing.dialerDispoSec += dialerDispoSec
        existing.dialerPauseSec += dialerPauseSec
        existing.dialerAttemptedCalls += dialerAttemptedCalls
        if (hasDialerSession) existing.dialerLoginDays += 1
        if (firstLoginSec !== null) {
          existing.firstLoginSecSum += firstLoginSec
          existing.firstLoginCount += 1
          existing.firstLogin = secToClock12(existing.firstLoginSecSum / existing.firstLoginCount)
        }
        if (lastLoginSec !== null) {
          existing.lastLoginSecSum += lastLoginSec
          existing.lastLoginCount += 1
          existing.lastLogin = secToClock12(existing.lastLoginSecSum / existing.lastLoginCount)
        }
        existing.varianceCalls = existing.actualCalls - existing.plannedCalls
        existing.variancePercent = existing.plannedCalls !== 0 ? (existing.varianceCalls / existing.plannedCalls) * 100 : 0
      } else {
        flat.set(key, {
          empName, company, month: monthName, year: y,
          plannedCalls, actualCalls, dialerCalls, appsheetCalls, varianceCalls, variancePercent,
          newClientsPlanned, oldClientsPlanned,
          newClientsActual, oldClientsActual,
          dialerActiveSec,
          dialerLoginSec,
          dialerTalkSec,
          dialerWaitSec,
          dialerDispoSec,
          dialerPauseSec,
          dialerAttemptedCalls,
          dialerLoginDays: hasDialerSession ? 1 : 0,
          firstLogin,
          lastLogin,
          firstLoginSecSum: firstLoginSec ?? 0,
          firstLoginCount: firstLoginSec !== null ? 1 : 0,
          lastLoginSecSum: lastLoginSec ?? 0,
          lastLoginCount: lastLoginSec !== null ? 1 : 0,
        })
      }
    }

    const sum = (pick: (e: CallsEmployeeRow) => number) => employees.reduce((s, e) => s + pick(e), 0)
    const firstSecs = employees.map(e => e.firstLoginSec).filter((v): v is number => v !== null)
    const lastSecs = employees.map(e => e.lastLoginSec).filter((v): v is number => v !== null)
    const loggedIn = employees.filter(e => e.firstLogin !== null || e.dialerActiveSec > 0).length

    groups.push({
      date: dateStr,
      displayDate: formatDisplayDate(dateStr),
      month: monthName,
      year: y,
      employees,
      totalPlanned: sum(e => e.plannedCalls),
      totalActual: sum(e => e.actualCalls),
      totalDialer: sum(e => e.dialerCalls),
      totalAppsheet: sum(e => e.appsheetCalls),
      totalVariance: sum(e => e.varianceCalls),
      totalNewPlanned: sum(e => e.newClientsPlanned),
      totalNewActual: sum(e => e.newClientsActual),
      totalOldPlanned: sum(e => e.oldClientsPlanned),
      totalOldActual: sum(e => e.oldClientsActual),
      totalDialerActiveSec: sum(e => e.dialerActiveSec),
      dialerLoggedInCount: loggedIn,
      earliestFirstLogin: firstSecs.length ? secToClock12(Math.min(...firstSecs)) : null,
      latestLastLogin: lastSecs.length ? secToClock12(Math.max(...lastSecs)) : null,
    })
  }

  return { callsData: Array.from(flat.values()), dateGroups: groups }
}
