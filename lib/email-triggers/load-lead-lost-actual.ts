/**
 * Data loader & per-date deduplication store for:
 * Lead Lost Monitor — Daily Actual Lost Alert (`lead-lost-actual-alert`)
 *
 * Guarantees at most 1 email per date (per company scope) whenever
 * Actual Lost (Gap 2 unexplainedMediumGap + Gap 3 masterCrmLost) > 0.
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { GET as getLeadLoss } from '@/app/api/lead-loss/route'
import { createInternalLeadLossRequest } from '@/lib/lead-loss-internal'
import { localDay } from './schedule'
import {
  getSampleLeadLostActualSummary,
  type LeadLostActualSummary,
  type LeadLostAffectedSource,
  type LeadLostRecordItem,
} from './templates/lead-lost-actual-alert'

const CREATE_LOG_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS lead_lost_email_log (
  id INT AUTO_INCREMENT PRIMARY KEY,
  lost_date DATE NOT NULL,
  company_scope VARCHAR(32) NOT NULL DEFAULT 'All companies',
  trigger_id VARCHAR(64) NULL,
  actual_lost_count INT NOT NULL DEFAULT 0,
  sources_summary TEXT,
  recipient_count INT NOT NULL DEFAULT 0,
  subject VARCHAR(255) NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'sent',
  sent_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uk_lost_date_scope (lost_date, company_scope),
  INDEX idx_sent_at (sent_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
`

function hasDbConfig(): boolean {
  return Boolean(process.env.DB_HOST && process.env.DB_NAME && process.env.DB_USER)
}

function localLogPath(): string {
  return path.join(process.cwd(), '.local/email-triggers/lead-lost-sent.json')
}

export function normalizeCompanyScope(company?: string): string {
  const c = String(company || '').trim()
  if (!c || c === 'ALL' || c.toLowerCase() === 'all companies') return 'All companies'
  if (c.toUpperCase() === 'VILLARAAG' || c.toUpperCase() === 'VILARAAG') return 'VILARAAG'
  if (c.toUpperCase() === 'KTAHV') return 'KTAHV'
  if (c.toUpperCase() === 'KAPPL' || c.toUpperCase() === 'KAPL') return 'KAPPL'
  return c
}

export function matchesCompanyScope(rowCompany: string, scope: string): boolean {
  const normalized = normalizeCompanyScope(scope)
  if (normalized === 'All companies') return true
  const raw = String(rowCompany || '').toLowerCase()
  if (normalized === 'KTAHV') {
    return raw.includes('ktahv') || raw.includes('healing village') || raw.includes('ahv')
  }
  if (normalized === 'KAPPL') {
    return raw.includes('kappl') || raw.includes('kapl') || raw.includes('product')
  }
  if (normalized === 'VILARAAG') {
    return raw.includes('villa') || raw.includes('raag')
  }
  return raw === normalized.toLowerCase()
}

function subtractDaysIso(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() - days)
  return d.toISOString().slice(0, 10)
}

function extractLostLeadsFromRow(row: any, gap2: number, gap3: number): LeadLostRecordItem[] {
  const records: any[] = Array.isArray(row?.records) && row.records.length > 0
    ? row.records
    : Array.isArray(row?.issues)
      ? row.issues
      : []

  const company = String(row?.company || 'Unknown')
  const source = String(row?.source || 'Unknown')
  const date = String(row?.date || '')
  const out: LeadLostRecordItem[] = []
  const seen = new Set<string>()

  for (const rec of records) {
    if (!rec) continue
    const isDeleted =
      Boolean(rec.expectedDuplicateGap) ||
      Boolean(rec.validDuplicate) ||
      Boolean(rec.isDuplicate) ||
      Boolean(rec.original)
    const isLate =
      Boolean(rec.lateTransfer) ||
      rec.masterCrmState === 'Late Transfer' ||
      String(rec.currentStatus || '').toLowerCase().includes('transfer to ktahv')

    const isGap2Lost =
      gap2 > 0 &&
      !isDeleted &&
      !isLate &&
      (rec.status === 'Lost' || Boolean(rec.mediumBufferLost))

    const isGap3Lost =
      gap3 > 0 &&
      !isDeleted &&
      !isLate &&
      Boolean(rec.masterCrmLost)

    if (!isGap2Lost && !isGap3Lost) continue

    const gapStage: LeadLostRecordItem['gapStage'] = isGap2Lost
      ? 'Gap 2: Medium → Buffer'
      : 'Gap 3: Buffer → CRM'
    const id = String(rec.id || '').trim()
    const dedupKey = `${id || rec.phone || out.length}::${gapStage}`
    if (seen.has(dedupKey)) continue
    seen.add(dedupKey)

    out.push({
      id: id || '—',
      name: String(rec.name || '').trim() || 'Unnamed lead',
      phone: String(rec.phone || '').trim() || '—',
      email: String(rec.email || '').trim(),
      company,
      source,
      date: String(rec.date || date),
      gapStage,
      status: isGap2Lost ? "No Duplicate — It's Lost" : 'Not in CRM (Gap 3)',
      reason:
        String(rec.reason || '').trim() ||
        (isGap2Lost
          ? 'No earlier forwarded lead matched by Enquiry ID, Mobile Number or Email ID within 24 hours.'
          : 'Lead arrived in Buffer but no CRM reconciliation proof found.'),
    })
  }

  return out
}

/**
 * Pure aggregation helper: groups live `/api/lead-loss` rows by date and computes
 * per-date Actual Lost (Gap 2 unexplainedMediumGap + Gap 3 masterCrmLost).
 */
export function aggregateLeadLostActualByDate(
  rows: any[],
  opts?: { minDate?: string; maxDate?: string; company?: string }
): LeadLostActualSummary[] {
  const companyScope = normalizeCompanyScope(opts?.company)
  const byDate = new Map<
    string,
    { sources: LeadLostAffectedSource[]; leads: LeadLostRecordItem[] }
  >()

  for (const row of rows || []) {
    const date = String(row?.date || '').trim()
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue
    if (opts?.minDate && date < opts.minDate) continue
    if (opts?.maxDate && date > opts.maxDate) continue

    const company = String(row?.company || 'Unknown')
    if (!matchesCompanyScope(company, companyScope)) continue

    const gap2 = Math.max(0, Number(row?.unexplainedMediumGap) || 0)
    const gap3 = Math.max(0, Number(row?.masterCrmLost ?? row?.bufferToCrmGap) || 0)
    const actualLost = gap2 + gap3
    if (actualLost <= 0) continue

    const bucket = byDate.get(date) || { sources: [], leads: [] }
    bucket.sources.push({
      company,
      source: String(row?.source || 'Unknown'),
      direct: Number(row?.direct) || 0,
      medium: Number(row?.medium) || 0,
      buffer: Number(row?.buffer) || 0,
      crm: Number(row?.crm) || 0,
      gap2,
      gap3,
      actualLost,
    })
    bucket.leads.push(...extractLostLeadsFromRow(row, gap2, gap3))
    byDate.set(date, bucket)
  }

  return Array.from(byDate.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, bucket]) => {
      bucket.sources.sort(
        (a, b) =>
          b.actualLost - a.actualLost ||
          a.company.localeCompare(b.company) ||
          a.source.localeCompare(b.source)
      )
      const totalGap2 = bucket.sources.reduce((sum, s) => sum + s.gap2, 0)
      const totalGap3 = bucket.sources.reduce((sum, s) => sum + s.gap3, 0)
      const totalActualLost = totalGap2 + totalGap3
      const sourcesSummary = bucket.sources
        .map((s) => `${s.company} - ${s.source}: ${s.actualLost} (Gap2: ${s.gap2}, Gap3: ${s.gap3})`)
        .join('; ')
      const shortSources = bucket.sources
        .map((s) => `${s.company} - ${s.source} (${s.actualLost})`)
        .join(', ')

      return {
        date,
        companyScope,
        totalActualLost,
        totalGap2,
        totalGap3,
        affectedSources: bucket.sources,
        lostLeads: bucket.leads,
        sourcesSummary,
        shortSources,
      }
    })
}

async function loadSentDateSet(companyScope: string): Promise<Set<string>> {
  const scope = normalizeCompanyScope(companyScope)
  if (hasDbConfig()) {
    const { getPool } = await import('@/lib/db')
    const pool = await getPool()
    const conn = await pool.getConnection()
    try {
      await conn.execute(CREATE_LOG_TABLE_SQL)
      const [rows] = (await conn.execute(
        `SELECT DATE_FORMAT(lost_date, '%Y-%m-%d') AS lost_date
         FROM lead_lost_email_log
         WHERE company_scope = ?`,
        [scope]
      )) as any[]
      return new Set((rows || []).map((r: any) => String(r.lost_date)))
    } finally {
      conn.release()
    }
  }

  try {
    const raw = await readFile(localLogPath(), 'utf8')
    const parsed = JSON.parse(raw) as Record<string, any>
    const set = new Set<string>()
    for (const key of Object.keys(parsed || {})) {
      const [dt, sc] = key.split('::')
      if (sc === scope && dt) set.add(dt)
    }
    return set
  } catch {
    return new Set<string>()
  }
}

export async function markLeadLostEmailSent(
  summary: LeadLostActualSummary,
  meta: {
    triggerId: string
    companyScope?: string
    recipientCount: number
    subject: string
  }
): Promise<void> {
  const scope = normalizeCompanyScope(meta.companyScope || summary.companyScope)
  if (hasDbConfig()) {
    const { getPool } = await import('@/lib/db')
    const pool = await getPool()
    const conn = await pool.getConnection()
    try {
      await conn.execute(CREATE_LOG_TABLE_SQL)
      await conn.execute(
        `INSERT IGNORE INTO lead_lost_email_log
          (lost_date, company_scope, trigger_id, actual_lost_count, sources_summary, recipient_count, subject, status, sent_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'sent', NOW())`,
        [
          summary.date,
          scope,
          meta.triggerId,
          summary.totalActualLost,
          summary.sourcesSummary,
          meta.recipientCount,
          meta.subject.slice(0, 250),
        ]
      )
    } finally {
      conn.release()
    }
    return
  }

  const filePath = localLogPath()
  await mkdir(path.dirname(filePath), { recursive: true, mode: 0o700 })
  let existing: Record<string, any> = {}
  try {
    existing = JSON.parse(await readFile(filePath, 'utf8'))
  } catch {
    existing = {}
  }
  existing[`${summary.date}::${scope}`] = {
    lostDate: summary.date,
    companyScope: scope,
    triggerId: meta.triggerId,
    actualLostCount: summary.totalActualLost,
    sourcesSummary: summary.sourcesSummary,
    recipientCount: meta.recipientCount,
    subject: meta.subject.slice(0, 250),
    sentAt: new Date().toISOString(),
  }
  await writeFile(filePath, JSON.stringify(existing, null, 2), 'utf8')
}

async function fetchLiveLeadLossRows(queryDays: number): Promise<any[]> {
  const req = createInternalLeadLossRequest(`http://internal/api/lead-loss?days=${queryDays}`)
  const res = await getLeadLoss(req as any)
  const payload = await res.json()
  if (!res.ok || !payload?.live || !Array.isArray(payload?.rows)) {
    throw new Error(payload?.diagnostic || 'Failed to load live Lead Lost Monitor data')
  }
  return payload.rows
}

/**
 * Loads all dates with Actual Lost > 0 in the configured window that have NOT
 * yet been emailed for this company scope (1 email per date, zero duplicates).
 */
export async function loadPendingLeadLostDates(options: {
  period?: 'Today' | 'Yesterday' | 'Selected date'
  selectedDate?: string
  sinceDate?: string
  company?: string
  lookbackDays?: number
  at?: number
  fetchRows?: (days: number) => Promise<any[]>
} = {}): Promise<LeadLostActualSummary[]> {
  const nowMs = options.at ?? Date.now()
  const today = localDay(nowMs, 'Asia/Kolkata')
  const companyScope = normalizeCompanyScope(options.company)

  let minDate: string
  let maxDate: string
  if (options.period === 'Selected date' && options.selectedDate && /^\d{4}-\d{2}-\d{2}$/.test(options.selectedDate)) {
    minDate = options.selectedDate
    maxDate = options.selectedDate
  } else if (options.period === 'Yesterday') {
    const yest = subtractDaysIso(today, 1)
    minDate = yest
    maxDate = yest
  } else {
    const lookback = Math.max(1, Math.min(14, Number(options.lookbackDays) || 2))
    const rollingMin = subtractDaysIso(today, lookback - 1)
    minDate =
      options.sinceDate && /^\d{4}-\d{2}-\d{2}$/.test(options.sinceDate) && options.sinceDate > rollingMin
        ? options.sinceDate
        : rollingMin
    maxDate = today
  }

  if (minDate > maxDate) return []

  const spanDays = Math.max(
    3,
    Math.min(
      30,
      Math.ceil((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${minDate}T00:00:00Z`)) / 86400000) + 2
    )
  )

  const rows = options.fetchRows ? await options.fetchRows(spanDays) : await fetchLiveLeadLossRows(spanDays)
  const summaries = aggregateLeadLostActualByDate(rows, {
    minDate,
    maxDate,
    company: companyScope,
  })
  if (summaries.length === 0) return []

  const sentDates = await loadSentDateSet(companyScope)
  return summaries.filter((s) => !sentDates.has(s.date))
}

/**
 * Loads live data for Settings -> Automation -> Email Triggers preview.
 * If the requested date has Actual Lost > 0, renders that live data.
 * If live data is unavailable or 0 Actual Lost on that date, falls back to
 * a clearly marked sample preview when `fallbackToSample` is true.
 */
export async function loadLeadLostActualForPreview(options: {
  date?: string
  company?: string
  fallbackToSample?: boolean
} = {}): Promise<LeadLostActualSummary> {
  const date =
    options.date && /^\d{4}-\d{2}-\d{2}$/.test(options.date)
      ? options.date
      : localDay(Date.now(), 'Asia/Kolkata')
  const companyScope = normalizeCompanyScope(options.company)

  try {
    const today = localDay(Date.now(), 'Asia/Kolkata')
    const diffDays = Math.max(
      0,
      Math.ceil((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / 86400000)
    )
    const queryDays = Math.max(3, Math.min(30, diffDays + 2))
    const rows = await fetchLiveLeadLossRows(queryDays)
    const summaries = aggregateLeadLostActualByDate(rows, {
      minDate: date,
      maxDate: date,
      company: companyScope,
    })
    if (summaries.length > 0) {
      return summaries[0]
    }
    if (options.fallbackToSample) {
      return getSampleLeadLostActualSummary(date, companyScope)
    }
    return {
      date,
      companyScope,
      totalActualLost: 0,
      totalGap2: 0,
      totalGap3: 0,
      affectedSources: [],
      lostLeads: [],
      sourcesSummary: '',
      shortSources: '',
    }
  } catch (err) {
    console.warn('[lead-lost-actual-preview] Falling back to sample preview:', err)
    return getSampleLeadLostActualSummary(date, companyScope)
  }
}
