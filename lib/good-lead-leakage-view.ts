import type { LeakageRow } from './good-lead-leakage'

export const metricKeys = [
  'cold',
  'reopened',
  'aiReopened',
  'manualReopened',
  'bothReopened',
  'aiReassign',
  'aiEscalated',
  'manualReassign',
  'manualEscalated',
  'pending',
  'lowAttempts',
  'aiRejected',
  'missingAttempts',
  'missingCompany',
  'missingSource',
  'missingOwner',
] as const

export type Metrics = Record<(typeof metricKeys)[number], number>

export function sumRows(rows: LeakageRow[]): Metrics {
  const result = Object.fromEntries(metricKeys.map((key) => [key, 0])) as Metrics
  for (const row of rows) {
    for (const key of metricKeys) result[key] += Number(row[key] ?? 0)
  }
  return result
}

export type GroupDimension = 'source' | 'owner' | 'company'

export interface Breakdown extends Metrics {
  key: string
  name: string
  company: string
  reviewed: number
}

export function groupRows(rows: LeakageRow[], dimension: GroupDimension): Breakdown[] {
  const groups = new Map<string, LeakageRow[]>()
  for (const row of rows) {
    const key = JSON.stringify(dimension === 'company' ? [row.company] : [row.company, row[dimension]])
    groups.set(key, [...(groups.get(key) || []), row])
  }
  return [...groups]
    .map(([key, items]) => {
      const totals = sumRows(items)
      return {
        key,
        name: items[0][dimension],
        company: items[0].company,
        ...totals,
        reviewed: Math.max(0, totals.cold - totals.pending),
      }
    })
    .sort(
      (a, b) =>
        b.manualReopened - a.manualReopened ||
        b.reopened - a.reopened ||
        b.cold - a.cold ||
        a.key.localeCompare(b.key),
    )
}

export function categorizeSource(rawSource: string): string {
  const s = (rawSource || '').trim().toLowerCase()
  if (!s || s === 'unattributed') return 'Unattributed / Missing'
  if (s.includes('fb ') || s.includes('facebook') || s.includes('meta') || s.includes('instagram')) {
    return 'Facebook / Meta Paid'
  }
  if (s.includes('ivr') || s.includes('phone') || s.includes('call')) {
    return 'IVR / Phone'
  }
  if (s.includes('repeat order')) {
    return 'Repeat Orders'
  }
  if (s.includes('abandoned cart')) {
    return 'Abandoned Cart'
  }
  if (s.includes('lost client') || s.includes('primaryorder') || s.includes('pob-')) {
    return 'Lost Clients Tracker'
  }
  if (s.includes('ppc') || s.includes('google') || s.includes('adwords') || s.includes('sem')) {
    return 'Google / PPC'
  }
  if (s.startsWith('ai-') || s.includes('ai ')) {
    return 'AI / Direct Enquiry'
  }
  if (s.includes('whatsapp') || s.includes('chat')) {
    return 'WhatsApp / Chat'
  }
  if (s.includes('website') || s.includes('kairali') || s.includes('organic') || s.includes('seo')) {
    return 'Website / Organic'
  }
  return 'Other Sources'
}

export interface SourceCategoryGroup extends Metrics {
  key: string
  category: string
  reviewed: number
  campaignCount: number
  campaigns: Breakdown[]
}

export function groupSourcesByCategory(rows: LeakageRow[]): SourceCategoryGroup[] {
  const campaigns = groupRows(rows, 'source')
  const map = new Map<string, Breakdown[]>()
  for (const item of campaigns) {
    const cat = categorizeSource(item.name)
    map.set(cat, [...(map.get(cat) || []), item])
  }
  return [...map]
    .map(([category, items]) => {
      const totals = Object.fromEntries(metricKeys.map((k) => [k, 0])) as Metrics
      for (const item of items) {
        for (const k of metricKeys) totals[k] += Number(item[k] ?? 0)
      }
      return {
        key: category,
        category,
        ...totals,
        reviewed: Math.max(0, totals.cold - totals.pending),
        campaignCount: items.length,
        campaigns: items,
      }
    })
    .sort(
      (a, b) =>
        b.manualReopened - a.manualReopened ||
        b.cold - a.cold ||
        a.category.localeCompare(b.category),
    )
}

export interface ManagementInsights {
  topPendingCompany: { name: string; pending: number; total: number; pendingPct: string } | null
  topPendingOwner: { name: string; company: string; pending: number; total: number; pendingPct: string } | null
  topReopenSource: { name: string; manualReopened: number; total: number; reopenPct: string } | null
  attentionNote: string
}

export function computeManagementInsights(rows: LeakageRow[]): ManagementInsights {
  if (!rows.length) {
    return {
      topPendingCompany: null,
      topPendingOwner: null,
      topReopenSource: null,
      attentionNote: 'No review records found for the selected filters.',
    }
  }

  const companies = groupRows(rows, 'company')
  const topPendingComp = [...companies].sort((a, b) => b.pending - a.pending || b.cold - a.cold)[0]
  const topPendingCompany =
    topPendingComp && topPendingComp.pending > 0
      ? {
          name: topPendingComp.name,
          pending: topPendingComp.pending,
          total: topPendingComp.cold,
          pendingPct: percent(topPendingComp.pending, topPendingComp.cold),
        }
      : null

  const owners = groupRows(rows, 'owner')
  const topPendingOwn = [...owners].sort((a, b) => b.pending - a.pending || b.cold - a.cold)[0]
  const topPendingOwner =
    topPendingOwn && topPendingOwn.pending > 0
      ? {
          name: topPendingOwn.name,
          company: topPendingOwn.company,
          pending: topPendingOwn.pending,
          total: topPendingOwn.cold,
          pendingPct: percent(topPendingOwn.pending, topPendingOwn.cold),
        }
      : null

  const sourceCats = groupSourcesByCategory(rows)
  const topReopenCat = [...sourceCats].sort(
    (a, b) => b.manualReopened - a.manualReopened || b.reopened - a.reopened,
  )[0]
  const topReopenSource =
    topReopenCat && topReopenCat.manualReopened > 0
      ? {
          name: topReopenCat.category,
          manualReopened: topReopenCat.manualReopened,
          total: topReopenCat.cold,
          reopenPct: percent(topReopenCat.manualReopened, topReopenCat.cold),
        }
      : null

  const totals = sumRows(rows)
  const reviewed = Math.max(0, totals.cold - totals.pending)
  const pendingPct = Number(percent(totals.pending, totals.cold))

  let attentionNote = 'Review backlog is low; focus on coaching owners with the highest confirmed reopen rates.'
  if (pendingPct >= 40 && topPendingCompany) {
    attentionNote = `${pendingPct.toFixed(1)}% of review records are still pending, led by ${topPendingCompany.name} (${topPendingCompany.pending.toLocaleString('en-IN')} pending). Clearing this backlog is the top priority before assuming low leakage.`
  } else if (topPendingOwner && topPendingOwner.pending >= 10) {
    attentionNote = `${topPendingOwner.name} (${topPendingOwner.company}) holds the largest pending queue (${topPendingOwner.pending.toLocaleString('en-IN')} records), while ${topReopenSource ? topReopenSource.name : 'top sources'} drives confirmed reopens.`
  } else if (topReopenSource) {
    attentionNote = `${topReopenSource.name} accounts for the highest confirmed manual reopens (${topReopenSource.manualReopened.toLocaleString('en-IN')}). Reviewed reopen rate stands at ${percent(totals.manualReopened, reviewed)}%.`
  }

  return {
    topPendingCompany,
    topPendingOwner,
    topReopenSource,
    attentionNote,
  }
}

export const percent = (part: number, whole: number) => (whole > 0 ? ((100 * part) / whole).toFixed(1) : '0.0')

export function reportDate(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}

export function quickRange(period: 'month' | 'previous' | 'week', now = new Date()) {
  const to = reportDate(now)
  if (period === 'month') return { from: to.slice(0, 8) + '01', to }
  if (period === 'week')
    return {
      from: new Date(Date.parse(to + 'T00:00:00Z') - 6 * 86400000).toISOString().slice(0, 10),
      to,
    }
  const end = new Date(Date.parse(to.slice(0, 8) + '01T00:00:00Z') - 86400000).toISOString().slice(0, 10)
  return { from: end.slice(0, 8) + '01', to: end }
}
