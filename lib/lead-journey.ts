// Lead journey lookup for /lead-search. Column names follow the live schema:
// master_buffer (lead_id, Name_of_Client, Email_Id, Data_Source, …) joined to staging_buffer_new,
// followup_activity by lead_id, and KServe qualification from ai_voice_leads_received.
// KServe is a separate lookup on purpose: that table uses a different collation than master_buffer,
// so joining them throws ER_CANT_AGGREGATE_2COLLATIONS.

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

export function safeDate(val: any, fallback = ''): string {
  if (val === null || val === undefined || val === '') return fallback
  try {
    if (val instanceof Date) {
      return isNaN(val.getTime()) ? fallback : val.toISOString()
    }
    const s = String(val).trim()
    if (!s || s.startsWith('0000-00-00')) return fallback

    // Parse DD/MM/YYYY (or DD-MM-YYYY) with optional time in Asia/Kolkata (+05:30)
    const dmy = s.match(
      /^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})(?:[,\sT]+(\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?\s*(am|pm)?)?$/i
    )
    if (dmy) {
      const p1 = Number(dmy[1])
      const p2 = Number(dmy[2])
      const rawYear = Number(dmy[3])
      const year = dmy[3].length === 2 ? 2000 + rawYear : rawYear
      let day = p1
      let month = p2
      if (p2 > 12 && p1 >= 1 && p1 <= 12) {
        month = p1
        day = p2
      }
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
        let hour = dmy[4] !== undefined ? Number(dmy[4]) : 0
        const min = dmy[5] !== undefined ? Number(dmy[5]) : 0
        const sec = dmy[6] !== undefined ? Number(dmy[6]) : 0
        const ampm = (dmy[7] || '').toLowerCase()
        if (ampm === 'pm' && hour < 12) hour += 12
        else if (ampm === 'am' && hour === 12) hour = 0
        const isoCandidate = new Date(
          `${year}-${pad2(month)}-${pad2(day)}T${pad2(hour)}:${pad2(min)}:${pad2(sec)}+05:30`
        )
        if (!isNaN(isoCandidate.getTime())) return isoCandidate.toISOString()
      }
    }

    // Bare YYYY-MM-DD HH:mm:ss without timezone offset -> interpret in IST (+05:30)
    const ymd = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?)?$/)
    if (ymd) {
      const isoCandidate = new Date(
        `${ymd[1]}-${ymd[2]}-${ymd[3]}T${ymd[4] || '00'}:${ymd[5] || '00'}:${ymd[6] || '00'}+05:30`
      )
      if (!isNaN(isoCandidate.getTime())) return isoCandidate.toISOString()
    }

    const d = new Date(s)
    if (isNaN(d.getTime())) return fallback
    return d.toISOString()
  } catch {
    return fallback
  }
}

/**
 * Employee Google Sheets (e.g. Zaki Ahmed, Levil Kumar, Sadik, etc.) format dates as DD/MM/YYYY,
 * which sheet sync scripts sometimes wrote into DATETIME columns as YYYY-DD-MM when day <= 12
 * (e.g. 01/12/2026 09:42:39 stored as 2026-01-12 09:42:39 instead of 2026-12-01 09:42:39).
 * This repairs swapped DD/MM <-> MM/DD timestamps using row created_at and lead arrival anchors.
 */
export function normalizeSalesSheetDate(
  val: any,
  opts: {
    isSalesSheet?: boolean
    createdAt?: any
    minValidDate?: any
    allowFutureDays?: number
  } = {}
): string {
  const iso = safeDate(val)
  if (!iso || !opts.isSalesSheet) return iso

  const origMs = Date.parse(iso)
  if (isNaN(origMs)) return iso

  const IST_OFFSET_MS = 5.5 * 3600_000
  const ist = new Date(origMs + IST_OFFSET_MS)
  const Y = ist.getUTCFullYear()
  const M = ist.getUTCMonth() + 1
  const D = ist.getUTCDate()
  if (M < 1 || M > 12 || D < 1 || D > 12 || M === D) {
    return iso
  }

  const hh = ist.getUTCHours()
  const mm = ist.getUTCMinutes()
  const ss = ist.getUTCSeconds()
  // Un-swap: stored M was actually DD, stored D was actually MM
  const swappedDate = new Date(`${Y}-${pad2(D)}-${pad2(M)}T${pad2(hh)}:${pad2(mm)}:${pad2(ss)}+05:30`)
  const swappedMs = swappedDate.getTime()
  if (isNaN(swappedMs)) return iso

  const DAY_MS = 86_400_000
  const allowFutureDays = opts.allowFutureDays ?? 1
  const maxAllowedMs = Date.now() + allowFutureDays * DAY_MS
  if (swappedMs > maxAllowedMs) return iso

  const createdIso = safeDate(opts.createdAt)
  const createdMs = createdIso ? Date.parse(createdIso) : NaN
  const minIso = safeDate(opts.minValidDate)
  const minMs = minIso ? Date.parse(minIso) : NaN

  // 1. Stored date is in the future beyond allowed window, while un-swapped DD/MM/YYYY is valid
  if (origMs > maxAllowedMs) {
    return swappedDate.toISOString()
  }

  // 2. Stored date is before the lead even arrived in Master Buffer, while un-swapped DD/MM/YYYY is after arrival
  if (!isNaN(minMs) && origMs < minMs - 2 * DAY_MS && swappedMs >= minMs - 2 * DAY_MS) {
    return swappedDate.toISOString()
  }

  // 3. Compare against immutable MySQL row insert timestamp (created_at)
  if (!isNaN(createdMs)) {
    if (allowFutureDays <= 2) {
      if (origMs > createdMs + 2 * DAY_MS && swappedMs <= createdMs + 2 * DAY_MS && Math.abs(swappedMs - createdMs) <= 14 * DAY_MS) {
        return swappedDate.toISOString()
      }
      if (
        Math.abs(origMs - createdMs) > 14 * DAY_MS &&
        Math.abs(swappedMs - createdMs) <= 7 * DAY_MS &&
        (isNaN(minMs) || swappedMs >= minMs - 2 * DAY_MS)
      ) {
        return swappedDate.toISOString()
      }
    } else {
      // Planned follow-up date: shouldn't be >2 days in the past before row creation when un-swapped is current/upcoming
      if (origMs < createdMs - 2 * DAY_MS && swappedMs >= createdMs - 2 * DAY_MS && swappedMs <= createdMs + 120 * DAY_MS) {
        return swappedDate.toISOString()
      }
    }
  }

  return iso
}

function isMidnightIstIso(iso: string): boolean {
  return iso.endsWith('T18:30:00.000Z') || iso.endsWith('T00:00:00.000Z')
}

function resolveFmsCallDate(row: any, minValidDate?: any): string {
  const sheetName = safeStr(row.sheet_name).trim()
  const isSalesSheet =
    /^(main|followup)$/i.test(safeStr(row.from_sheet).trim()) ||
    (Boolean(sheetName) && sheetName.toLowerCase() !== 'dailshree received sheet' && sheetName.toLowerCase() !== 'dialshree received sheet')

  const opts = { isSalesSheet, createdAt: row.created_at, minValidDate, allowFutureDays: 1 }
  const actualIso = normalizeSalesSheetDate(row.actual_time, opts)
  if (actualIso) return actualIso

  const tsIso = normalizeSalesSheetDate(row.Timestamp, opts)
  if (tsIso && !isMidnightIstIso(tsIso)) return tsIso

  const createdIso = safeDate(row.created_at)
  if (createdIso) return createdIso

  if (tsIso) return tsIso

  return normalizeSalesSheetDate(row.Date_Time, opts)
}

export function safeStr(val: any): string {
  if (val === null || val === undefined) return ''
  if (val instanceof Date) return safeDate(val)
  return String(val)
}

export function safeFloat(val: any): number | undefined {
  if (val === null || val === undefined || val === '') return undefined
  const n = parseFloat(String(val).replace(/[^0-9.-]/g, ''))
  return isNaN(n) ? undefined : n
}

export type QueryType = 'phone' | 'email' | 'leadId' | 'name'

// Lead ids look like VR_1766928619862-132, KT_…, 4733551920125003 (15-18 digit FB lead ID), or -0R3GB44P2.
export function detectQueryType(q: string): QueryType {
  const trimmed = q.trim()
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return 'email'
  // Pure numeric strings of 14+ digits without '+' (e.g. Facebook Lead Ads IDs like 4733551920125003) are Lead IDs
  if (/^\d{14,}$/.test(trimmed)) return 'leadId'
  if (
    /^\+?[\d\s()-]{7,20}$/.test(trimmed) &&
    trimmed.replace(/\D/g, '').length >= 7 &&
    !/^\d{6,8}\s+\d{4,6}-\d+/.test(trimmed)
  ) {
    return 'phone'
  }
  if (
    /^wamid\./i.test(trimmed) ||
    /^\d{6,8}\s+\d{4,6}-\d+/.test(trimmed) ||
    (/^[\w./@=-]{4,}$/.test(trimmed) && /[\d_./=-]/.test(trimmed))
  ) {
    return 'leadId'
  }
  return 'name'
}

/** Exact input, digits, +digits, and +91 / 91 / 0 / +1 / bare 10-digit variants for fast indexed lookup. */
export function phoneVariants(q: string): string[] {
  const trimmed = q.trim()
  const digits = trimmed.replace(/\D/g, '')
  if (!digits) return [trimmed].filter(Boolean)
  const last10 = digits.length >= 10 ? digits.slice(-10) : ''
  const variants = [
    trimmed,
    digits,
    `+${digits}`,
    ...(last10
      ? [
          last10,
          `+${last10}`,
          `91${last10}`,
          `+91${last10}`,
          `+91 ${last10}`,
          `+91-${last10}`,
          `0${last10}`,
          `1${last10}`,
          `+1${last10}`,
        ]
      : []),
  ]
  return [...new Set(variants.filter(Boolean))]
}

export function normalizeCompany(relatesTo?: string | null, kapplKtahv?: string | null): string {
  const r = (relatesTo || '').trim().toLowerCase()
  if (r === 'villaraag' || r === 'villa raag' || r.includes('villaraag') || r.includes('villa raag')) return 'VILLARAAG'
  if (r.includes('ayurvedic center') || r.includes('ayurvedic centre') || r === 'kac') return 'KAC'
  if (r.includes('healing village') || r === 'ktahv' || r === 'katahv') return 'KTAHV'
  if (r.includes('ayurvedic products') || r === 'kappl') return 'KAPPL'
  const k = (kapplKtahv || '').trim().toUpperCase()
  if (k === 'KTAHV' || k === 'KATAHV') return 'KTAHV'
  if (k === 'VILLARAAG' || k === 'VILARAAG') return 'VILLARAAG'
  if (k === 'KAC') return 'KAC'
  if (k === 'KAPPL') return 'KAPPL'
  return (relatesTo || kapplKtahv || '').trim()
}

export function normalizeCompanyFilter(raw?: string | null): string {
  const v = (raw || '').trim().toUpperCase()
  if (!v || v === 'ALL') return 'ALL'
  if (v === 'KATAHV' || v === 'KTAHV') return 'KTAHV'
  if (v === 'VILARAAG' || v === 'VILLARAAG') return 'VILLARAAG'
  if (v === 'KAPPL') return 'KAPPL'
  if (v === 'KAC') return 'KAC'
  return 'ALL'
}

const COMPANY_SQL_EXPR = `
  CASE
    WHEN LOWER(TRIM(COALESCE(sbn.Lead_Relates_to_which_company, ''))) LIKE '%villa%raag%'
      OR LOWER(TRIM(COALESCE(sbn.Lead_Relates_to_which_company, ''))) = 'villaraag' THEN 'VILLARAAG'
    WHEN LOWER(TRIM(COALESCE(sbn.Lead_Relates_to_which_company, ''))) LIKE '%ayurvedic center%'
      OR LOWER(TRIM(COALESCE(sbn.Lead_Relates_to_which_company, ''))) LIKE '%ayurvedic centre%'
      OR LOWER(TRIM(COALESCE(sbn.Lead_Relates_to_which_company, ''))) = 'kac' THEN 'KAC'
    WHEN LOWER(TRIM(COALESCE(sbn.Lead_Relates_to_which_company, ''))) LIKE '%healing village%'
      OR LOWER(TRIM(COALESCE(sbn.Lead_Relates_to_which_company, ''))) IN ('ktahv', 'katahv') THEN 'KTAHV'
    WHEN LOWER(TRIM(COALESCE(sbn.Lead_Relates_to_which_company, ''))) LIKE '%ayurvedic products%'
      OR LOWER(TRIM(COALESCE(sbn.Lead_Relates_to_which_company, ''))) = 'kappl' THEN 'KAPPL'
    WHEN UPPER(TRIM(COALESCE(sbn.KAPPL_KTAHV, ''))) IN ('KTAHV', 'KATAHV') THEN 'KTAHV'
    WHEN UPPER(TRIM(COALESCE(sbn.KAPPL_KTAHV, ''))) IN ('VILLARAAG', 'VILARAAG') THEN 'VILLARAAG'
    WHEN UPPER(TRIM(COALESCE(sbn.KAPPL_KTAHV, ''))) = 'KAC' THEN 'KAC'
    WHEN UPPER(TRIM(COALESCE(sbn.KAPPL_KTAHV, ''))) = 'KAPPL' THEN 'KAPPL'
    ELSE ''
  END
`

const DATASOURCE_SQL_EXPR = `COALESCE(NULLIF(TRIM(mb.Verified_Source), ''), NULLIF(TRIM(mb.Data_Source), ''))`

const JOURNEY_SELECT = `
  SELECT
    mb.lead_id,
    mb.Name_of_Client,
    mb.Mobile,
    mb.Email_Id,
    mb.Subjects             AS enquiry_subject,
    LEFT(COALESCE(mb.Notes, ''), 2000) AS enquiry_raw_notes,
    mb.IVR_URL              AS enquiry_ivr_url,
    mb.WebSite_Name         AS website_name,
    COALESCE(mb.Date_Time, mb.Timestamp) AS enquiry_date,
    COALESCE(mb.Timestamp, mb.Date_Time) AS buffer_arrival,
    mb.actual_time          AS buffer_actual_time,
    mb.Data_Source,
    mb.Verified_Source,
    sbn.Assign_To_MR_Main   AS assigned_to,
    sbn.Timestamp_2         AS timestamp_2,
    sbn.gpt_Extraction_Status AS gpt_extraction_time,
    COALESCE(sbn.Timestamp_2, sbn.Sent_status) AS assigned_date,
    sbn.Sent_status         AS sent_status,
    sbn.Reason_why_assign_Or_Delete AS assign_reason,
    sbn.Duplicate           AS duplicate_flag,
    sbn.Lead_Outcome        AS lead_outcome,
    sbn.Summary_of_Conversation AS conversation_summary,
    sbn.Sheet_Name          AS sheet_name,
    sbn.KAPPL_KTAHV,
    sbn.Lead_Relates_to_which_company,
    sbn.Lead_Category,
    sbn.Phone_Number_of_User,
    sbn.Preferred_Way_to_Contact AS preferred_contact,
    sbn.Contact_Time        AS preferred_contact_time,
    sbn.Country             AS enquiry_country,
    sbn.Priority            AS enquiry_priority,
    sbn.Order_Taken_By      AS order_taken_by,
    sbn.Enquiry_Status_Last,
    sbn.status              AS staging_status,
    sbn.Converted_Amount,
    sbn.Converted_Date      AS converted_date
  FROM master_buffer mb
  LEFT JOIN staging_buffer_new sbn ON sbn.Lead_id = mb.lead_id
`

interface BulkLeadEnrichment {
  kserve: Map<string, any>
  kserveAll: Map<string, any[]>
  fmsConnected: Map<string, any>
  fmsLatest: Map<string, any>
  actConnected: Map<string, any>
  actLatest: Map<string, any>
  callTotals: Map<string, number>
  firstCallDates: Map<string, string>
  latestRemarks: Map<string, string>
}

export function normalizeMobile10(mob?: string | null): string {
  const digits = String(mob || '').replace(/\D/g, '')
  if (digits.length >= 10) return digits.slice(-10)
  return digits
}

const DIALSHREE_AGENT_ID_MAP: Record<string, string> = {
  '2031': 'Vidisha Bahukhandi',
  '2032': 'Dr Taniya Singh',
  '2033': 'Simran Kaur',
  '2034': 'Pushpanshu Kumar',
  '2035': 'Sadik Rehman',
  '2036': 'Rohit Ahuja',
  '2037': 'Zaki Ahmed',
  '2038': 'Harpal Singh',
  '2039': 'Pawan Kamra',
  '3001': 'Sadik Rehman',
  '3113': 'Harpal Singh',
  '3114': 'Pushpanshu Kumar',
  '3115': 'Zaki Ahmed',
  '3116': 'Levil Kumar',
  '7778': 'Sunaina Bali',
  '7781': 'Manonmani',
  '8061': 'Levil Kumar',
  '9000': 'Sam K Alexander',
  '9210': 'Pawan Kamra',
}

export function isCampaignOrQueueName(name?: string | null): boolean {
  const s = String(name || '').trim()
  if (!s) return true
  const u = s.toUpperCase()
  if (
    [
      'KAPPL',
      'AHV',
      'KTAHV',
      'KATAHV',
      'VILLARAAG',
      'VILARAAG',
      'KAC',
      'CRR',
      'NBD',
      'HR',
      'KSERVE',
      'KSERVE AI',
      'KSERVE (AI VOICE)',
      'DATA BACKUP - DELETED',
      'BUFFER',
      'NO DOER',
      'VDAD',
      'VDCL',
      'AYURVEDIC CENTRE',
      'AYURVEDIC CENTER',
      'VILLARAAG NBD SALES',
      'VILLARAAG CRR SALES',
      'KTAHV CRR SALES',
      'KTAHV SALES',
      'KAPPL SALES',
      'DAILSHREE RECEIVED SHEET',
      'DIALSHREE RECEIVED SHEET',
    ].includes(u)
  ) {
    return true
  }
  if (/doer is not active|received sheet|\bsales\b|\bcampaign\b|\bqueue\b|data backup|ayurvedic cent/i.test(s)) {
    return true
  }
  return false
}

export function resolveDialshreeAgent(
  doer?: any,
  agentId?: any,
  assignAgentName?: any,
  transferTo?: any,
  sheetName?: any
): string {
  const d = safeStr(doer).trim()
  if (d && !isCampaignOrQueueName(d)) return d

  const aid = safeStr(agentId).trim()
  if (aid && DIALSHREE_AGENT_ID_MAP[aid]) return DIALSHREE_AGENT_ID_MAP[aid]
  if (aid && /[a-zA-Z]{3,}/.test(aid) && !isCampaignOrQueueName(aid)) return aid

  const t = safeStr(transferTo).trim()
  if (t && !isCampaignOrQueueName(t)) return t

  const a = safeStr(assignAgentName).trim()
  if (a && !isCampaignOrQueueName(a)) return a

  const sh = safeStr(sheetName).trim()
  if (sh && !isCampaignOrQueueName(sh)) return sh

  return ''
}

export function isConnectedDisposition(disp?: any): boolean {
  const s = safeStr(disp).trim()
  if (!s) return false
  if (
    /^(not connected|no answer|busy|busy auto|ringing|switch\s*off|switched off|out of coverage|network issue|call drop|drop|na|unanswered|auto|dead air|disconnected|disconnected number|not reachable|invalid number|wrong number)$/i.test(
      s
    )
  ) {
    return false
  }
  if (/not connected|no answer|busy auto|switch.*off|unanswered|dead air|ringing/i.test(s)) {
    return false
  }
  return true
}

export function deriveLeadStatus(params: {
  finalStatus: string
  conversionAmount?: number
  convertedDate?: string
  totalFollowups: number
  kserveStatus?: string
}): 'Converted' | 'Cold' | 'Followup' | 'New' {
  const fs = (params.finalStatus || '').toLowerCase()
  const ks = (params.kserveStatus || '').toLowerCase()
  if (
    (params.conversionAmount && params.conversionAmount > 0) ||
    Boolean(params.convertedDate) ||
    /convert|order|book|paid|won|sale|confirm|enrolled|admission/.test(fs)
  ) {
    return 'Converted'
  }
  if (
    /not interested|cold|lost|invalid|junk|wrong|spam|dnd|duplicate|cancel|disqualif|non-?qualified|not qualified|did not enquire|irrelevant|\bdead\b(?!\s*call\s*max)|closed lost|fake/.test(fs) ||
    /\b(non|not)\s*-?\s*qualified\b|disqualif|junk|invalid|spam|cold/.test(ks)
  ) {
    return 'Cold'
  }
  if (params.totalFollowups > 0 || Boolean(fs.trim())) {
    return 'Followup'
  }
  return 'New'
}

function formatTatDuration(diffMinutes: number): string {
  const m = Math.max(0, Math.round(diffMinutes))
  if (m < 1) return '<1m'
  if (m < 60) return `${m}m`
  const h = Math.floor(m / 60)
  const remM = m % 60
  if (h < 24) return remM > 0 ? `${h}h ${remM}m` : `${h}h`
  const d = Math.floor(h / 24)
  const remH = h % 24
  return remH > 0 ? `${d}d ${remH}h` : `${d}d`
}

function computeLeadTat(
  startIso: string,
  firstCallIso: string,
  assignedIso: string
): { tatMinutes: number | null; tatLabel: string; tatStage: '1st Call' | 'Assigned' | 'Waiting' | '' } {
  if (!startIso) return { tatMinutes: null, tatLabel: '—', tatStage: '' }
  const startMs = new Date(startIso).getTime()
  if (isNaN(startMs)) return { tatMinutes: null, tatLabel: '—', tatStage: '' }

  // Issue 3: TAT = staging_buffer_new.Timestamp_2 − master_buffer.Date_Time
  if (assignedIso) {
    const asgMs = new Date(assignedIso).getTime()
    if (!isNaN(asgMs) && asgMs >= startMs) {
      const mins = (asgMs - startMs) / 60000
      return { tatMinutes: Math.round(mins), tatLabel: formatTatDuration(mins), tatStage: 'Assigned' }
    }
  }
  if (firstCallIso) {
    const callMs = new Date(firstCallIso).getTime()
    if (!isNaN(callMs) && callMs >= startMs) {
      const mins = (callMs - startMs) / 60000
      return { tatMinutes: Math.round(mins), tatLabel: formatTatDuration(mins), tatStage: '1st Call' }
    }
  }
  const nowMs = Date.now()
  if (nowMs >= startMs) {
    const mins = (nowMs - startMs) / 60000
    return { tatMinutes: Math.round(mins), tatLabel: formatTatDuration(mins), tatStage: 'Waiting' }
  }
  return { tatMinutes: 0, tatLabel: '<1m', tatStage: 'Waiting' }
}

function stripSalesFollowupSuffix(id: string): string {
  let s = String(id || '').trim()
  let prev = ''
  while (s && s !== prev) {
    prev = s
    s = s
      .replace(/@\d+$/i, '')
      .replace(/\/\d+$/i, '')
      .replace(/-DC-[\w-]+$/i, '')
  }
  return s
}

function escapeSqlLike(str: string): string {
  return String(str || '').replace(/[\\%_]/g, '\\$&')
}

function buildLeadIdWithFollowupsWhere(ids: string[]): { clause: string; params: any[] } {
  const parts: string[] = ['lead_id IN (?)']
  const params: any[] = [ids]
  for (const id of ids) {
    const esc = escapeSqlLike(id)
    parts.push('lead_id LIKE ?', 'lead_id LIKE ?', 'lead_id LIKE ?')
    params.push(`${esc}/%`, `${esc}-DC-%`, `${esc}@%`)
  }
  return { clause: parts.join(' OR '), params }
}

function extractCleanSalesRemark(callNotes?: any, remarksHistory?: any): string {
  const cn = safeStr(callNotes).trim()
  const rh = safeStr(remarksHistory).trim()
  if (cn && cn.length > 3 && !/^(tc|na|n\/a|nil|-|--)$/i.test(cn)) {
    return cn
  }
  if (rh) {
    const firstLine = rh
      .split(/\r?\n/)
      .map(s => s.trim())
      .find(Boolean)
    if (firstLine) {
      return firstLine.replace(/^Remark\s*:\s*[^:]+:\s*[^:]+:\s*/i, '').trim() || firstLine
    }
  }
  return cn
}

function cleanKserveText(val: any): string {
  const s = safeStr(val).trim()
  if (!s) return ''
  if (/^(none(\s+stated|\s+provided|\s+mentioned|\s+available)?|n\/a|na|null|nil|-|--)$/i.test(s)) return ''
  return s
}

function cleanKserveSummary(val: any): string {
  const raw = cleanKserveText(val)
  if (!raw) return ''
  if (raw.includes('., ')) {
    const parts = raw
      .split(/\.,\s+/)
      .map(p => p.trim().replace(/\.$/, ''))
      .filter(Boolean)
    if (parts.length > 1) {
      return parts.map(p => `• ${p}.`).join('\n')
    }
  }
  return raw
}

function stripKserveSuffix(id: string): string {
  return String(id || '').trim().replace(/-T[0-9a-f]{20,}$/i, '')
}

async function loadBulkEnrichment(
  pool: any,
  leadIds: string[],
  leadArrivalMap?: Map<string, string>
): Promise<BulkLeadEnrichment> {
  const kserve = new Map<string, any>()
  const kserveAll = new Map<string, any[]>()
  const fmsConnected = new Map<string, any>()
  const fmsLatest = new Map<string, any>()
  const actConnected = new Map<string, any>()
  const actLatest = new Map<string, any>()
  const callTotals = new Map<string, number>()
  const firstCallDates = new Map<string, string>()
  const latestRemarks = new Map<string, string>()

  if (!leadIds.length) {
    return { kserve, kserveAll, fmsConnected, fmsLatest, actConnected, actLatest, callTotals, firstCallDates, latestRemarks }
  }

  const recordFirstCall = (key: string, rawDate: any) => {
    if (!key) return
    const iso = safeDate(rawDate)
    if (!iso) return
    const existing = firstCallDates.get(key)
    if (!existing || new Date(iso).getTime() < new Date(existing).getTime()) {
      firstCallDates.set(key, iso)
    }
  }

  const validLeadIds = [...new Set(leadIds.map(id => String(id).trim()).filter(Boolean))]
  const validLeadIdSet = new Set(validLeadIds)
  const chunks: string[][] = []
  for (let i = 0; i < validLeadIds.length; i += 40) {
    chunks.push(validLeadIds.slice(i, i + 40))
  }

  // 1. KServe (ai_voice_leads_received) — match both lead_id and initial_id, including KServe ID, summary & remarks
  const kservePromise = pool
    .query(
      `SELECT id, lead_id, initial_id, call_sub_id, calculated_qualification_status,
              assigned_mr, doer, next_assigned_to, assign_to_app_sheet_or_dialer,
              final_call_status, date_time, call_start_time, call_end_time, call_duration_sec,
              call_status, call_end_reason, followup_status, call_outcome, final_lead_outcome,
              lead_status, customer_intent, customer_engagement_level, interest_level,
              service_category, ai_call_summary, remarks, additional_notes, customer_context,
              next_action_required, ivr_url, transcription_view_url,
              LEFT(COALESCE(transcription, ''), 2500) AS transcription_snippet
         FROM ai_voice_leads_received
        WHERE lead_id IN (?) OR initial_id IN (?)
        ORDER BY id DESC`,
      [validLeadIds, validLeadIds]
    )
    .catch((err: any) => {
      console.warn('[lead-journey] KServe bulk lookup error:', err?.message || err)
      return [[]]
    })

  // 2. DialShree Received + Sales Person Main/FollowUp (lead_fms) strictly by lead_id (+ /1, -DC-, @ suffixes)
  const fmsPromises = chunks.map(chunk => {
    const { clause, params } = buildLeadIdWithFollowupsWhere(chunk)
    return pool
      .query(
        `SELECT sl_no, timeIdKey, lead_id, sheet_name, from_sheet, Full_Disposition, doer, agent_Id,
                Transfer_To, Assign_To_MR_Main_Agent_Name, call_Count,
                actual_time, Timestamp, created_at, Date_Time, planned_date,
                Order_Sales_Saved_Staus, Lead_Conversion, Conversion_Amount, Call_Notes, Remarks_History
           FROM lead_fms
          WHERE (${clause})`,
        params
      )
      .catch((err: any) => {
        console.warn('[lead-journey] lead_fms lead_id bulk lookup error:', err?.message || err)
        return [[]]
      })
  })

  // 3. App Sheet Activity (followup_activity) strictly by lead_id (+ /1, -DC-, @ suffixes)
  const actPromises = chunks.map(chunk => {
    const { clause, params } = buildLeadIdWithFollowupsWhere(chunk)
    return pool
      .query(
        `SELECT sl_no, timeIdKey, lead_id, sheet_name, Full_Disposition, doer, agent_Id,
                Transfer_To, Assign_To_MR_Main_Agent_Name, call_Count,
                latest_called_at, created_at, planned_date,
                Call_Notes
           FROM followup_activity
          WHERE (${clause})`,
        params
      )
      .catch((err: any) => {
        console.warn('[lead-journey] followup_activity bulk lookup error:', err?.message || err)
        return [[]]
      })
  })

  const [kRows, fmsChunkResults, actChunkResults] = await Promise.all([
    kservePromise,
    Promise.all(fmsPromises),
    Promise.all(actPromises),
  ])

  // Populate KServe (newest row per lead wins — index by both lead_id and initial_id, plus full history)
  const addKserveAttempt = (key: string, row: any) => {
    if (!key) return
    let arr = kserveAll.get(key)
    if (!arr) {
      arr = []
      kserveAll.set(key, arr)
    }
    if (!arr.some(existing => existing.id && row.id && existing.id === row.id)) {
      arr.push(row)
    }
  }
  for (const r of kRows[0] || []) {
    const k = String(r.lead_id || '').trim()
    const initId = String(r.initial_id || '').trim()
    if (k && !kserve.has(k)) kserve.set(k, r)
    if (initId && !kserve.has(initId)) kserve.set(initId, r)
    addKserveAttempt(k, r)
    if (initId && initId !== k) addKserveAttempt(initId, r)
  }

  // Merge all fms rows sorted by sl_no DESC and track unique call records per base lead_id
  const allFmsRows: any[] = fmsChunkResults.flatMap((res: any) => res[0] || [])
  allFmsRows.sort((a, b) => Number(b.sl_no || 0) - Number(a.sl_no || 0))

  const seenFmsSl = new Set<number>()
  const seenCallKeysPerLead = new Map<string, Set<string>>()

  const addCallRecordForLead = (baseId: string, dedupKey: string) => {
    if (!baseId) return
    let set = seenCallKeysPerLead.get(baseId)
    if (!set) {
      set = new Set<string>()
      seenCallKeysPerLead.set(baseId, set)
    }
    set.add(dedupKey)
    callTotals.set(baseId, set.size)
  }

  const fallbackRemarks = new Map<string, string>()

  for (const r of allFmsRows) {
    const sl = Number(r.sl_no || 0)
    if (sl && seenFmsSl.has(sl)) continue
    if (sl) seenFmsSl.add(sl)

    const rawId = String(r.lead_id || '').trim()
    const baseId = stripSalesFollowupSuffix(rawId)
    if (!validLeadIdSet.has(rawId) && !validLeadIdSet.has(baseId)) continue
    const targetKeys = [...new Set([rawId, baseId].filter(k => Boolean(k) && validLeadIdSet.has(k)))]

    const minArrival = leadArrivalMap?.get(baseId) || leadArrivalMap?.get(rawId)
    const callDate = resolveFmsCallDate(r, minArrival)
    const realAgent = resolveDialshreeAgent(r.doer, r.agent_Id, r.Assign_To_MR_Main_Agent_Name, r.Transfer_To, r.sheet_name)
    const disp = safeStr(r.Full_Disposition).trim()
    const connected = isConnectedDisposition(disp)
    const remark = extractCleanSalesRemark(r.Call_Notes, r.Remarks_History)
    const isSalesSheet = /^(main|followup)$/i.test(safeStr(r.from_sheet).trim())
    const enriched = { ...r, callDate, realAgent, isConnected: connected, cleanRemark: remark }
    const dedupKey = safeStr(r.timeIdKey).trim() || `call:${callDate}|${disp}|${realAgent || sl}`

    for (const k of targetKeys) {
      addCallRecordForLead(k, dedupKey)
      if (disp && !fmsLatest.has(k)) fmsLatest.set(k, enriched)
      if (connected && realAgent && !fmsConnected.has(k)) {
        fmsConnected.set(k, enriched)
      }
      if (remark) {
        if ((isSalesSheet || connected) && !latestRemarks.has(k)) {
          latestRemarks.set(k, remark)
        } else if (!fallbackRemarks.has(k)) {
          fallbackRemarks.set(k, remark)
        }
      }
      recordFirstCall(k, callDate)
    }
  }

  // Populate Activity Latest & Connected (deduplicated against lead_fms by timeIdKey / call signature)
  const allActRows: any[] = actChunkResults.flatMap((res: any) => res[0] || [])
  allActRows.sort((a, b) => Number(b.sl_no || 0) - Number(a.sl_no || 0))
  const seenActSl = new Set<number>()

  for (const r of allActRows) {
    const sl = Number(r.sl_no || 0)
    if (sl && seenActSl.has(sl)) continue
    if (sl) seenActSl.add(sl)

    const rawId = String(r.lead_id || '').trim()
    const baseId = stripSalesFollowupSuffix(rawId)
    if (!validLeadIdSet.has(rawId) && !validLeadIdSet.has(baseId)) continue
    const targetKeys = [...new Set([rawId, baseId].filter(k => Boolean(k) && validLeadIdSet.has(k)))]

    const minArrival = leadArrivalMap?.get(baseId) || leadArrivalMap?.get(rawId)
    const callDate =
      normalizeSalesSheetDate(r.latest_called_at, {
        isSalesSheet: true,
        createdAt: r.created_at,
        minValidDate: minArrival,
        allowFutureDays: 1,
      }) ||
      safeDate(r.created_at) ||
      normalizeSalesSheetDate(r.planned_date, {
        isSalesSheet: true,
        createdAt: r.created_at,
        minValidDate: minArrival,
        allowFutureDays: 365,
      })
    const realAgent = resolveDialshreeAgent(r.doer, r.agent_Id, r.Assign_To_MR_Main_Agent_Name, r.Transfer_To, r.sheet_name)
    const disp = safeStr(r.Full_Disposition).trim()
    const connected = isConnectedDisposition(disp)
    const remark = extractCleanSalesRemark(r.Call_Notes, '')
    const enriched = { ...r, callDate, realAgent, isConnected: connected, cleanRemark: remark }
    const dedupKey = safeStr(r.timeIdKey).trim() || `call:${callDate}|${disp}|${realAgent || sl}`

    for (const k of targetKeys) {
      addCallRecordForLead(k, dedupKey)
      if (disp && !actLatest.has(k)) actLatest.set(k, enriched)
      if (connected && realAgent && !actConnected.has(k)) actConnected.set(k, enriched)
      if (remark) {
        if (connected && !latestRemarks.has(k)) {
          latestRemarks.set(k, remark)
        } else if (!fallbackRemarks.has(k)) {
          fallbackRemarks.set(k, remark)
        }
      }
      recordFirstCall(k, callDate)
    }
  }

  for (const [k, rem] of fallbackRemarks.entries()) {
    if (!latestRemarks.has(k)) latestRemarks.set(k, rem)
  }

  return { kserve, kserveAll, fmsConnected, fmsLatest, actConnected, actLatest, callTotals, firstCallDates, latestRemarks }
}

async function loadFollowups(pool: any, leadId: string, minValidDate?: string) {
  const items: any[] = []
  const seenTimeIdKeys = new Set<string>()
  const seenFallbackKeys = new Set<string>()

  // 1. Check lead_fms (DialShree Received + Sales Person Main & FollowUp sheets) strictly for this lead_id
  try {
    const [fmsRows]: any = await pool.query(
      `SELECT sl_no, timeIdKey, lead_id, from_sheet,
              actual_time, Timestamp, created_at, Date_Time,
              planned_date, doer,
              Assign_To_MR_Main_Agent_Name AS agent_name, agent_Id, Full_Disposition, Call_Notes, Remarks_History,
              call_Count, sheet_name, Transfer_To, Call_Type, HangUp_Reason, latest_recording_url,
              call_recording_duration, lead_priority, lead_category
         FROM lead_fms
        WHERE lead_id = ?
           OR lead_id LIKE ?
           OR lead_id LIKE ?
           OR lead_id LIKE ?`,
      [leadId, `${escapeSqlLike(leadId)}/%`, `${escapeSqlLike(leadId)}-DC-%`, `${escapeSqlLike(leadId)}@%`]
    )
    const seenSl = new Set<number>()
    for (const f of fmsRows || []) {
      const rawId = safeStr(f.lead_id).trim()
      if (rawId !== leadId && stripSalesFollowupSuffix(rawId) !== leadId) continue

      const sl = Number(f.sl_no || 0)
      if (sl && seenSl.has(sl)) continue
      if (sl) seenSl.add(sl)

      const tKey = safeStr(f.timeIdKey).trim()
      if (tKey) {
        if (seenTimeIdKeys.has(tKey)) continue
        seenTimeIdKeys.add(tKey)
      }

      const callDate = resolveFmsCallDate(f, minValidDate)
      const realAgent = resolveDialshreeAgent(f.doer, f.agent_Id, f.agent_name, f.Transfer_To, f.sheet_name)
      const disp = safeStr(f.Full_Disposition).trim()
      if (!tKey) {
        const fbKey = `call:${callDate}|${disp}|${realAgent || sl}`
        if (seenFallbackKeys.has(fbKey)) continue
        seenFallbackKeys.add(fbKey)
      }

      const sheetName = safeStr(f.sheet_name).trim()
      const isSalesSheet =
        f.from_sheet === 'Main' ||
        f.from_sheet === 'FollowUp' ||
        (Boolean(sheetName) && sheetName.toLowerCase() !== 'dailshree received sheet' && sheetName.toLowerCase() !== 'dialshree received sheet')
      items.push({
        callDate,
        agentName: realAgent || safeStr(f.agent_name || f.sheet_name),
        realAgent,
        agentId: safeStr(f.agent_Id),
        disposition: safeStr(f.Full_Disposition),
        callNotes: safeStr(f.Call_Notes || f.Remarks_History),
        callCount: f.call_Count ? Number(f.call_Count) : undefined,
        callType: safeStr(f.Call_Type) || (f.from_sheet === 'Main' || f.from_sheet === 'FollowUp' ? `Sales ${f.from_sheet}` : ''),
        hangupReason: safeStr(f.HangUp_Reason),
        recordingUrl: safeStr(f.latest_recording_url),
        duration: safeStr(f.call_recording_duration),
        priority: safeStr(f.lead_priority),
        plannedDate: normalizeSalesSheetDate(f.planned_date, {
          isSalesSheet,
          createdAt: f.created_at,
          minValidDate,
          allowFutureDays: 365,
        }),
        transferTo: safeStr(f.Transfer_To),
        source: f.from_sheet === 'Main' || f.from_sheet === 'FollowUp'
          ? `Sales FMS (${safeStr(f.sheet_name || f.from_sheet)})`
          : 'DialShree Received',
      })
    }
  } catch (err) {
    console.warn('[lead-journey] lead_fms lookup skipped:', err instanceof Error ? err.message : err)
  }

  // 2. Check followup_activity strictly for this lead_id (only add rows not already in lead_fms by timeIdKey)
  try {
    const [rows]: any = await pool.query(
      `SELECT sl_no, timeIdKey, lead_id, latest_called_at, created_at, planned_date, doer,
              Assign_To_MR_Main_Agent_Name AS agent_name, agent_Id, Full_Disposition, Call_Notes, Remarks_History,
              call_Count, sheet_name, Transfer_To, Call_Type, HangUp_Reason, latest_recording_url,
              call_recording_duration, lead_priority
         FROM followup_activity
        WHERE lead_id = ?
           OR lead_id LIKE ?
           OR lead_id LIKE ?
           OR lead_id LIKE ?`,
      [leadId, `${escapeSqlLike(leadId)}/%`, `${escapeSqlLike(leadId)}-DC-%`, `${escapeSqlLike(leadId)}@%`]
    )
    const seenActSl = new Set<number>()
    for (const fu of rows || []) {
      const rawId = safeStr(fu.lead_id).trim()
      if (rawId !== leadId && stripSalesFollowupSuffix(rawId) !== leadId) continue

      const sl = Number(fu.sl_no || 0)
      if (sl && seenActSl.has(sl)) continue
      if (sl) seenActSl.add(sl)

      const tKey = safeStr(fu.timeIdKey).trim()
      if (tKey && seenTimeIdKeys.has(tKey)) continue
      if (tKey) seenTimeIdKeys.add(tKey)

      const callDate =
        normalizeSalesSheetDate(fu.latest_called_at, {
          isSalesSheet: true,
          createdAt: fu.created_at,
          minValidDate,
          allowFutureDays: 1,
        }) ||
        safeDate(fu.created_at) ||
        normalizeSalesSheetDate(fu.planned_date, {
          isSalesSheet: true,
          createdAt: fu.created_at,
          minValidDate,
          allowFutureDays: 365,
        })
      const disp = safeStr(fu.Full_Disposition)
      const realAgent = resolveDialshreeAgent(fu.doer, fu.agent_Id, fu.agent_name, fu.Transfer_To, fu.sheet_name)
      if (!tKey) {
        const fbKey = `call:${callDate}|${disp.trim()}|${realAgent || sl}`
        if (seenFallbackKeys.has(fbKey) || items.some(it => it.callDate === callDate && it.disposition === disp)) continue
        seenFallbackKeys.add(fbKey)
      }

      items.push({
        callDate,
        agentName: realAgent || safeStr(fu.agent_name || fu.sheet_name),
        realAgent,
        agentId: safeStr(fu.agent_Id),
        disposition: disp,
        callNotes: safeStr(fu.Call_Notes || fu.Remarks_History),
        callCount: fu.call_Count ? Number(fu.call_Count) : undefined,
        callType: safeStr(fu.Call_Type),
        hangupReason: safeStr(fu.HangUp_Reason),
        recordingUrl: safeStr(fu.latest_recording_url),
        duration: safeStr(fu.call_recording_duration),
        priority: safeStr(fu.lead_priority),
        plannedDate: normalizeSalesSheetDate(fu.planned_date, {
          isSalesSheet: true,
          createdAt: fu.created_at,
          minValidDate,
          allowFutureDays: 365,
        }),
        transferTo: safeStr(fu.Transfer_To),
        source: 'Followup Activity',
      })
    }
  } catch (err) {
    console.warn('[lead-journey] followup_activity lookup skipped:', err instanceof Error ? err.message : err)
  }

  // Sort ascending by sl_no first, then by callDate so chronological order is clear (Call #1 -> Call #2 -> Call #3)
  items.sort((a, b) => (Date.parse(a.callDate) || 0) - (Date.parse(b.callDate) || 0))
  return items
}

// staging_buffer_new can hold several rows per lead; the newest row wins.
function newestPerLead(rows: any[]) {
  const seen = new Set<string>()
  return rows.filter(r => {
    const id = String(r.lead_id)
    if (seen.has(id)) return false
    seen.add(id)
    return true
  })
}

async function toJourneys(pool: any, rows: any[], withFollowups: boolean) {
  const leadIds = rows.map(r => String(r.lead_id))
  const leadArrivalMap = new Map<string, string>()
  for (const r of rows) {
    const lid = safeStr(r.lead_id).trim()
    const arr = safeDate(r.enquiry_date || r.buffer_arrival)
    if (lid && arr) leadArrivalMap.set(lid, arr)
  }
  const { kserve, kserveAll, fmsConnected, fmsLatest, actConnected, actLatest, callTotals, firstCallDates, latestRemarks } =
    await loadBulkEnrichment(pool, leadIds, leadArrivalMap)

  const results = []
  for (const row of rows) {
    const leadId = safeStr(row.lead_id)
    const mobile = safeStr(row.Mobile)
    const altMobile = safeStr(row.Phone_Number_of_User)

    const k = kserve.get(leadId)
    const kList = kserveAll.get(leadId) || (k ? [k] : [])
    const rawAssignedTo = safeStr(row.assigned_to).trim()
    const rawAssignReason = safeStr(row.assign_reason).trim()
    const isDeletedLead = /data\s*backup.*delete|deleted/i.test(rawAssignedTo)
    const isKserveAssigned = rawAssignedTo.toLowerCase() === 'kserve'
    const isSentToKserve =
      Boolean(k?.calculated_qualification_status || k?.assigned_mr || k?.date_time || k?.final_call_status || k?.call_status || k?.final_lead_outcome) ||
      isKserveAssigned ||
      rawAssignReason.toLowerCase().includes('sent to kserve')
    const isDirectRoute = !isSentToKserve
    const isDeletedBeforeAssign = isDeletedLead && !isSentToKserve
    const routingType = isDeletedBeforeAssign
      ? 'Deleted Before Assignment'
      : isDirectRoute
      ? 'Direct Route (Bypassed KServe)'
      : 'KServe Route'
    const kserveStatus = safeStr(k?.calculated_qualification_status) || (isSentToKserve ? 'Sent to KServe' : '')
    const hasRecordedSalesCalls = (callTotals.get(leadId) || 0) > 0
    const isKserveNotQualified =
      !isDeletedLead &&
      !isDirectRoute &&
      !hasRecordedSalesCalls &&
      /\b(non|not)\b|un-?qualified|disqualified|rejected/i.test(kserveStatus) &&
      (!rawAssignedTo || isKserveAssigned)

    const followups =
      withFollowups && !isDeletedLead && !isKserveNotQualified
        ? await loadFollowups(pool, leadId, leadArrivalMap.get(leadId))
        : []

    const connFms = isDeletedLead || isKserveNotQualified ? null : fmsConnected.get(leadId)
    const fms = isDeletedLead || isKserveNotQualified ? null : fmsLatest.get(leadId)
    const connAct = isDeletedLead || isKserveNotQualified ? null : actConnected.get(leadId)
    const act = isDeletedLead || isKserveNotQualified ? null : actLatest.get(leadId)

    // Resolve real assign/delete reason (never show generic "Sent on AppSheet" for Data Backup - Deleted)
    let assignReason = rawAssignReason.replace(/^Deleated\s+because\s+due\s+to\b/i, 'Deleted due to')
    if (isDeletedLead && (!assignReason || assignReason.toLowerCase() === 'sent on appsheet')) {
      const parts: string[] = []
      const dup = safeStr(row.duplicate_flag).trim()
      const outcome = safeStr(row.lead_outcome).trim()
      const summary = safeStr(row.conversation_summary).trim()
      if (dup) parts.push(`Duplicate: ${dup}`)
      if (outcome && outcome.toLowerCase() !== 'callback required') parts.push(outcome)
      if (summary) parts.push(summary)
      assignReason = parts.length > 0
        ? parts.join(' — ')
        : 'Deleted in Buffer (No actionable enquiry details)'
    }

    // Find latest connected followup from detailed followups list if loaded
    const lastFu = followups.length > 0 ? followups[followups.length - 1] : null
    const lastConnectedFu = followups.length > 0
      ? [...followups].reverse().find(fu => isConnectedDisposition(fu.disposition) && fu.realAgent)
      : null

    // Determine latest call date, actual sales person (from DialShree Received `doer` / Sales FMS sheet), and disposition
    let latestCallDate = lastFu?.callDate || ''
    let actualDialerAgent = ''
    let latestCallDisp = ''

    if (lastConnectedFu) {
      actualDialerAgent = lastConnectedFu.realAgent || ''
      latestCallDisp = lastConnectedFu.disposition || ''
      latestCallDate = lastFu?.callDate || lastConnectedFu.callDate || ''
    } else if (connFms) {
      actualDialerAgent = safeStr(connFms.realAgent)
      latestCallDisp = safeStr(connFms.Full_Disposition)
      latestCallDate = safeDate(fms?.callDate || connFms.callDate)
    } else if (connAct) {
      actualDialerAgent = safeStr(connAct.realAgent)
      latestCallDisp = safeStr(connAct.Full_Disposition)
      latestCallDate = safeDate(act?.callDate || connAct.callDate)
    } else if (lastFu) {
      actualDialerAgent = lastFu.realAgent || (!isCampaignOrQueueName(lastFu.agentName) ? lastFu.agentName : '')
      latestCallDisp = lastFu.disposition || ''
      latestCallDate = lastFu.callDate || ''
    } else if (fms && act) {
      const fmsTime = new Date(fms.callDate).getTime()
      const actTime = new Date(act.callDate).getTime()
      if (fmsTime >= actTime) {
        latestCallDate = safeDate(fms.callDate)
        actualDialerAgent = safeStr(fms.realAgent || act.realAgent)
        latestCallDisp = safeStr(fms.Full_Disposition)
      } else {
        latestCallDate = safeDate(act.callDate)
        actualDialerAgent = safeStr(act.realAgent || fms.realAgent)
        latestCallDisp = safeStr(act.Full_Disposition)
      }
    } else if (fms) {
      latestCallDate = safeDate(fms.callDate)
      actualDialerAgent = safeStr(fms.realAgent)
      latestCallDisp = safeStr(fms.Full_Disposition)
    } else if (act) {
      latestCallDate = safeDate(act.callDate)
      actualDialerAgent = safeStr(act.realAgent)
      latestCallDisp = safeStr(act.Full_Disposition)
    }

    // Determine finalStatus hierarchy
    let finalStatus = ''
    if (isDeletedLead) {
      finalStatus = 'Data Backup - Deleted'
    } else if (isKserveNotQualified) {
      finalStatus = safeStr(k?.calculated_qualification_status || 'Not Qualified')
    } else if (latestCallDisp) {
      finalStatus = latestCallDisp
    } else if (fms?.Order_Sales_Saved_Staus || fms?.Lead_Conversion) {
      finalStatus = safeStr(fms.Order_Sales_Saved_Staus || fms.Lead_Conversion)
    } else if (k?.final_call_status || k?.calculated_qualification_status || k?.final_lead_outcome || k?.call_outcome) {
      finalStatus = safeStr(k.final_call_status || k.calculated_qualification_status || k.final_lead_outcome || k.call_outcome)
    } else if (row.Enquiry_Status_Last || row.staging_status) {
      finalStatus = safeStr(row.Enquiry_Status_Last || row.staging_status)
    }

    const kserveNextAssigned = safeStr(k?.next_assigned_to).trim()
    const directHumanAssignee =
      !isDeletedLead && !isKserveAssigned && !isCampaignOrQueueName(rawAssignedTo)
        ? rawAssignedTo
        : !isDeletedLead && !isKserveNotQualified && !isKserveAssigned && !isCampaignOrQueueName(kserveNextAssigned)
        ? kserveNextAssigned
        : ''

    // Actual Sales Person: ONLY a real human agent (never KAPPL, AHV, VILLARAAG NBD SALES, KServe, etc.)
    const humanSalesPerson = isDeletedLead || isKserveNotQualified ? '' : (actualDialerAgent || directHumanAssignee)
    const currentHolder = isDeletedLead
      ? 'Data Backup - Deleted'
      : isKserveNotQualified
      ? 'KServe (Not Qualified)'
      : humanSalesPerson || rawAssignedTo || kserveNextAssigned
    const latestDisposition = latestCallDisp || finalStatus
    const conversionAmount = safeFloat(row.Converted_Amount || connFms?.Conversion_Amount || fms?.Conversion_Amount)
    const totalFollowups =
      isDeletedLead || isKserveNotQualified
        ? 0
        : withFollowups
        ? followups.length
        : callTotals.get(leadId) || 0
    const enquiryDate = safeDate(row.enquiry_date || row.buffer_arrival)
    const bufferArrival = safeDate(row.buffer_arrival)

    // True assignment timestamp from staging_buffer_new.Timestamp_2 (Issues 1 & 5)
    const ts2 = safeDate(row.timestamp_2)
    const gptTime = safeDate(row.gpt_extraction_time)
    const sentStatusDt = safeDate(row.sent_status)
    const isMidnightIst = (iso: string) => iso.endsWith('T18:30:00.000Z') || iso.endsWith('T00:00:00.000Z')
    let assignedDate = ''
    if (ts2 && !isMidnightIst(ts2)) {
      assignedDate = ts2
    } else if (ts2 && (!bufferArrival || new Date(ts2).getTime() >= new Date(bufferArrival).getTime())) {
      assignedDate = ts2
    } else if (rawAssignedTo || kserveNextAssigned) {
      if (gptTime) {
        assignedDate = gptTime
      } else if (sentStatusDt && !isMidnightIst(sentStatusDt)) {
        assignedDate = sentStatusDt
      } else {
        assignedDate = ts2 || sentStatusDt
      }
    }

    const convertedDate = safeDate(row.converted_date)
    const firstCallIso =
      isDeletedLead || isKserveNotQualified
        ? ''
        : (followups.length > 0 ? followups[0].callDate : '') ||
          firstCallDates.get(leadId) ||
          (isKserveAssigned && k?.date_time ? safeDate(k.date_time) : '')
    const { tatMinutes, tatLabel, tatStage } = computeLeadTat(bufferArrival || enquiryDate, firstCallIso, assignedDate)
    const leadStatus = isDeletedLead || isKserveNotQualified
      ? 'Cold'
      : deriveLeadStatus({
          finalStatus,
          conversionAmount,
          convertedDate,
          totalFollowups,
          kserveStatus,
        })
    const salesPerson = humanSalesPerson
      ? humanSalesPerson
      : !isDeletedLead && (isKserveAssigned || isSentToKserve)
      ? 'KServe'
      : ''
    // Issue 2: Assigned To must always reflect where this exact lead is sent in staging_buffer_new.Assign_To_MR_Main
    const assignedToDisplay = rawAssignedTo

    const fuRemark =
      (lastConnectedFu && extractCleanSalesRemark(lastConnectedFu.callNotes, '')) ||
      (lastFu && extractCleanSalesRemark(lastFu.callNotes, '')) ||
      ''
    const conversationSummary = cleanKserveText(row.conversation_summary)

    // Extract clean KServe summary, remarks, additional notes & call metadata across attempts (newest non-empty wins)
    const pickFromKList = (fn: (item: any) => string): string => {
      for (const item of kList) {
        const val = fn(item)
        if (val) return val
      }
      return ''
    }
    const kserveLeadId = safeStr(k?.lead_id).trim() || pickFromKList(item => safeStr(item?.lead_id).trim())
    const kserveRecordId = k?.id ? String(k.id) : pickFromKList(item => (item?.id ? String(item.id) : ''))
    const kserveCallSubId = safeStr(k?.call_sub_id).trim() || pickFromKList(item => safeStr(item?.call_sub_id).trim())
    const kserveSummary = pickFromKList(item => cleanKserveSummary(item?.ai_call_summary))
    const kserveExplicitRemarks = pickFromKList(item => cleanKserveText(item?.remarks))
    const kserveAdditionalNotes = pickFromKList(item => cleanKserveText(item?.additional_notes))
    const kserveCustomerContext = pickFromKList(item => cleanKserveText(item?.customer_context))
    const kserveNextAction = pickFromKList(item => cleanKserveText(item?.next_action_required))
    const kserveRemarksParts = [kserveExplicitRemarks, kserveAdditionalNotes, kserveCustomerContext].filter(
      (part, idx, arr) => Boolean(part) && arr.findIndex(x => x.toLowerCase() === part.toLowerCase()) === idx
    )
    const kserveRemarks = kserveRemarksParts.join('\n')
    const kserveCallDuration = safeStr(k?.call_duration_sec).trim() || pickFromKList(item => safeStr(item?.call_duration_sec).trim())
    const kserveCallStartTime =
      safeDate(k?.call_start_time || k?.date_time) ||
      pickFromKList(item => safeDate(item?.call_start_time || item?.date_time))
    const kserveCallEndTime = safeDate(k?.call_end_time) || pickFromKList(item => safeDate(item?.call_end_time))
    const kserveCallStatus = cleanKserveText(k?.call_status) || pickFromKList(item => cleanKserveText(item?.call_status))
    const kserveCallEndReason = cleanKserveText(k?.call_end_reason) || pickFromKList(item => cleanKserveText(item?.call_end_reason))
    const kserveFinalOutcome =
      cleanKserveText(k?.final_lead_outcome || k?.call_outcome) ||
      pickFromKList(item => cleanKserveText(item?.final_lead_outcome || item?.call_outcome))
    const kserveCustomerIntent =
      cleanKserveText(k?.customer_intent || k?.interest_level) ||
      pickFromKList(item => cleanKserveText(item?.customer_intent || item?.interest_level))
    const kserveEngagement =
      cleanKserveText(k?.customer_engagement_level) ||
      pickFromKList(item => cleanKserveText(item?.customer_engagement_level))
    const kserveServiceCategory =
      cleanKserveText(k?.service_category) ||
      pickFromKList(item => cleanKserveText(item?.service_category))
    const kserveTargetChannel =
      cleanKserveText(k?.assign_to_app_sheet_or_dialer) ||
      pickFromKList(item => cleanKserveText(item?.assign_to_app_sheet_or_dialer))
    const kserveRecordingUrl = safeStr(k?.ivr_url).trim() || pickFromKList(item => safeStr(item?.ivr_url).trim())
    const kserveTranscriptUrl =
      safeStr(k?.transcription_view_url).trim() ||
      pickFromKList(item => safeStr(item?.transcription_view_url).trim())
    const kserveTranscript =
      cleanKserveText(k?.transcription_snippet) ||
      pickFromKList(item => cleanKserveText(item?.transcription_snippet))
    const kserveAttempts = kList.map(item => {
      const remParts = [
        cleanKserveText(item?.remarks),
        cleanKserveText(item?.additional_notes),
        cleanKserveText(item?.customer_context),
      ].filter((p, idx, arr) => Boolean(p) && arr.findIndex(x => x.toLowerCase() === p.toLowerCase()) === idx)
      return {
        id: item?.id ? String(item.id) : '',
        kserveLeadId: safeStr(item?.lead_id).trim(),
        callSubId: safeStr(item?.call_sub_id).trim(),
        callDate: safeDate(item?.call_start_time || item?.date_time),
        duration: safeStr(item?.call_duration_sec).trim(),
        callStatus: cleanKserveText(item?.call_status),
        endReason: cleanKserveText(item?.call_end_reason),
        disposition: safeStr(item?.final_call_status || item?.final_lead_outcome || item?.call_end_reason).trim(),
        qualification: safeStr(item?.calculated_qualification_status).trim(),
        summary: cleanKserveSummary(item?.ai_call_summary),
        remarks: remParts.join('\n'),
        nextAction: cleanKserveText(item?.next_action_required),
        recordingUrl: safeStr(item?.ivr_url).trim(),
      }
    })

    const resolvedLatestRemarks =
      isDeletedLead
        ? assignReason
        : fuRemark ||
          latestRemarks.get(leadId) ||
          kserveRemarks ||
          kserveSummary ||
          conversationSummary ||
          ''

    const rawNotes = cleanKserveText(row.enquiry_raw_notes)
    let enquiryNotes = ''
    if (rawNotes && !/^https?:\/\//i.test(rawNotes)) {
      if (rawNotes.startsWith('{')) {
        try {
          const parsed = JSON.parse(rawNotes)
          const inner = cleanKserveText(parsed?.notes)
          if (inner) {
            enquiryNotes = inner.replace(/,?\s*AI Generated Message-[\s\S]*$/i, '').trim()
          }
        } catch {
          enquiryNotes = ''
        }
      } else if (rawNotes.toLowerCase() !== conversationSummary.toLowerCase()) {
        enquiryNotes = rawNotes
      }
    }

    results.push({
      leadId,
      clientName: safeStr(row.Name_of_Client),
      mobile,
      altMobile: altMobile && altMobile !== mobile ? altMobile : '',
      email: safeStr(row.Email_Id),
      enquiryDate,
      bufferArrival,
      dataSource: safeStr(row.Data_Source),
      verifiedSource: safeStr(row.Verified_Source),
      leadSource: safeStr(row.Verified_Source || row.Data_Source),
      category: safeStr(row.Lead_Category),
      company: normalizeCompany(row.Lead_Relates_to_which_company, row.KAPPL_KTAHV),
      companyRaw: safeStr(row.Lead_Relates_to_which_company || row.KAPPL_KTAHV),
      enquirySubject: cleanKserveText(row.enquiry_subject),
      enquiryNotes,
      enquiryIvrUrl: safeStr(row.enquiry_ivr_url).trim(),
      conversationSummary,
      leadOutcome: cleanKserveText(row.lead_outcome),
      duplicateFlag: cleanKserveText(row.duplicate_flag),
      websiteName: cleanKserveText(row.website_name),
      preferredContact: cleanKserveText(row.preferred_contact),
      preferredContactTime: cleanKserveText(row.preferred_contact_time),
      enquiryCountry: cleanKserveText(row.enquiry_country),
      enquiryPriority: cleanKserveText(row.enquiry_priority),
      bufferSheetName: cleanKserveText(row.sheet_name),
      sentStatus: safeDate(row.sent_status) || cleanKserveText(row.sent_status),
      orderTakenBy: cleanKserveText(row.order_taken_by),
      orderSavedStatus: cleanKserveText(connFms?.Order_Sales_Saved_Staus || fms?.Order_Sales_Saved_Staus),
      assignedTo: assignedToDisplay,
      salesPerson,
      currentHolder,
      assignedDate,
      assignReason,
      isDeleted: isDeletedLead,
      isDeletedBeforeAssign,
      isKserveOnly: isKserveAssigned && !humanSalesPerson,
      isKserveNotQualified,
      isDirectRoute,
      routingType,
      kserveStatus,
      kserveRoute: routingType,
      kserveRecordId,
      kserveLeadId,
      kserveCallSubId,
      kserveAgentName: safeStr(k?.assigned_mr || k?.doer),
      kserveDisposition: safeStr(k?.final_call_status || k?.final_lead_outcome || k?.call_end_reason),
      kserveSummary,
      kserveRemarks,
      kserveNextAction,
      kserveCallDuration,
      kserveCallStartTime,
      kserveCallEndTime,
      kserveCallStatus,
      kserveCallEndReason,
      kserveFinalOutcome,
      kserveCustomerIntent,
      kserveEngagement,
      kserveServiceCategory,
      kserveNextAssigned,
      kserveTargetChannel,
      kserveRecordingUrl,
      kserveTranscriptUrl,
      kserveTranscript,
      kserveAttemptCount: kserveAttempts.length,
      kserveAttempts,
      qualificationStatus: kserveStatus,
      stagingDate: safeDate(k?.date_time),
      finalStatus,
      leadStatus,
      latestDisposition,
      latestRemarks: resolvedLatestRemarks,
      tatMinutes,
      tatLabel,
      tatStage,
      conversionAmount,
      convertedDate,
      lastFollowupDate:
        isDeletedLead || isKserveNotQualified
          ? ''
          : latestCallDate || (isKserveAssigned && k?.date_time ? safeDate(k.date_time) : ''),
      totalFollowups,
      followups,
    })
  }
  return results
}

export async function fetchExactLeadJourney(pool: any, leadId: string) {
  const trimmed = leadId.trim()
  if (!trimmed) return []
  const baseId = stripKserveSuffix(stripSalesFollowupSuffix(trimmed))
  const idCandidates = [...new Set([trimmed, stripSalesFollowupSuffix(trimmed), baseId].filter(Boolean))]
  const [rows]: any = await pool.query(
    `${JOURNEY_SELECT}
     WHERE mb.lead_id IN (?)
     ORDER BY (mb.lead_id = ?) DESC, COALESCE(mb.Timestamp, mb.Date_Time) DESC, sbn.sl_no DESC
     LIMIT 20`,
    [idCandidates, trimmed]
  )
  return toJourneys(pool, newestPerLead(rows).slice(0, 1), true)
}

export async function fetchLeadJourney(pool: any, q: string) {
  const trimmed = q.trim()
  if (!trimmed) return []
  const baseId = stripKserveSuffix(stripSalesFollowupSuffix(trimmed))
  const idCandidates = [...new Set([trimmed, stripSalesFollowupSuffix(trimmed), baseId].filter(Boolean))]
  const qtype = detectQueryType(trimmed)

  // Step 1: Resolve matching lead_ids using InnoDB covering secondary indexes (avoids ORDER BY Timestamp full-table scans)
  const collectIds = (list: any[]): string[] =>
    (list || []).map(r => String(r.lead_id || r.Lead_id || '').trim()).filter(Boolean)

  const resolveSlNosToLeadIds = async (slRows: any[]): Promise<string[]> => {
    const sls = (slRows || []).map(r => Number(r.sl_no)).filter(Boolean)
    if (sls.length === 0) return []
    const [idRows]: any = await pool.query(
      `SELECT lead_id FROM master_buffer WHERE sl_no IN (?) ORDER BY sl_no DESC`,
      [sls]
    )
    return collectIds(idRows)
  }

  let matchedIds: string[] = []

  if (qtype === 'email') {
    const [[byEmailSl], [byId]]: any = await Promise.all([
      pool.query(
        `SELECT sl_no FROM master_buffer USE INDEX (IX_master_email) WHERE Email_Id = ? ORDER BY sl_no DESC LIMIT 50`,
        [trimmed]
      ),
      pool.query(`SELECT lead_id FROM master_buffer USE INDEX (UX_master_lead_id) WHERE lead_id IN (?) LIMIT 10`, [idCandidates]),
    ])
    const emailIds = await resolveSlNosToLeadIds(byEmailSl)
    matchedIds = [...new Set([...collectIds(byId), ...emailIds])]
    if (matchedIds.length === 0) {
      const [[bySbnEmail], [byLikeEmailSl]]: any = await Promise.all([
        pool.query(`SELECT Lead_id FROM staging_buffer_new WHERE Email_of_User = ? ORDER BY sl_no DESC LIMIT 50`, [trimmed]),
        pool.query(
          `SELECT sl_no FROM master_buffer USE INDEX (IX_master_email) WHERE Email_Id LIKE ? ORDER BY sl_no DESC LIMIT 50`,
          [`%${trimmed}%`]
        ),
      ])
      const likeEmailIds = await resolveSlNosToLeadIds(byLikeEmailSl)
      matchedIds = [...new Set([...collectIds(bySbnEmail), ...likeEmailIds])]
    }
  } else if (qtype === 'phone') {
    const pVars = phoneVariants(trimmed)
    const [[byId], [byPrefix], [byMobSl]]: any = await Promise.all([
      pool.query(`SELECT lead_id FROM master_buffer USE INDEX (UX_master_lead_id) WHERE lead_id IN (?) LIMIT 10`, [idCandidates]),
      pool.query(
        `SELECT lead_id FROM master_buffer USE INDEX (UX_master_lead_id) WHERE lead_id LIKE ? ORDER BY sl_no DESC LIMIT 25`,
        [`${baseId}%`]
      ),
      pool.query(
        `SELECT sl_no FROM master_buffer USE INDEX (IX_master_mobile) WHERE Mobile IN (?) ORDER BY sl_no DESC LIMIT 50`,
        [pVars]
      ),
    ])
    const mobIds = await resolveSlNosToLeadIds(byMobSl)
    matchedIds = [...new Set([...collectIds(byId), ...mobIds, ...collectIds(byPrefix)])]
    if (matchedIds.length === 0) {
      const digits = trimmed.replace(/\D/g, '')
      const tail = digits.length >= 10 ? digits.slice(-10) : digits
      if (tail.length >= 7) {
        const [[byMobLikeSl], [bySbnPhone]]: any = await Promise.all([
          pool.query(
            `SELECT sl_no FROM master_buffer USE INDEX (IX_master_mobile) WHERE Mobile LIKE ? ORDER BY sl_no DESC LIMIT 50`,
            [`%${tail}%`]
          ),
          pool.query(
            `SELECT Lead_id FROM staging_buffer_new WHERE Phone_Number_of_User IN (?) OR Phone_Number_of_User LIKE ? ORDER BY sl_no DESC LIMIT 50`,
            [pVars, `%${tail}%`]
          ),
        ])
        const mobLikeIds = await resolveSlNosToLeadIds(byMobLikeSl)
        matchedIds = [...new Set([...mobLikeIds, ...collectIds(bySbnPhone)])]
      }
    }
  } else if (qtype === 'leadId') {
    const [[byId], [byPrefix], [byMobSl]]: any = await Promise.all([
      pool.query(`SELECT lead_id FROM master_buffer USE INDEX (UX_master_lead_id) WHERE lead_id IN (?) LIMIT 10`, [idCandidates]),
      pool.query(
        `SELECT lead_id FROM master_buffer USE INDEX (UX_master_lead_id) WHERE lead_id LIKE ? ORDER BY sl_no DESC LIMIT 50`,
        [`${baseId}%`]
      ),
      /^\d+$/.test(trimmed)
        ? pool.query(
            `SELECT sl_no FROM master_buffer USE INDEX (IX_master_mobile) WHERE Mobile IN (?) ORDER BY sl_no DESC LIMIT 50`,
            [phoneVariants(trimmed)]
          )
        : Promise.resolve([[]]),
    ])
    const mobIds = await resolveSlNosToLeadIds(byMobSl)
    matchedIds = [...new Set([...collectIds(byId), ...collectIds(byPrefix), ...mobIds])]
    if (matchedIds.length === 0) {
      const [[byNameSl], [byIdContains], [byKserveId]]: any = await Promise.all([
        pool.query(
          `SELECT sl_no FROM master_buffer USE INDEX (idx_master_name) WHERE Name_of_Client LIKE ? ORDER BY sl_no DESC LIMIT 50`,
          [`%${trimmed}%`]
        ),
        pool.query(
          `SELECT lead_id FROM master_buffer USE INDEX (UX_master_lead_id) WHERE lead_id LIKE ? ORDER BY sl_no DESC LIMIT 50`,
          [`%${baseId}%`]
        ),
        pool
          .query(
            `SELECT initial_id, lead_id FROM ai_voice_leads_received WHERE lead_id = ? OR call_sub_id = ? ORDER BY id DESC LIMIT 10`,
            [trimmed, trimmed]
          )
          .catch(() => [[]]),
      ])
      const nameIds = await resolveSlNosToLeadIds(byNameSl)
      const kserveMappedIds = (byKserveId || [])
        .flatMap((r: any) => [safeStr(r.initial_id).trim(), stripKserveSuffix(safeStr(r.lead_id).trim())])
        .filter(Boolean)
      matchedIds = [...new Set([...kserveMappedIds, ...collectIds(byIdContains), ...nameIds])]
    }
  } else {
    const [[byId], [byNameSl]]: any = await Promise.all([
      pool.query(`SELECT lead_id FROM master_buffer USE INDEX (UX_master_lead_id) WHERE lead_id IN (?) LIMIT 10`, [idCandidates]),
      pool.query(
        `SELECT sl_no FROM master_buffer USE INDEX (idx_master_name) WHERE Name_of_Client LIKE ? ORDER BY sl_no DESC LIMIT 50`,
        [`%${trimmed}%`]
      ),
    ])
    const nameIds = await resolveSlNosToLeadIds(byNameSl)
    matchedIds = [...new Set([...collectIds(byId), ...nameIds])]
    if (matchedIds.length === 0) {
      const [bySbnName]: any = await pool.query(
        `SELECT Lead_id FROM staging_buffer_new WHERE Name_of_User LIKE ? ORDER BY sl_no DESC LIMIT 50`,
        [`%${trimmed}%`]
      )
      matchedIds = [...new Set(collectIds(bySbnName))]
    }
  }

  const targetIds = matchedIds.slice(0, 50)
  if (targetIds.length === 0) return []

  // Step 2: Fetch full Master Buffer + Staging Buffer rows only for the matched lead_ids
  const [rows]: any = await pool.query(
    `${JOURNEY_SELECT}
     WHERE mb.lead_id IN (?)
     ORDER BY (mb.lead_id = ?) DESC, COALESCE(mb.Timestamp, mb.Date_Time) DESC, sbn.sl_no DESC`,
    [targetIds, trimmed]
  )

  return toJourneys(pool, newestPerLead(rows || []).slice(0, 50), true)
}

export async function fetchBulkLeadJourneys(pool: any, ids: string[]) {
  const cleanedInputs = [
    ...new Set(
      ids
        .slice(0, 200)
        .map(id => String(id || '').trim().replace(/^["']|["']$/g, ''))
        .filter(Boolean)
    ),
  ]
  if (!cleanedInputs.length) return []

  const directIdCandidates = [
    ...new Set(
      cleanedInputs
        .flatMap(id => [id, stripSalesFollowupSuffix(id), stripKserveSuffix(id)])
        .filter(Boolean)
    ),
  ]

  // Detect any pure mobile numbers (10-13 digits) or KServe call_sub_id tokens (e.g. M69287)
  const phoneTokens = cleanedInputs.filter(tok => detectQueryType(tok) === 'phone')
  const kserveTokens = cleanedInputs.filter(tok => /^M\d+$/i.test(tok) || /-T[0-9a-f]{20,}$/i.test(tok))

  const matchedLeadIds = new Set<string>()
  const [byDirect]: any = await pool.query(
    `SELECT lead_id FROM master_buffer USE INDEX (UX_master_lead_id) WHERE lead_id IN (?)`,
    [directIdCandidates]
  )
  for (const r of byDirect || []) {
    const lid = safeStr(r.lead_id).trim()
    if (lid) matchedLeadIds.add(lid)
  }

  if (phoneTokens.length > 0) {
    const allPhoneVars = [...new Set(phoneTokens.flatMap(p => phoneVariants(p)))]
    if (allPhoneVars.length > 0) {
      const [byMobSl]: any = await pool.query(
        `SELECT sl_no FROM master_buffer USE INDEX (IX_master_mobile) WHERE Mobile IN (?) ORDER BY sl_no DESC LIMIT 200`,
        [allPhoneVars]
      )
      const sls = (byMobSl || []).map((r: any) => Number(r.sl_no)).filter(Boolean)
      if (sls.length > 0) {
        const [mobRows]: any = await pool.query(
          `SELECT lead_id FROM master_buffer WHERE sl_no IN (?)`,
          [sls]
        )
        for (const r of mobRows || []) {
          const lid = safeStr(r.lead_id).trim()
          if (lid) matchedLeadIds.add(lid)
        }
      }
    }
  }

  if (kserveTokens.length > 0) {
    const [kRows]: any = await pool
      .query(
        `SELECT initial_id, lead_id FROM ai_voice_leads_received WHERE call_sub_id IN (?) OR lead_id IN (?)`,
        [kserveTokens, kserveTokens]
      )
      .catch(() => [[]])
    for (const r of kRows || []) {
      const initId = safeStr(r.initial_id).trim()
      const baseK = stripKserveSuffix(safeStr(r.lead_id).trim())
      if (initId) matchedLeadIds.add(initId)
      if (baseK) matchedLeadIds.add(baseK)
    }
  }

  const finalIds = [...matchedLeadIds].slice(0, 200)
  if (finalIds.length === 0) return []

  const [rows]: any = await pool.query(
    `${JOURNEY_SELECT} WHERE mb.lead_id IN (?) ORDER BY COALESCE(mb.Timestamp, mb.Date_Time) DESC, sbn.sl_no DESC`,
    [finalIds]
  )
  return toJourneys(pool, newestPerLead(rows), false)
}

export interface DateFilterOptions {
  preset?: 'today' | 'yesterday' | 'last7days' | 'thisMonth' | 'lastMonth' | 'custom'
  startDate?: string
  endDate?: string
  company?: string
  datasource?: string
  page?: number
  limit?: number
}

export interface KpiMetric {
  current: number
  previous: number
  delta: number
  pctChange: number
}

export interface LeadKpiSummary {
  comparisonLabel: string
  totalLeads: KpiMetric
  deletedLeadsCount: number
  unassignedLeads: KpiMetric
  assignedLeads: KpiMetric
  assignedSplit: {
    kserve: number
    salesTeam: number
  }
  untouchedLeads: KpiMetric
  untouchedSplit: {
    kserve: number
    salesTeam: number
  }
  contactedLeads: KpiMetric
  contactedSplit: {
    converted: number
    cold: number
    underFollowup: number
  }
  convertedLeads: KpiMetric
}

function addDaysYmd(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays))
  return dt.toISOString().slice(0, 10)
}

function getIstDates() {
  const now = new Date()
  const toIstYmd = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
  
  const today = toIstYmd(now)
  const yesterday = addDaysYmd(today, -1)
  const dayBeforeYesterday = addDaysYmd(today, -2)
  const last7DaysStart = addDaysYmd(today, -6)
  const prev7DaysEnd = addDaysYmd(last7DaysStart, -1)
  const prev7DaysStart = addDaysYmd(prev7DaysEnd, -6)

  const thisMonthStart = today.slice(0, 7) + '-01'

  const parts = today.split('-')
  const curDay = parseInt(parts[2], 10)
  let lmYear = parseInt(parts[0], 10)
  let lmMonth = parseInt(parts[1], 10) - 1
  if (lmMonth === 0) { lmMonth = 12; lmYear -= 1 }
  const lmMonthStr = String(lmMonth).padStart(2, '0')
  const lastMonthStart = `${lmYear}-${lmMonthStr}-01`
  const lastDayOfLm = new Date(lmYear, lmMonth, 0).getDate()
  const lastMonthEnd = `${lmYear}-${lmMonthStr}-${String(lastDayOfLm).padStart(2, '0')}`
  const lastMonthSameDay = `${lmYear}-${lmMonthStr}-${String(Math.min(curDay, lastDayOfLm)).padStart(2, '0')}`

  let pmYear = lmYear
  let pmMonth = lmMonth - 1
  if (pmMonth === 0) { pmMonth = 12; pmYear -= 1 }
  const pmMonthStr = String(pmMonth).padStart(2, '0')
  const prevMonthStart = `${pmYear}-${pmMonthStr}-01`
  const lastDayOfPm = new Date(pmYear, pmMonth, 0).getDate()
  const prevMonthEnd = `${pmYear}-${pmMonthStr}-${String(lastDayOfPm).padStart(2, '0')}`

  return {
    today,
    yesterday,
    dayBeforeYesterday,
    last7DaysStart,
    prev7DaysStart,
    prev7DaysEnd,
    thisMonthStart,
    lastMonthStart,
    lastMonthEnd,
    lastMonthSameDay,
    prevMonthStart,
    prevMonthEnd,
  }
}

function buildIstTimestampRange(startYmd: string, endYmd: string): { whereSql: string; params: [string, string] } {
  const fromYmd = startYmd <= endYmd ? startYmd : endYmd
  const toYmd = startYmd <= endYmd ? endYmd : startYmd
  const nextDayYmd = addDaysYmd(toYmd, 1)
  return {
    whereSql: 'mb.Timestamp >= ? AND mb.Timestamp < ?',
    params: [`${fromYmd} 00:00:00`, `${nextDayYmd} 00:00:00`],
  }
}

export function buildDateWhereClause(options: DateFilterOptions): { whereSql: string; params: any[] } {
  const preset = options.preset || 'today'
  const { today, yesterday, last7DaysStart, thisMonthStart, lastMonthStart, lastMonthEnd } = getIstDates()

  if (preset === 'yesterday') {
    return buildIstTimestampRange(yesterday, yesterday)
  }
  if (preset === 'last7days') {
    return buildIstTimestampRange(last7DaysStart, today)
  }
  if (preset === 'thisMonth') {
    return buildIstTimestampRange(thisMonthStart, today)
  }
  if (preset === 'lastMonth') {
    return buildIstTimestampRange(lastMonthStart, lastMonthEnd)
  }
  if (preset === 'custom' && options.startDate && options.endDate) {
    return buildIstTimestampRange(options.startDate, options.endDate)
  }
  return buildIstTimestampRange(today, today)
}

export function buildPreviousDateWhereClause(options: DateFilterOptions): { whereSql: string; params: any[]; comparisonLabel: string } {
  const preset = options.preset || 'today'
  const d = getIstDates()

  if (preset === 'yesterday') {
    return { ...buildIstTimestampRange(d.dayBeforeYesterday, d.dayBeforeYesterday), comparisonLabel: 'vs Day Before' }
  }
  if (preset === 'last7days') {
    return { ...buildIstTimestampRange(d.prev7DaysStart, d.prev7DaysEnd), comparisonLabel: 'vs Prev 7 Days' }
  }
  if (preset === 'thisMonth') {
    return { ...buildIstTimestampRange(d.lastMonthStart, d.lastMonthSameDay), comparisonLabel: 'vs Last Month (MTD)' }
  }
  if (preset === 'lastMonth') {
    return { ...buildIstTimestampRange(d.prevMonthStart, d.prevMonthEnd), comparisonLabel: 'vs Prior Month' }
  }
  if (preset === 'custom' && options.startDate && options.endDate) {
    const fromYmd = options.startDate <= options.endDate ? options.startDate : options.endDate
    const toYmd = options.startDate <= options.endDate ? options.endDate : options.startDate
    const s = new Date(fromYmd + 'T00:00:00Z').getTime()
    const e = new Date(toYmd + 'T00:00:00Z').getTime()
    const spanDays = Math.max(0, Math.round((e - s) / 86400000))
    const prevEnd = addDaysYmd(fromYmd, -1)
    const prevStart = addDaysYmd(prevEnd, -spanDays)
    return { ...buildIstTimestampRange(prevStart, prevEnd), comparisonLabel: 'vs Prev Period' }
  }
  return { ...buildIstTimestampRange(d.yesterday, d.yesterday), comparisonLabel: 'vs Yesterday' }
}

function makeKpiMetric(current: number, previous: number): KpiMetric {
  const delta = current - previous
  let pctChange = 0
  if (previous > 0) {
    pctChange = Math.round(((current - previous) / previous) * 1000) / 10
  } else if (current > 0) {
    pctChange = 100
  }
  return { current, previous, delta, pctChange }
}

interface PeriodKpiCounts {
  totalLeads: number
  deletedLeads: number
  unassignedLeads: number
  assignedLeads: number
  assignedKserve: number
  assignedSales: number
  untouchedLeads: number
  untouchedKserve: number
  untouchedSales: number
  contactedLeads: number
  convertedLeads: number
  coldLeads: number
  underFollowupLeads: number
}

const EMPTY_PERIOD_KPI_COUNTS: PeriodKpiCounts = {
  totalLeads: 0,
  deletedLeads: 0,
  unassignedLeads: 0,
  assignedLeads: 0,
  assignedKserve: 0,
  assignedSales: 0,
  untouchedLeads: 0,
  untouchedKserve: 0,
  untouchedSales: 0,
  contactedLeads: 0,
  convertedLeads: 0,
  coldLeads: 0,
  underFollowupLeads: 0,
}

const kpiCountsCache = new Map<string, { expiresAt: number; data: PeriodKpiCounts }>()
const KPI_CACHE_TTL_MS = 45_000

async function fetchPeriodCounts(
  pool: any,
  whereSql: string,
  params: any[],
  companyCode: string,
  datasourceFilter: string
): Promise<PeriodKpiCounts> {
  const companyFilterSql = companyCode !== 'ALL' ? ` AND (${COMPANY_SQL_EXPR}) = ?` : ''
  const dsFilterSql = datasourceFilter !== 'ALL' ? ` AND (${DATASOURCE_SQL_EXPR}) = ?` : ''
  const queryParams = [
    ...params,
    ...(companyCode !== 'ALL' ? [companyCode] : []),
    ...(datasourceFilter !== 'ALL' ? [datasourceFilter] : []),
  ]
  const cacheKey = `${whereSql}|${queryParams.map(String).join('|')}`
  const now = Date.now()
  const cached = kpiCountsCache.get(cacheKey)
  if (cached && cached.expiresAt > now) {
    return cached.data
  }

  try {
    const [baseRows]: any = await pool.query(
      `SELECT
         mb.lead_id,
         SUBSTRING_INDEX(
           GROUP_CONCAT(NULLIF(TRIM(sbn.Assign_To_MR_Main), '') ORDER BY sbn.sl_no DESC SEPARATOR '|||'),
           '|||',
           1
         ) AS assigned_to,
         SUBSTRING_INDEX(
           GROUP_CONCAT(NULLIF(TRIM(sbn.Enquiry_Status_Last), '') ORDER BY sbn.sl_no DESC SEPARATOR '|||'),
           '|||',
           1
         ) AS sbn_status,
         MAX(CASE
           WHEN COALESCE(sbn.Converted_Amount, 0) > 0
             OR COALESCE(TRIM(sbn.Converted_Date), '') != ''
           THEN 1 ELSE 0 END) AS is_sbn_conv
        FROM master_buffer mb
        LEFT JOIN staging_buffer_new sbn ON sbn.Lead_id = mb.lead_id
       WHERE ${whereSql}${companyFilterSql}${dsFilterSql}
       GROUP BY mb.lead_id`,
      queryParams
    )

    const rows: any[] = baseRows || []
    let unassignedLeads = 0
    let deletedLeads = 0
    const assignedLeadList: Array<{
      id: string
      isKserveQueue: boolean
      sbnStatus: string
      isSbnConv: boolean
    }> = []

    for (const r of rows) {
      const id = String(r.lead_id || '').trim()
      if (!id) continue
      const assignedTo = safeStr(r.assigned_to).trim()
      if (!assignedTo) {
        unassignedLeads++
        continue
      }
      if (/data\s*backup.*delete|deleted/i.test(assignedTo)) {
        deletedLeads++
        continue
      }
      assignedLeadList.push({
        id,
        isKserveQueue: assignedTo.toLowerCase() === 'kserve',
        sbnStatus: safeStr(r.sbn_status).trim(),
        isSbnConv: Number(r.is_sbn_conv) === 1,
      })
    }

    const assignedIdSet = new Set<string>(assignedLeadList.map(l => l.id))
    const allAssignedIds = Array.from(assignedIdSet)
    const kserveQueueIds = assignedLeadList.filter(l => l.isKserveQueue).map(l => l.id)

    const fmsMap = new Map<string, { latestDisp: string; isConv: boolean; slNo: number }>()
    const faMap = new Map<string, { latestDisp: string; slNo: number }>()
    const avrMap = new Map<string, { qualStatus: string; callOutcome: string }>()

    if (allAssignedIds.length > 0) {
      const chunks: string[][] = []
      for (let i = 0; i < allAssignedIds.length; i += 1500) {
        chunks.push(allAssignedIds.slice(i, i + 1500))
      }

      const kserveChunks: string[][] = []
      for (let i = 0; i < kserveQueueIds.length; i += 1500) {
        kserveChunks.push(kserveQueueIds.slice(i, i + 1500))
      }

      const startBound = String(params[0] || '2026-01-01 00:00:00')

      const [fmsExactRes, fmsSuffixRes, faExactRes, avrRes] = await Promise.all([
        Promise.all(
          chunks.map(chunk =>
            pool
              .query(
                `SELECT sl_no, lead_id, Full_Disposition, Conversion_Amount, Lead_Conversion, Order_Sales_Saved_Staus
                   FROM lead_fms
                  WHERE lead_id IN (?)
                  ORDER BY sl_no DESC`,
                [chunk]
              )
              .catch(() => [[]])
          )
        ),
        pool
          .query(
            `SELECT sl_no, lead_id, Full_Disposition, Conversion_Amount, Lead_Conversion, Order_Sales_Saved_Staus
               FROM lead_fms
              WHERE from_sheet IN ('Main', 'FollowUp')
                AND created_at >= ?
              ORDER BY sl_no DESC`,
            [startBound]
          )
          .catch(() => [[]]),
        Promise.all(
          chunks.map(chunk =>
            pool
              .query(
                `SELECT sl_no, lead_id, Full_Disposition
                   FROM followup_activity
                  WHERE lead_id IN (?)
                  ORDER BY sl_no DESC`,
                [chunk]
              )
              .catch(() => [[]])
          )
        ),
        Promise.all(
          kserveChunks.map(chunk =>
            pool
              .query(
                `SELECT id, lead_id, initial_id, calculated_qualification_status, final_call_status, final_lead_outcome, call_outcome
                   FROM ai_voice_leads_received
                  WHERE initial_id IN (?) OR lead_id IN (?)
                  ORDER BY id DESC`,
                [chunk, chunk]
              )
              .catch(() => [[]])
          )
        ),
      ])

      const recordFmsRow = (r: any) => {
        const baseId = stripSalesFollowupSuffix(String(r.lead_id || '').trim())
        if (!baseId || !assignedIdSet.has(baseId)) return
        const slNo = Number(r.sl_no || 0)
        const disp = safeStr(r.Full_Disposition).trim()
        const lc = safeStr(r.Lead_Conversion).toLowerCase()
        const oss = safeStr(r.Order_Sales_Saved_Staus).toLowerCase()
        const rowConv =
          Number(r.Conversion_Amount || 0) > 0 ||
          /convert|order|book|paid|won/i.test(disp) ||
          /convert|yes|won|order/.test(lc) ||
          /convert|order|saved|won/.test(oss)

        const prev = fmsMap.get(baseId)
        if (!prev) {
          fmsMap.set(baseId, { latestDisp: disp, isConv: rowConv, slNo })
        } else {
          if (rowConv) prev.isConv = true
          if (slNo > prev.slNo && disp) {
            prev.latestDisp = disp
            prev.slNo = slNo
          } else if (!prev.latestDisp && disp) {
            prev.latestDisp = disp
          }
        }
      }

      for (const res of fmsExactRes) {
        for (const r of (res as any)[0] || []) {
          recordFmsRow(r)
        }
      }
      for (const r of (fmsSuffixRes as any)[0] || []) {
        recordFmsRow(r)
      }

      for (const res of faExactRes) {
        for (const r of (res as any)[0] || []) {
          const baseId = stripSalesFollowupSuffix(String(r.lead_id || '').trim())
          if (!baseId || !assignedIdSet.has(baseId)) continue
          const slNo = Number(r.sl_no || 0)
          const disp = safeStr(r.Full_Disposition).trim()
          const prev = faMap.get(baseId)
          if (!prev) {
            faMap.set(baseId, { latestDisp: disp, slNo })
          } else if (slNo > prev.slNo && disp) {
            prev.latestDisp = disp
            prev.slNo = slNo
          } else if (!prev.latestDisp && disp) {
            prev.latestDisp = disp
          }
        }
      }

      for (const res of avrRes) {
        for (const r of (res as any)[0] || []) {
          const key = assignedIdSet.has(String(r.initial_id || '').trim())
            ? String(r.initial_id || '').trim()
            : String(r.lead_id || '').trim()
          if (!key || !assignedIdSet.has(key) || avrMap.has(key)) continue
          avrMap.set(key, {
            qualStatus: safeStr(r.calculated_qualification_status).trim().toLowerCase(),
            callOutcome: safeStr(r.final_call_status || r.final_lead_outcome || r.call_outcome).trim().toLowerCase(),
          })
        }
      }
    }

    let assignedKserve = 0
    let assignedSales = 0
    let untouchedKserve = 0
    let untouchedSales = 0
    let convertedLeads = 0
    let coldLeads = 0
    let underFollowupLeads = 0

    for (const item of assignedLeadList) {
      if (item.isKserveQueue) assignedKserve++
      else assignedSales++

      const fms = fmsMap.get(item.id)
      const fa = faMap.get(item.id)
      const avr = avrMap.get(item.id)

      const hasHumanFollowup = Boolean(fms || fa || item.sbnStatus)
      const kserveQual = avr?.qualStatus || ''
      const kserveCompleted = item.isKserveQueue && Boolean(kserveQual && kserveQual !== 'pending')
      const latestDisp = (fms?.latestDisp || fa?.latestDisp || item.sbnStatus || '').toLowerCase()

      const isConverted =
        item.isSbnConv ||
        Boolean(fms?.isConv) ||
        /convert|order|book|paid|won|enrolled|admission/.test(latestDisp)

      if (!isConverted && !hasHumanFollowup && !kserveCompleted) {
        if (item.isKserveQueue) untouchedKserve++
        else untouchedSales++
        continue
      }

      if (isConverted) {
        convertedLeads++
      } else if (
        /not interested|cold|lost|invalid|junk|wrong|spam|dnd|duplicate|cancel|disqualif|non-?qualified|not qualified|did not enquire|irrelevant|\bdead\b(?!\s*call\s*max)|closed lost|fake/.test(
          latestDisp
        ) ||
        (item.isKserveQueue &&
          /\b(non|not)\s*-?\s*qualified\b|disqualif|rejected|junk|invalid|spam|cold/.test(kserveQual))
      ) {
        coldLeads++
      } else {
        underFollowupLeads++
      }
    }

    const assignedLeads = assignedKserve + assignedSales
    const untouchedLeads = untouchedKserve + untouchedSales
    const contactedLeads = convertedLeads + coldLeads + underFollowupLeads
    const totalLeads = unassignedLeads + deletedLeads + assignedLeads

    const result: PeriodKpiCounts = {
      totalLeads,
      deletedLeads,
      unassignedLeads,
      assignedLeads,
      assignedKserve,
      assignedSales,
      untouchedLeads,
      untouchedKserve,
      untouchedSales,
      contactedLeads,
      convertedLeads,
      coldLeads,
      underFollowupLeads,
    }

    if (kpiCountsCache.size > 60) {
      for (const [k, v] of kpiCountsCache.entries()) {
        if (v.expiresAt <= now) kpiCountsCache.delete(k)
      }
    }
    kpiCountsCache.set(cacheKey, { expiresAt: now + KPI_CACHE_TTL_MS, data: result })
    return result
  } catch (err: any) {
    console.warn('[lead-journey] KPI count error:', err?.message || err)
    return EMPTY_PERIOD_KPI_COUNTS
  }
}

export async function fetchLeadsByDateRange(pool: any, options: DateFilterOptions = {}) {
  const page = Math.max(1, Number(options.page) || 1)
  const limit = Math.min(200, Math.max(10, Number(options.limit) || 50))
  const offset = (page - 1) * limit
  const companyCode = normalizeCompanyFilter(options.company)
  const rawDs = (options.datasource || '').trim()
  const datasourceFilter = !rawDs || rawDs.toUpperCase() === 'ALL' ? 'ALL' : rawDs

  const { whereSql, params } = buildDateWhereClause(options)
  const prev = buildPreviousDateWhereClause(options)

  const companyJoinSql = companyCode !== 'ALL' ? 'INNER JOIN staging_buffer_new sbn ON sbn.Lead_id = mb.lead_id' : ''
  const companyWhereSql = companyCode !== 'ALL' ? ` AND (${COMPANY_SQL_EXPR}) = ?` : ''
  const dsWhereSql = datasourceFilter !== 'ALL' ? ` AND (${DATASOURCE_SQL_EXPR}) = ?` : ''

  const scopeParams = [...params, ...(companyCode !== 'ALL' ? [companyCode] : [])]
  const listParams = [...scopeParams, ...(datasourceFilter !== 'ALL' ? [datasourceFilter] : [])]

  const [currentCounts, prevCounts, idQueryRes, dsOptionsRes] = await Promise.all([
    fetchPeriodCounts(pool, whereSql, params, companyCode, datasourceFilter),
    fetchPeriodCounts(pool, prev.whereSql, prev.params, companyCode, datasourceFilter),
    pool.query(
      `SELECT mb.lead_id, MAX(mb.Timestamp) AS sort_dt
         FROM master_buffer mb
         ${companyJoinSql}
        WHERE ${whereSql}${companyWhereSql}${dsWhereSql}
        GROUP BY mb.lead_id
        ORDER BY sort_dt DESC
        LIMIT ? OFFSET ?`,
      [...listParams, limit, offset]
    ),
    pool.query(
      `SELECT ${DATASOURCE_SQL_EXPR} AS src, COUNT(DISTINCT mb.lead_id) AS cnt
         FROM master_buffer mb
         ${companyJoinSql}
        WHERE ${whereSql}${companyWhereSql}
        GROUP BY src
        HAVING src IS NOT NULL AND src != ''
        ORDER BY cnt DESC
        LIMIT 50`,
      scopeParams
    ).catch((err: any) => {
      console.warn('[lead-journey] datasource options error:', err?.message || err)
      return [[]]
    }),
  ])

  const total = currentCounts.totalLeads
  const idRows: any[] = idQueryRes[0] || []
  const ids = idRows.map((r: any) => String(r.lead_id))
  const results = ids.length > 0 ? await fetchBulkLeadJourneys(pool, ids) : []
  const availableDatasources: string[] = (dsOptionsRes[0] || [])
    .map((r: any) => safeStr(r.src).trim())
    .filter(Boolean)

  const kpi: LeadKpiSummary = {
    comparisonLabel: prev.comparisonLabel,
    totalLeads: makeKpiMetric(currentCounts.totalLeads, prevCounts.totalLeads),
    deletedLeadsCount: currentCounts.deletedLeads,
    unassignedLeads: makeKpiMetric(currentCounts.unassignedLeads, prevCounts.unassignedLeads),
    assignedLeads: makeKpiMetric(currentCounts.assignedLeads, prevCounts.assignedLeads),
    assignedSplit: {
      kserve: currentCounts.assignedKserve,
      salesTeam: currentCounts.assignedSales,
    },
    untouchedLeads: makeKpiMetric(currentCounts.untouchedLeads, prevCounts.untouchedLeads),
    untouchedSplit: {
      kserve: currentCounts.untouchedKserve,
      salesTeam: currentCounts.untouchedSales,
    },
    contactedLeads: makeKpiMetric(currentCounts.contactedLeads, prevCounts.contactedLeads),
    contactedSplit: {
      converted: currentCounts.convertedLeads,
      cold: currentCounts.coldLeads,
      underFollowup: currentCounts.underFollowupLeads,
    },
    convertedLeads: makeKpiMetric(currentCounts.convertedLeads, prevCounts.convertedLeads),
  }

  return {
    results,
    totalCount: total,
    page,
    limit,
    totalPages: Math.ceil(total / limit) || 1,
    company: companyCode,
    datasource: datasourceFilter,
    availableDatasources,
    kpi,
  }
}

export async function fetchTodayLeadJourneys(pool: any) {
  const { results } = await fetchLeadsByDateRange(pool, { preset: 'today', page: 1, limit: 50 })
  return results
}

export type FunnelStageKey = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'X' | 'U' | 'P'

export interface FunnelSourceItem {
  source: string
  count: number
  pctOfStage: number
  pctOfSourceTotal: number
  totalFromSource: number
}

export interface FunnelStageSummary {
  key: FunnelStageKey
  title: string
  crmSubtitle: string
  description: string
  count: number
  pctOfTotal: number
  pctOfPrev: number
  sources: FunnelSourceItem[]
}

export interface ColdExitStageBreakdown {
  fromA: number
  fromAPct: number
  fromB: number
  fromBPct: number
  fromC: number
  fromCPct: number
  fromD: number
  fromDPct: number
  fromE: number
  fromEPct: number
}

export interface ConsiderationSplitBreakdown {
  total: number
  intentCount: number
  intentSharePct: number
  evalCount: number
  evalSharePct: number
  purchaseCount: number
  purchaseSharePct: number
  salesColdCount: number
  salesColdSharePct: number
}

export interface FunnelPendingBreakdown {
  unassigned1st: number
  unassigned1stPct: number
  pendingSalesCall: number
  pendingSalesCallPct: number
  pendingKserveSide: number
  pendingSalesUntouched: number
}

export interface LeadFunnelSummary {
  totalLeads: number
  conversionRatePct: number
  coldRatePct: number
  coldBreakdown: {
    bufferDeleted: number
    bufferDeletedPct: number
    kserveNotQualified: number
    kserveNotQualifiedPct: number
    salesColdDead: number
    salesColdDeadPct: number
    stageExits: ColdExitStageBreakdown
  }
  pendingBreakdown: FunnelPendingBreakdown
  considerationBreakdown: ConsiderationSplitBreakdown
  stages: FunnelStageSummary[]
}

interface ClassifiedFunnelLead {
  leadId: string
  source: string
  sortDt: number
  stages: Record<FunnelStageKey, boolean>
}

interface CachedFunnelDataset {
  expiresAt: number
  leads: ClassifiedFunnelLead[]
  summary: LeadFunnelSummary
}

const FUNNEL_CACHE_TTL_MS = 60_000
const FUNNEL_CACHE_MAX = 20
const funnelDatasetCache = new Map<string, CachedFunnelDataset>()

export const FUNNEL_STAGE_META: Array<{
  key: FunnelStageKey
  title: string
  crmSubtitle: string
  description: string
}> = [
  {
    key: 'A',
    title: 'Awareness',
    crmSubtitle: 'Total Leads Arrived',
    description: 'All incoming enquiries captured in Master Buffer for the selected filter',
  },
  {
    key: 'B',
    title: 'Interest',
    crmSubtitle: 'Valid & Routed',
    description: 'Actionable enquiries passing buffer & AI voice qualification (excludes Deleted / Non-Qualified)',
  },
  {
    key: 'C',
    title: 'Consideration',
    crmSubtitle: 'Sales Contacted (100% Split)',
    description: 'Sales-contacted leads (= Intent + Evaluation + Purchase + Sales Cold)',
  },
  {
    key: 'D',
    title: 'Intent',
    crmSubtitle: 'First Contact - Sales Pitch',
    description: 'Active sales-contacted leads in First Contact / Sales Pitch stage',
  },
  {
    key: 'E',
    title: 'Evaluation',
    crmSubtitle: 'Meeting - Followup - Negotiation',
    description: 'Active leads in Meeting - Followup - Negotiation / Doctor Consultation',
  },
  {
    key: 'F',
    title: 'Purchase',
    crmSubtitle: 'Converted / Won',
    description: 'Closed-won leads with confirmed conversion, booking, or order value',
  },
  {
    key: 'X',
    title: 'Cold / Dead',
    crmSubtitle: 'Deleted · KServe NQ · Sales Cold',
    description: 'All dropped leads: Buffer Deleted, KServe Non-Qualified, and Sales Cold / Dead / Not Interested',
  },
  {
    key: 'U',
    title: '1st Unassigned',
    crmSubtitle: 'Awaiting 1st Assignment',
    description: 'Leads arrived in Awareness (Master Buffer) that are not yet assigned to KServe or Sales',
  },
  {
    key: 'P',
    title: 'Pending Sales Call',
    crmSubtitle: 'Assigned · Awaiting Sales Contact',
    description: 'Valid assigned leads in Interest (B) awaiting 1st human Sales follow-up before Consideration (C)',
  },
]

function roundPct1(numerator: number, denominator: number): number {
  if (!denominator || numerator <= 0) return 0
  const raw = (numerator / denominator) * 100
  if (raw > 0 && raw < 0.1) return 0.1
  return Math.round(raw * 10) / 10
}

function roundPct2(numerator: number, denominator: number): number {
  if (!denominator || numerator <= 0) return 0
  const raw = (numerator / denominator) * 100
  if (raw > 0 && raw < 0.01) return 0.01
  return Math.round(raw * 100) / 100
}

function buildFunnelCacheKey(options: DateFilterOptions): string {
  const preset = options.preset || 'today'
  const s = (options.startDate || '').trim()
  const e = (options.endDate || '').trim()
  const c = normalizeCompanyFilter(options.company)
  const rawDs = (options.datasource || '').trim()
  const ds = !rawDs || rawDs.toUpperCase() === 'ALL' ? 'ALL' : rawDs
  return `${preset}|${s}|${e}|${c}|${ds}`
}

async function loadClassifiedFunnelDataset(
  pool: any,
  options: DateFilterOptions = {}
): Promise<CachedFunnelDataset> {
  const cacheKey = buildFunnelCacheKey(options)
  const now = Date.now()
  const hit = funnelDatasetCache.get(cacheKey)
  if (hit && hit.expiresAt > now) {
    return hit
  }

  const companyCode = normalizeCompanyFilter(options.company)
  const rawDs = (options.datasource || '').trim()
  const datasourceFilter = !rawDs || rawDs.toUpperCase() === 'ALL' ? 'ALL' : rawDs

  const { whereSql, params } = buildDateWhereClause(options)
  const companyWhereSql = companyCode !== 'ALL' ? ` AND (${COMPANY_SQL_EXPR}) = ?` : ''
  const dsWhereSql = datasourceFilter !== 'ALL' ? ` AND (${DATASOURCE_SQL_EXPR}) = ?` : ''
  const queryParams = [
    ...params,
    ...(companyCode !== 'ALL' ? [companyCode] : []),
    ...(datasourceFilter !== 'ALL' ? [datasourceFilter] : []),
  ]

  const [baseRows]: any = await pool.query(
    `SELECT
       mb.lead_id,
       MAX(mb.Timestamp) AS sort_ts,
       COALESCE(NULLIF(TRIM(MAX(mb.Verified_Source)), ''), NULLIF(TRIM(MAX(mb.Data_Source)), ''), 'Direct / Other') AS src,
       SUBSTRING_INDEX(
         GROUP_CONCAT(NULLIF(TRIM(sbn.Assign_To_MR_Main), '') ORDER BY sbn.sl_no DESC SEPARATOR '|||'),
         '|||',
         1
       ) AS assigned_to,
       SUBSTRING_INDEX(
         GROUP_CONCAT(NULLIF(TRIM(sbn.Enquiry_Status_Last), '') ORDER BY sbn.sl_no DESC SEPARATOR '|||'),
         '|||',
         1
       ) AS sbn_status,
       MAX(CASE WHEN LOWER(COALESCE(sbn.Enquiry_Status_Last, '')) REGEXP 'first[[:space:]]*contact|sales[[:space:]]*pitch|call[[:space:]]*back|callback' THEN 1 ELSE 0 END) AS has_sbn_intent,
       MAX(CASE WHEN LOWER(COALESCE(sbn.Enquiry_Status_Last, '')) REGEXP 'meeting|followup|follow-up|negoti|doctor[[:space:]]*consult' THEN 1 ELSE 0 END) AS has_sbn_eval,
       MAX(CASE
         WHEN COALESCE(sbn.Converted_Amount, 0) > 0
           OR COALESCE(TRIM(sbn.Converted_Date), '') != ''
           OR LOWER(COALESCE(sbn.Enquiry_Status_Last, '')) REGEXP 'convert|order|book|won|paid|enrolled|admission'
         THEN 1 ELSE 0 END) AS is_sbn_conv
      FROM master_buffer mb
      LEFT JOIN staging_buffer_new sbn ON sbn.Lead_id = mb.lead_id
     WHERE ${whereSql}${companyWhereSql}${dsWhereSql}
     GROUP BY mb.lead_id`,
    queryParams
  )

  const rows: any[] = baseRows || []
  const allIds = rows.map(r => String(r.lead_id).trim()).filter(Boolean)
  const leadIdSet = new Set<string>(allIds)
  const kserveIds = rows
    .filter(r => {
      const asg = safeStr(r.assigned_to).trim()
      return asg.toLowerCase() === 'kserve'
    })
    .map(r => String(r.lead_id).trim())
    .filter(Boolean)

  const fmsIntentSet = new Set<string>()
  const fmsEvalSet = new Set<string>()
  const fmsConvSet = new Set<string>()
  const fmsLatestDispMap = new Map<string, { disp: string; slNo: number }>()
  const faIntentSet = new Set<string>()
  const faEvalSet = new Set<string>()
  const faLatestDispMap = new Map<string, { disp: string; slNo: number }>()
  const kserveQualMap = new Map<string, string>()

  if (allIds.length > 0) {
    const chunks: string[][] = []
    for (let i = 0; i < allIds.length; i += 1500) {
      chunks.push(allIds.slice(i, i + 1500))
    }

    const kserveChunks: string[][] = []
    for (let i = 0; i < kserveIds.length; i += 1500) {
      kserveChunks.push(kserveIds.slice(i, i + 1500))
    }

    const startBound = String(params[0] || '2026-01-01 00:00:00')

    const [fmsChunkResults, salesSheetFollowupRes, faChunkResults, avrChunkResults] = await Promise.all([
      Promise.all(
        chunks.map(chunk =>
          pool
            .query(
              `SELECT
                 sl_no,
                 lead_id,
                 Full_Disposition,
                 Conversion_Amount,
                 Lead_Conversion,
                 Order_Sales_Saved_Staus
                FROM lead_fms
               WHERE lead_id IN (?)
               ORDER BY sl_no DESC`,
              [chunk]
            )
            .catch(() => [[]])
        )
      ),
      // Also capture Sales Team follow-up rows stored with /1, /2, -DC-, @ suffixes in Main/FollowUp sheets
      pool
        .query(
          `SELECT
             sl_no,
             lead_id,
             Full_Disposition,
             Conversion_Amount,
             Lead_Conversion,
             Order_Sales_Saved_Staus
            FROM lead_fms
           WHERE from_sheet IN ('Main', 'FollowUp')
             AND created_at >= ?
           ORDER BY sl_no DESC`,
          [startBound]
        )
        .catch(() => [[]]),
      Promise.all(
        chunks.map(chunk =>
          pool
            .query(
              `SELECT
                 sl_no,
                 lead_id,
                 Full_Disposition
                FROM followup_activity
               WHERE lead_id IN (?)
               ORDER BY sl_no DESC`,
              [chunk]
            )
            .catch(() => [[]])
        )
      ),
      Promise.all(
        kserveChunks.map(chunk =>
          pool
            .query(
              `SELECT
                 id,
                 lead_id,
                 initial_id,
                 calculated_qualification_status
                FROM ai_voice_leads_received
               WHERE initial_id IN (?) OR lead_id IN (?)
               ORDER BY id DESC`,
              [chunk, chunk]
            )
            .catch(() => [[]])
        )
      ),
    ])

    const ingestFmsRow = (r: any) => {
      const baseId = stripSalesFollowupSuffix(String(r.lead_id || '').trim())
      if (!baseId || !leadIdSet.has(baseId)) return
      const slNo = Number(r.sl_no || 0)
      const rawDisp = safeStr(r.Full_Disposition).trim()
      const disp = rawDisp.toLowerCase()
      const lc = safeStr(r.Lead_Conversion).toLowerCase()
      const oss = safeStr(r.Order_Sales_Saved_Staus).toLowerCase()

      if (/first\s*contact|sales\s*pitch|call\s*back|callback/.test(disp)) {
        fmsIntentSet.add(baseId)
      }
      if (/meeting|followup|follow-up|negoti|doctor\s*consult/.test(disp)) {
        fmsEvalSet.add(baseId)
      }
      if (
        Number(r.Conversion_Amount || 0) > 0 ||
        /convert|order|book|won|paid/.test(disp) ||
        /convert|yes|won|order/.test(lc) ||
        /convert|order|saved|won/.test(oss)
      ) {
        fmsConvSet.add(baseId)
      }

      const prev = fmsLatestDispMap.get(baseId)
      if (!prev) {
        fmsLatestDispMap.set(baseId, { disp: rawDisp, slNo })
      } else if (slNo > prev.slNo && rawDisp) {
        prev.disp = rawDisp
        prev.slNo = slNo
      } else if (!prev.disp && rawDisp) {
        prev.disp = rawDisp
      }
    }

    for (const res of fmsChunkResults) {
      for (const r of (res as any)[0] || []) {
        ingestFmsRow(r)
      }
    }
    for (const r of (salesSheetFollowupRes as any)[0] || []) {
      ingestFmsRow(r)
    }

    for (const res of faChunkResults) {
      for (const r of (res as any)[0] || []) {
        const baseId = stripSalesFollowupSuffix(String(r.lead_id || '').trim())
        if (!baseId || !leadIdSet.has(baseId)) continue
        const slNo = Number(r.sl_no || 0)
        const rawDisp = safeStr(r.Full_Disposition).trim()
        const disp = rawDisp.toLowerCase()
        if (/first\s*contact|sales\s*pitch|call\s*back|callback/.test(disp)) {
          faIntentSet.add(baseId)
        }
        if (/meeting|followup|follow-up|negoti|doctor\s*consult/.test(disp)) {
          faEvalSet.add(baseId)
        }
        const prev = faLatestDispMap.get(baseId)
        if (!prev) {
          faLatestDispMap.set(baseId, { disp: rawDisp, slNo })
        } else if (slNo > prev.slNo && rawDisp) {
          prev.disp = rawDisp
          prev.slNo = slNo
        } else if (!prev.disp && rawDisp) {
          prev.disp = rawDisp
        }
      }
    }

    for (const res of avrChunkResults) {
      for (const r of (res as any)[0] || []) {
        const key = leadIdSet.has(String(r.initial_id || '').trim())
          ? String(r.initial_id || '').trim()
          : String(r.lead_id || '').trim()
        if (!key || !leadIdSet.has(key) || kserveQualMap.has(key)) continue
        kserveQualMap.set(key, safeStr(r.calculated_qualification_status).trim().toLowerCase())
      }
    }
  }

  const classified: ClassifiedFunnelLead[] = []
  const sourceTotals = new Map<string, number>()
  const stageCounts: Record<FunnelStageKey, number> = {
    A: 0,
    B: 0,
    C: 0,
    D: 0,
    E: 0,
    F: 0,
    X: 0,
    U: 0,
    P: 0,
  }
  const stageSourceCounts: Record<FunnelStageKey, Map<string, number>> = {
    A: new Map(),
    B: new Map(),
    C: new Map(),
    D: new Map(),
    E: new Map(),
    F: new Map(),
    X: new Map(),
    U: new Map(),
    P: new Map(),
  }
  let bufferDeletedCount = 0
  let kserveNotQualifiedCount = 0
  let salesColdDeadCount = 0
  let exitFromA = 0
  let exitFromB = 0
  let exitFromC = 0
  let exitFromD = 0
  let exitFromE = 0
  let pendingKserveSideCount = 0
  let pendingSalesUntouchedCount = 0

  for (const r of rows) {
    const leadId = String(r.lead_id || '').trim()
    if (!leadId) continue
    const source = safeStr(r.src).trim() || 'Direct / Other'
    const sortDt = r.sort_ts ? new Date(r.sort_ts).getTime() || 0 : 0

    const assignedTo = safeStr(r.assigned_to).trim()
    const hasAssign = Boolean(assignedTo)
    const isDeleted = hasAssign && /data\s*backup.*delete|deleted/i.test(assignedTo)
    const isKserveOnly = hasAssign && assignedTo.toLowerCase() === 'kserve'
    const sbnStatus = safeStr(r.sbn_status).trim()

    const kserveQual = kserveQualMap.get(leadId) || ''
    const isKserveNq =
      isKserveOnly &&
      /\b(non|not)\s*-?\s*qualified\b|disqualif|rejected|junk|invalid|spam|cold/.test(kserveQual)

    const fmsLatest = fmsLatestDispMap.get(leadId)
    const faLatest = faLatestDispMap.get(leadId)
    const hasHumanFollowup = Boolean(fmsLatest || faLatest || sbnStatus)
    const kserveCompleted = isKserveOnly && Boolean(kserveQual && kserveQual !== 'pending')
    const latestDisp = (fmsLatest?.disp || faLatest?.disp || sbnStatus || '').toLowerCase()

    const hasIntent =
      Number(r.has_sbn_intent) === 1 || fmsIntentSet.has(leadId) || faIntentSet.has(leadId)
    const hasEval =
      Number(r.has_sbn_eval) === 1 || fmsEvalSet.has(leadId) || faEvalSet.has(leadId)
    const isConv =
      Number(r.is_sbn_conv) === 1 ||
      fmsConvSet.has(leadId) ||
      /convert|order|book|paid|won|enrolled|admission/.test(latestDisp)

    // Stage F (Purchase) = Converted / Won
    const inF = isConv

    // Stage X (Cold / Dead): Buffer Deleted (Exit A) + KServe NQ (Exit B) + Sales Cold (Exits C/D/E)
    const isDispColdDead =
      /not interested|cold|lost|invalid|junk|wrong|spam|dnd|duplicate|cancel|disqualif|non-?qualified|not qualified|did not enquire|irrelevant|\bdead\b(?!\s*call\s*max)|closed lost|fake/.test(
        latestDisp
      )
    const isDeletedDead = !inF && isDeleted
    const isActiveCold =
      hasAssign &&
      !isDeleted &&
      !inF &&
      (hasHumanFollowup || kserveCompleted) &&
      (isDispColdDead || isKserveNq)
    const inX = isDeletedDead || isActiveCold

    const isKserveOnlyNq = isActiveCold && isKserveNq && !hasHumanFollowup
    const isSalesCold = isActiveCold && !isKserveOnlyNq

    // Exact 100% Partition of Consideration (C):
    // Consideration (C) === Intent (D) + Evaluation (E) + Purchase (F) + Sales Cold
    const inE = !inF && !inX && !isDeleted && hasAssign && hasHumanFollowup && hasEval
    const inD = !inF && !inX && !inE && !isDeleted && hasAssign && hasHumanFollowup
    const inC = inD || inE || inF || isSalesCold
    const inB = inC || (!isDeleted && !isKserveNq && hasAssign)
    const inA = true

    // Pending bridges so A -> B and B -> C reconcile with 0% mystery gap:
    // A - B === U (1st Unassigned) + exitFromA (Buffer Deleted) + exitFromB (KServe NQ)
    // B - C === P (Pending Sales Call)
    const inU = !inF && !hasAssign
    const inP = inB && !inC

    if (inP) {
      if (isKserveOnly) pendingKserveSideCount += 1
      else pendingSalesUntouchedCount += 1
    }

    if (inX) {
      if (isDeletedDead) {
        bufferDeletedCount += 1
        exitFromA += 1
      } else if (isKserveOnlyNq) {
        kserveNotQualifiedCount += 1
        exitFromB += 1
      } else {
        salesColdDeadCount += 1
        if (hasEval) exitFromE += 1
        else if (hasIntent) exitFromD += 1
        else exitFromC += 1
      }
    }

    const flags: Record<FunnelStageKey, boolean> = {
      A: inA,
      B: inB,
      C: inC,
      D: inD,
      E: inE,
      F: inF,
      X: inX,
      U: inU,
      P: inP,
    }

    classified.push({ leadId, source, sortDt, stages: flags })
    sourceTotals.set(source, (sourceTotals.get(source) || 0) + 1)

    for (const k of ['A', 'B', 'C', 'D', 'E', 'F', 'X', 'U', 'P'] as FunnelStageKey[]) {
      if (flags[k]) {
        stageCounts[k] += 1
        const sm = stageSourceCounts[k]
        sm.set(source, (sm.get(source) || 0) + 1)
      }
    }
  }

  classified.sort((a, b) => b.sortDt - a.sortDt)

  const totalLeads = stageCounts.A
  const stages: FunnelStageSummary[] = FUNNEL_STAGE_META.map((meta, idx) => {
    const count = stageCounts[meta.key]
    const prevKey =
      meta.key === 'X' || meta.key === 'U'
        ? 'A'
        : meta.key === 'P'
        ? 'B'
        : idx > 0
        ? FUNNEL_STAGE_META[idx - 1].key
        : meta.key
    const prevCount =
      meta.key === 'X' || meta.key === 'U'
        ? totalLeads
        : meta.key === 'P'
        ? stageCounts.B
        : idx > 0
        ? stageCounts[prevKey]
        : totalLeads
    const sm = stageSourceCounts[meta.key]
    const sources: FunnelSourceItem[] = Array.from(sm.entries())
      .map(([source, sCount]) => {
        const srcTotal = sourceTotals.get(source) || sCount
        return {
          source,
          count: sCount,
          pctOfStage: roundPct1(sCount, count),
          pctOfSourceTotal: roundPct1(sCount, srcTotal),
          totalFromSource: srcTotal,
        }
      })
      .sort((a, b) => b.count - a.count || a.source.localeCompare(b.source))

    return {
      key: meta.key,
      title: meta.title,
      crmSubtitle: meta.crmSubtitle,
      description: meta.description,
      count,
      pctOfTotal:
        meta.key === 'A'
          ? totalLeads > 0
            ? 100
            : 0
          : roundPct2(count, totalLeads),
      pctOfPrev: idx === 0 ? (totalLeads > 0 ? 100 : 0) : roundPct1(count, prevCount),
      sources,
    }
  })

  const totalColdCount = stageCounts.X
  const considerationTotal = stageCounts.C
  const summary: LeadFunnelSummary = {
    totalLeads,
    conversionRatePct: roundPct2(stageCounts.F, totalLeads),
    coldRatePct: roundPct2(totalColdCount, totalLeads),
    coldBreakdown: {
      bufferDeleted: bufferDeletedCount,
      bufferDeletedPct: roundPct2(bufferDeletedCount, totalLeads),
      kserveNotQualified: kserveNotQualifiedCount,
      kserveNotQualifiedPct: roundPct2(kserveNotQualifiedCount, totalLeads),
      salesColdDead: salesColdDeadCount,
      salesColdDeadPct: roundPct2(salesColdDeadCount, totalLeads),
      stageExits: {
        fromA: exitFromA,
        fromAPct: roundPct2(exitFromA, totalLeads),
        fromB: exitFromB,
        fromBPct: roundPct2(exitFromB, totalLeads),
        fromC: exitFromC,
        fromCPct: roundPct2(exitFromC, totalLeads),
        fromD: exitFromD,
        fromDPct: roundPct2(exitFromD, totalLeads),
        fromE: exitFromE,
        fromEPct: roundPct2(exitFromE, totalLeads),
      },
    },
    pendingBreakdown: {
      unassigned1st: stageCounts.U,
      unassigned1stPct: roundPct2(stageCounts.U, totalLeads),
      pendingSalesCall: stageCounts.P,
      pendingSalesCallPct: roundPct2(stageCounts.P, totalLeads),
      pendingKserveSide: pendingKserveSideCount,
      pendingSalesUntouched: pendingSalesUntouchedCount,
    },
    considerationBreakdown: {
      total: considerationTotal,
      intentCount: stageCounts.D,
      intentSharePct: roundPct2(stageCounts.D, considerationTotal),
      evalCount: stageCounts.E,
      evalSharePct: roundPct2(stageCounts.E, considerationTotal),
      purchaseCount: stageCounts.F,
      purchaseSharePct: roundPct2(stageCounts.F, considerationTotal),
      salesColdCount: salesColdDeadCount,
      salesColdSharePct: roundPct2(salesColdDeadCount, considerationTotal),
    },
    stages,
  }

  if (funnelDatasetCache.size >= FUNNEL_CACHE_MAX) {
    const oldestKey = funnelDatasetCache.keys().next().value
    if (oldestKey) funnelDatasetCache.delete(oldestKey)
  }
  const entry: CachedFunnelDataset = {
    expiresAt: now + FUNNEL_CACHE_TTL_MS,
    leads: classified,
    summary,
  }
  funnelDatasetCache.set(cacheKey, entry)
  return entry
}

export async function fetchLeadFunnelSummary(
  pool: any,
  options: DateFilterOptions = {}
): Promise<LeadFunnelSummary> {
  const ds = await loadClassifiedFunnelDataset(pool, options)
  return ds.summary
}

export async function fetchFunnelStageLeads(
  pool: any,
  options: DateFilterOptions & { stage: FunnelStageKey; source?: string }
) {
  const page = Math.max(1, Number(options.page) || 1)
  const limit = Math.min(100, Math.max(10, Number(options.limit) || 25))
  const offset = (page - 1) * limit
  const stageKey = (['A', 'B', 'C', 'D', 'E', 'F', 'X', 'U', 'P'].includes(options.stage) ? options.stage : 'A') as FunnelStageKey
  const sourceFilter = (options.source || '').trim()
  const filterBySource = Boolean(sourceFilter && sourceFilter.toUpperCase() !== 'ALL')

  const ds = await loadClassifiedFunnelDataset(pool, options)
  const matching = ds.leads.filter(item => {
    if (!item.stages[stageKey]) return false
    if (filterBySource && item.source !== sourceFilter) return false
    return true
  })

  const totalCount = matching.length
  const pageIds = matching.slice(offset, offset + limit).map(m => m.leadId)
  const rawResults = pageIds.length > 0 ? await fetchBulkLeadJourneys(pool, pageIds) : []
  const byId = new Map(rawResults.map((r: any) => [r.leadId, r]))
  const orderedResults = pageIds.map(id => byId.get(id)).filter(Boolean)

  return {
    results: orderedResults,
    totalCount,
    page,
    limit,
    totalPages: Math.ceil(totalCount / limit) || 1,
    stage: stageKey,
    source: filterBySource ? sourceFilter : 'ALL',
  }
}
