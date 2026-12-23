import { getPool } from '@/lib/db'
import { normalizeVSrc } from '@/lib/lead-source'
import {
  fetchBulkLeadJourneys,
  type FunnelStageKey,
  type FunnelStageSummary,
  type FunnelSourceItem,
  type LeadFunnelSummary,
} from '@/lib/lead-journey'

export type CanonicalCompany = 'KTAHV' | 'KAPPL' | 'VILLARAAG'

export const ALL_COMPANIES: readonly CanonicalCompany[] = ['KTAHV', 'KAPPL', 'VILLARAAG']

// Daily lead target benchmarks from the CRM Lead Target tracker when a company/month
// does not have a higher paid-campaign lead target in marketing_campaign_expense.
export const DEFAULT_DAILY_LEAD_TARGETS: Record<CanonicalCompany, number> = {
  KTAHV: 100,
  KAPPL: 350,
  VILLARAAG: 25,
}

export type MarketingDatePreset =
  | 'all'
  | 'today'
  | 'yesterday'
  | 'last_7_days'
  | 'this_week'
  | 'last_week'
  | 'this_month'
  | 'last_month'
  | 'this_year'
  | 'last_year'
  | 'custom'

export interface MarketingFunnelQueryInput {
  companies?: string[] | string | null
  range?: string | null
  from?: string | null
  to?: string | null
  search?: string | null
  year?: string | null
  months?: string[] | string | null
  channels?: string[] | string | null
  force?: boolean
}

export interface ResolvedMarketingFilters {
  companies: CanonicalCompany[]
  preset: MarketingDatePreset
  fromDate: string | null // YYYY-MM-DD (IST) or null when all-time
  toDate: string | null   // YYYY-MM-DD (IST) or null when all-time
  prevFromDate: string | null
  prevToDate: string | null
  search: string
  channels: string[]
  dayCount: number
}

export interface MarketingKpiPayload {
  totalLeads: number
  convertedLeads: number
  unverifiedConversions: number
  conversionRate: number // decimal ratio (e.g. 0.045 => 4.5%) kept compatible with KPISection
  revenueINR: number
  unverifiedRevenueINR: number
  adSpendINR: number
  roas: number
  roiPct: number
  trafficUsers: number
  trends: {
    totalLeads: number[]
    convertedLeads: number[]
    revenueINR: number[]
    conversionRate: number[]
    roiPct: number[]
  }
  planVsActual: {
    totalLeads: { plan: number; actual: number }
    convertedLeads: { plan: number; actual: number }
    revenueINR: { plan: number; actual: number }
    conversionRate: { plan: number; actual: number }
    roiPct: { plan: number; actual: number }
  }
  mom: {
    totalLeads: number
    convertedLeads: number
    conversionRate: number
    revenueINR: number
    roiPct: number
  }
}

export interface LeadQualityRow {
  date: string
  company: CanonicalCompany
  source: string
  totalTraffic: number
  totalLead: number
  conversionCountActual: number
  unverifiedConversionCount: number
  convertPercent: number
  conversionAmount: number
  unverifiedConversionAmount: number
  highQuality: number
  highQualityPercent: number
  mediumQuality: number
  mediumQualityPercent: number
  lowQuality: number
  lowQualityPercent: number
  unclassifiedQuality: number
  unclassifiedQualityPercent: number
  spend: number
  cac: number
}

export interface TrafficSourceItem {
  name: string
  property: string
  spent: number
  conversions: number // Verified + Unverified
  conversionsActual: number // Verified
  unverifiedConversions: number
  leadsReceived: number
  sale: number // Verified revenue INR
  unverifiedSale: number
  roasPerChannel: number
  totalAdsSpent: number // Date's total ad spend across selected companies
  totalRoas: number // Date's total verified sale / date's total ad spend
  provisionalSales: string
}

export interface TrafficSourceDateGroup {
  date: string
  sources: TrafficSourceItem[]
}

export interface DailyLeadTargetRow {
  date: string
  targetLead: number
  freshLead: number
  crrLead: number
  actualLead: number
  targetNotAchieved: number // ((actualLead - targetLead) / targetLead) * 100
}

export interface LeadTargetPayload {
  dailyReport: DailyLeadTargetRow[]
  byCompany: Record<
    CanonicalCompany,
    {
      dailyReport: DailyLeadTargetRow[]
      totals: {
        target: number
        fresh: number
        crr: number
        actual: number
        achievementPercent: number
      }
    }
  >
  totals: {
    target: number
    fresh: number
    crr: number
    actual: number
    achievementPercent: number
  }
}

export interface ConvertedCategoryMetrics {
  totalLeads: number
  convertedLeads: number
  conversionRate: number
  conversionAmount: number
}

export interface ConvertedCategoryRow {
  name: string
  direct: ConvertedCategoryMetrics
  travelAgent: ConvertedCategoryMetrics
  reference: ConvertedCategoryMetrics
  returningClient: ConvertedCategoryMetrics
}

export interface ConvertedGeneralRow {
  name: string
  totalLeads: number
  convertedLeads: number
  conversionRate: number
  conversionAmount: number
  avgTicketSize: number
}

export interface ConvertedDimensionSet {
  general: ConvertedGeneralRow[]
  treatment: ConvertedCategoryRow[]
  campaign: ConvertedCategoryRow[]
  gender: ConvertedCategoryRow[]
  occupancy: ConvertedCategoryRow[]
  city: ConvertedCategoryRow[]
  state: ConvertedCategoryRow[]
  country: ConvertedCategoryRow[]
}

export interface ConvertedLeadsReportsPayload {
  all: {
    allMarkets: ConvertedDimensionSet
    domestic: ConvertedDimensionSet
    international: ConvertedDimensionSet
  }
  offline: {
    allMarkets: ConvertedDimensionSet
    domestic: ConvertedDimensionSet
    international: ConvertedDimensionSet
  }
  online: {
    allMarkets: ConvertedDimensionSet
    domestic: ConvertedDimensionSet
    international: ConvertedDimensionSet
  }
}

export interface ChannelCardData {
  id: string
  label: string
  spendINR: number
  roas: number
  metrics: {
    leads: { plan: number; actual: number; deltaPct: number }
    converted: { plan: number; actual: number; deltaPct: number }
    conversionRate: { plan: number; actual: number; deltaPct: number }
    revenueINR: { plan: number; actual: number; deltaPct: number }
    roiPct: { plan: number; actual: number; deltaPct: number }
  }
  trend12mo: number[]
  trendMonths: string[]
}

export interface MarketingChartsPayload {
  channelPerformance: Array<{
    channelId: string
    channel: string
    totalLeads: number
    convertedLeads: number
    revenueINR: number
    spendINR: number
  }>
  funnel: {
    total: number
    qualified: number
    converted: number
    followups: number
  }
  geo: Array<{
    state: string
    leads: number
    converted: number
    revenueINR: number
  }>
  planningLeads: Array<{
    period: string
    plan: number
    actual: number
  }>
  leadsAndConversion: Array<{
    period: string
    leadsPlan: number
    leadsActual: number
    convPlan: number
    convActual: number
  }>
  leadsVsRevenue: Array<{
    date: string
    leads: number
    revenueINR: number
  }>
  monthly: Array<{
    month: string
    leadsPlan: number
    leadsActual: number
    convPlan: number
    convActual: number
  }>
  quarterly: Array<{
    fy: string
    quarter: string
    leadsPlan: number
    leadsActual: number
    convPlan: number
    convActual: number
  }>
  fiscalYears: string[]
  revenueBySource: Array<{
    source: string
    revenueINR: number
  }>
}

export interface MarketingFunnelDashboardPayload {
  success: true
  generatedAt: string
  filters: {
    companies: CanonicalCompany[]
    preset: MarketingDatePreset
    fromDate: string | null
    toDate: string | null
    search: string
    dayCount: number
  }
  kpis: MarketingKpiPayload
  stageFunnel: LeadFunnelSummary
  leadQuality: LeadQualityRow[]
  trafficSources: TrafficSourceDateGroup[]
  leadTarget: LeadTargetPayload
  convertedReports: ConvertedLeadsReportsPayload
  channels: ChannelCardData[]
  charts: MarketingChartsPayload
}

/* ============================================================================
   IST DATE & FILTER NORMALIZATION HELPERS
============================================================================ */

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

export function getTodayIstYmd(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}

export function addDaysYmd(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays))
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`
}

function diffDaysInclusive(fromYmd: string, toYmd: string): number {
  const [y1, m1, d1] = fromYmd.split('-').map(Number)
  const [y2, m2, d2] = toYmd.split('-').map(Number)
  const t1 = Date.UTC(y1, m1 - 1, d1)
  const t2 = Date.UTC(y2, m2 - 1, d2)
  return Math.max(1, Math.round((t2 - t1) / 86_400_000) + 1)
}

function daysInMonth(year: number, month1Based: number): number {
  return new Date(Date.UTC(year, month1Based, 0)).getUTCDate()
}

export function normalizeCanonicalCompany(raw: unknown): CanonicalCompany | null {
  const s = String(raw ?? '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, ' ')
  if (!s) return null
  if (s === 'KTAHV' || s === 'KATAHV' || s.includes('HEALING VILLAGE') || s.includes('AYURVEDIC CENT')) {
    return 'KTAHV'
  }
  if (s === 'VILLARAAG' || s === 'VILARAAG' || s === 'VILLA RAAG' || s.includes('VILLA RAAG') || s.includes('VILLARAAG')) {
    return 'VILLARAAG'
  }
  if (s === 'KAPPL' || s === 'KPPL' || s.includes('AYURVEDIC PRODUCTS')) {
    return 'KAPPL'
  }
  return null
}

export function parseCompaniesInput(raw?: string[] | string | null): CanonicalCompany[] {
  if (!raw) return [...ALL_COMPANIES]
  const items = Array.isArray(raw)
    ? raw.flatMap((x) => String(x).split(','))
    : String(raw).split(',')
  const normalized = items
    .map((x) => x.trim())
    .filter(Boolean)
  if (normalized.length === 0 || normalized.some((x) => x.toUpperCase() === 'ALL')) {
    return [...ALL_COMPANIES]
  }
  const set = new Set<CanonicalCompany>()
  for (const item of normalized) {
    const c = normalizeCanonicalCompany(item)
    if (c) set.add(c)
  }
  return set.size > 0 ? Array.from(set) : [...ALL_COMPANIES]
}

const MONTH_NAME_TO_INDEX: Record<string, number> = {
  JAN: 1,
  JANUARY: 1,
  FEB: 2,
  FEBRUARY: 2,
  MAR: 3,
  MARCH: 3,
  APR: 4,
  APRIL: 4,
  MAY: 5,
  JUN: 6,
  JUNE: 6,
  JUL: 7,
  JULY: 7,
  AUG: 8,
  AUGUST: 8,
  SEP: 9,
  SEPT: 9,
  SEPTEMBER: 9,
  OCT: 10,
  OCTOBER: 10,
  NOV: 11,
  NOVEMBER: 11,
  DEC: 12,
  DECEMBER: 12,
}

export function resolveMarketingFilters(input: MarketingFunnelQueryInput = {}): ResolvedMarketingFilters {
  const companies = parseCompaniesInput(input.companies)
  const today = getTodayIstYmd()
  const [ty, tm, td] = today.split('-').map(Number)

  const rawRange = String(input.range ?? '').trim().toLowerCase()
  const dateRx = /^\d{4}-\d{2}-\d{2}$/
  const rawFrom = dateRx.test(String(input.from ?? '').trim()) ? String(input.from).trim() : ''
  const rawTo = dateRx.test(String(input.to ?? '').trim()) ? String(input.to).trim() : ''

  let preset: MarketingDatePreset = 'this_month'
  let fromDate: string | null = null
  let toDate: string | null = null

  if (rawRange === 'all' || rawRange === 'all_time') {
    preset = 'all'
    fromDate = null
    toDate = null
  } else if (rawRange === 'custom' && (rawFrom || rawTo)) {
    preset = 'custom'
    const f = rawFrom || rawTo
    const t = rawTo || rawFrom
    fromDate = f <= t ? f : t
    toDate = f <= t ? t : f
  } else if (!rawRange && (rawFrom || rawTo)) {
    preset = 'custom'
    const f = rawFrom || rawTo
    const t = rawTo || rawFrom
    fromDate = f <= t ? f : t
    toDate = f <= t ? t : f
  } else if (rawRange === 'today') {
    preset = 'today'
    fromDate = today
    toDate = today
  } else if (rawRange === 'yesterday') {
    preset = 'yesterday'
    const y = addDaysYmd(today, -1)
    fromDate = y
    toDate = y
  } else if (rawRange === 'last_7_days' || rawRange === 'last7days') {
    preset = 'last_7_days'
    fromDate = addDaysYmd(today, -6)
    toDate = today
  } else if (rawRange === 'this_week') {
    preset = 'this_week'
    const utcDow = new Date(Date.UTC(ty, tm - 1, td)).getUTCDay() || 7 // 1=Mon..7=Sun
    fromDate = addDaysYmd(today, -(utcDow - 1))
    toDate = today
  } else if (rawRange === 'last_week') {
    preset = 'last_week'
    const utcDow = new Date(Date.UTC(ty, tm - 1, td)).getUTCDay() || 7
    fromDate = addDaysYmd(today, -(utcDow + 6))
    toDate = addDaysYmd(today, -utcDow)
  } else if (rawRange === 'last_month' || rawRange === 'lastmonth') {
    preset = 'last_month'
    const py = tm === 1 ? ty - 1 : ty
    const pm = tm === 1 ? 12 : tm - 1
    fromDate = `${py}-${pad2(pm)}-01`
    toDate = `${py}-${pad2(pm)}-${pad2(daysInMonth(py, pm))}`
  } else if (rawRange === 'this_year') {
    preset = 'this_year'
    fromDate = `${ty}-01-01`
    toDate = today
  } else if (rawRange === 'last_year') {
    preset = 'last_year'
    fromDate = `${ty - 1}-01-01`
    toDate = `${ty - 1}-12-31`
  } else if (input.year && /^\d{4}$/.test(String(input.year).trim())) {
    // Support /marketing-dashboard year + months filter
    const yr = Number(String(input.year).trim())
    const rawMonths = Array.isArray(input.months)
      ? input.months.flatMap((m) => String(m).split(','))
      : input.months
        ? String(input.months).split(',')
        : []
    const monthNums = rawMonths
      .map((m) => MONTH_NAME_TO_INDEX[m.trim().toUpperCase()])
      .filter((n): n is number => Boolean(n))
      .sort((a, b) => a - b)

    preset = 'custom'
    if (monthNums.length > 0) {
      const mStart = monthNums[0]
      const mEnd = monthNums[monthNums.length - 1]
      fromDate = `${yr}-${pad2(mStart)}-01`
      toDate = `${yr}-${pad2(mEnd)}-${pad2(daysInMonth(yr, mEnd))}`
    } else {
      fromDate = `${yr}-01-01`
      toDate = yr === ty ? today : `${yr}-12-31`
    }
  } else {
    // Default: this_month (fast, current, live)
    preset = 'this_month'
    fromDate = `${ty}-${pad2(tm)}-01`
    toDate = today
  }

  let prevFromDate: string | null = null
  let prevToDate: string | null = null
  let dayCount = 30

  if (fromDate && toDate) {
    dayCount = diffDaysInclusive(fromDate, toDate)
    prevToDate = addDaysYmd(fromDate, -1)
    prevFromDate = addDaysYmd(prevToDate, -(dayCount - 1))
  } else {
    // For all-time, compare current month vs previous month for MoM indicator
    const curStart = `${ty}-${pad2(tm)}-01`
    dayCount = diffDaysInclusive('2025-01-01', today)
    prevToDate = addDaysYmd(curStart, -1)
    prevFromDate = addDaysYmd(prevToDate, -(td - 1))
  }

  const rawChannels = Array.isArray(input.channels)
    ? input.channels.flatMap((c) => String(c).split(','))
    : input.channels
      ? String(input.channels).split(',')
      : []
  const channels = rawChannels.map((c) => c.trim()).filter(Boolean)

  return {
    companies,
    preset,
    fromDate,
    toDate,
    prevFromDate,
    prevToDate,
    search: String(input.search ?? '').trim(),
    channels,
    dayCount,
  }
}

export function parseQueryFromSearchParams(sp: URLSearchParams): MarketingFunnelQueryInput {
  const companies = sp.getAll('company').concat(sp.getAll('companies'), sp.getAll('properties'))
  const months = sp.getAll('months').concat(sp.getAll('month'))
  const channels = sp.getAll('channels').concat(sp.getAll('channel'))
  return {
    companies: companies.length > 0 ? companies : null,
    range: sp.get('range') || sp.get('preset') || sp.get('dateRangeType') || null,
    from: sp.get('from') || sp.get('startDate') || null,
    to: sp.get('to') || sp.get('endDate') || null,
    search: sp.get('search') || sp.get('q') || null,
    year: sp.get('year') || null,
    months: months.length > 0 ? months : null,
    channels: channels.length > 0 ? channels : null,
    force: sp.get('force') === '1',
  }
}

/* ============================================================================
   GEOGRAPHY, CHANNEL, ONLINE/OFFLINE & CATEGORY CLASSIFIERS
============================================================================ */

const INDIAN_STATES_MAP: Array<{ pattern: RegExp; canonical: string }> = [
  { pattern: /\bkerala\b|\bpalakkad\b|\bkochi\b|\bernakulam\b|\btrivandrum\b|\bthiruvananthapuram\b|\bthrissur\b|\bkozhikode\b|\bcalicut\b/i, canonical: 'Kerala' },
  { pattern: /\bmaharashtra\b|\bmumbai\b|\bpune\b|\bnagpur\b|\bthane\b|\bnashik\b/i, canonical: 'Maharashtra' },
  { pattern: /\bkarnataka\b|\bbangalore\b|\bbengaluru\b|\bmysore\b|\bmysuru\b|\bmangalore\b/i, canonical: 'Karnataka' },
  { pattern: /\bdelhi\b|\bnew delhi\b|\bncr\b/i, canonical: 'Delhi' },
  { pattern: /\btamil\s*nadu\b|\bchennai\b|\bcoimbatore\b|\bmadurai\b|\bsalem\b|\btrichy\b/i, canonical: 'Tamil Nadu' },
  { pattern: /\btelangana\b|\bhyderabad\b|\bsecunderabad\b|\bwarangal\b/i, canonical: 'Telangana' },
  { pattern: /\bandhra\s*pradesh\b|\bvisakhapatnam\b|\bvijayawada\b|\bguntur\b|\btirupati\b/i, canonical: 'Andhra Pradesh' },
  { pattern: /\bgujarat\b|\bahmedabad\b|\bsurat\b|\bvadodara\b|\brajkot\b/i, canonical: 'Gujarat' },
  { pattern: /\buttar\s*pradesh\b|\blucknow\b|\bnoida\b|\bghaziabad\b|\bkanpur\b|\bvaranasi\b|\bagra\b/i, canonical: 'Uttar Pradesh' },
  { pattern: /\bharyana\b|\bgurgaon\b|\bgurugram\b|\bfaridabad\b|\bchandigarh\b/i, canonical: 'Haryana' },
  { pattern: /\bwest\s*bengal\b|\bkolkata\b|\bhowrah\b|\bsiliguri\b/i, canonical: 'West Bengal' },
  { pattern: /\brajasthan\b|\bjaipur\b|\budaipur\b|\bjodhpur\b|\bkota\b/i, canonical: 'Rajasthan' },
  { pattern: /\bmadhya\s*pradesh\b|\bbhopal\b|\bindore\b|\bgwalior\b|\bjabalpur\b/i, canonical: 'Madhya Pradesh' },
  { pattern: /\bpunjab\b|\bludhiana\b|\bamritsar\b|\bjalandhar\b|\bmohali\b/i, canonical: 'Punjab' },
  { pattern: /\bbihar\b|\bpatna\b|\bgaya\b/i, canonical: 'Bihar' },
  { pattern: /\bodisha\b|\borissa\b|\bbhubaneswar\b|\bcuttack\b/i, canonical: 'Odisha' },
  { pattern: /\bassam\b|\bguwahati\b/i, canonical: 'Assam' },
  { pattern: /\bjharkhand\b|\branchi\b|\bjamshedpur\b/i, canonical: 'Jharkhand' },
  { pattern: /\bchhattisgarh\b|\braipur\b/i, canonical: 'Chhattisgarh' },
  { pattern: /\buttarakhand\b|\bdehradun\b|\bharidwar\b|\brishikesh\b/i, canonical: 'Uttarakhand' },
  { pattern: /\bhimachal\b|\bshimla\b|\bmanali\b/i, canonical: 'Himachal Pradesh' },
  { pattern: /\bgoa\b|\bpanaji\b/i, canonical: 'Goa' },
  { pattern: /\bjammu\b|\bkashmir\b|\bsrinagar\b/i, canonical: 'Jammu & Kashmir' },
]

function inferStateFromPinOrText(pin?: string | null, text?: string | null): string {
  const raw = String(text ?? '').trim()
  if (raw) {
    for (const item of INDIAN_STATES_MAP) {
      if (item.pattern.test(raw)) return item.canonical
    }
  }
  const cleanPin = String(pin ?? '').replace(/\D/g, '')
  const pinMatch = cleanPin.length === 6 ? cleanPin : (raw.match(/\b([1-8]\d{5})\b/)?.[1] ?? '')
  if (pinMatch) {
    const p2 = Number(pinMatch.slice(0, 2))
    if (p2 === 11) return 'Delhi'
    if (p2 >= 12 && p2 <= 13) return 'Haryana'
    if (p2 >= 14 && p2 <= 16) return 'Punjab'
    if (p2 === 17) return 'Himachal Pradesh'
    if (p2 >= 18 && p2 <= 19) return 'Jammu & Kashmir'
    if (p2 >= 20 && p2 <= 28) return 'Uttar Pradesh'
    if (p2 >= 30 && p2 <= 34) return 'Rajasthan'
    if (p2 >= 36 && p2 <= 39) return 'Gujarat'
    if (p2 >= 40 && p2 <= 44) return 'Maharashtra'
    if (p2 >= 45 && p2 <= 48) return 'Madhya Pradesh'
    if (p2 === 49) return 'Chhattisgarh'
    if (p2 === 50) return 'Telangana'
    if (p2 >= 51 && p2 <= 53) return 'Andhra Pradesh'
    if (p2 >= 56 && p2 <= 59) return 'Karnataka'
    if (p2 >= 60 && p2 <= 64) return 'Tamil Nadu'
    if (p2 >= 67 && p2 <= 69) return 'Kerala'
    if (p2 >= 70 && p2 <= 74) return 'West Bengal'
    if (p2 >= 75 && p2 <= 77) return 'Odisha'
    if (p2 === 78) return 'Assam'
    if (p2 >= 80 && p2 <= 85) return 'Bihar'
  }
  return ''
}

const KNOWN_CITIES: Array<{ pattern: RegExp; canonical: string }> = [
  { pattern: /\bmumbai\b|\bthane\b|\bnavi mumbai\b/i, canonical: 'Mumbai' },
  { pattern: /\bnew delhi\b|\bdelhi\b/i, canonical: 'Delhi' },
  { pattern: /\bbengaluru\b|\bbangalore\b/i, canonical: 'Bengaluru' },
  { pattern: /\bhyderabad\b|\bsecunderabad\b/i, canonical: 'Hyderabad' },
  { pattern: /\bchennai\b/i, canonical: 'Chennai' },
  { pattern: /\bkolkata\b/i, canonical: 'Kolkata' },
  { pattern: /\bpune\b/i, canonical: 'Pune' },
  { pattern: /\bahmedabad\b/i, canonical: 'Ahmedabad' },
  { pattern: /\bkochi\b|\bernakulam\b|\bcochin\b/i, canonical: 'Kochi' },
  { pattern: /\bpalakkad\b/i, canonical: 'Palakkad' },
  { pattern: /\bthiruvananthapuram\b|\btrivandrum\b/i, canonical: 'Thiruvananthapuram' },
  { pattern: /\bthrissur\b/i, canonical: 'Thrissur' },
  { pattern: /\bkozhikode\b|\bcalicut\b/i, canonical: 'Kozhikode' },
  { pattern: /\bcoimbatore\b/i, canonical: 'Coimbatore' },
  { pattern: /\bgurugram\b|\bgurgaon\b/i, canonical: 'Gurugram' },
  { pattern: /\bnoida\b/i, canonical: 'Noida' },
  { pattern: /\bjaipur\b/i, canonical: 'Jaipur' },
  { pattern: /\blucknow\b/i, canonical: 'Lucknow' },
  { pattern: /\bsurat\b/i, canonical: 'Surat' },
  { pattern: /\bindore\b/i, canonical: 'Indore' },
  { pattern: /\bchandigarh\b/i, canonical: 'Chandigarh' },
]

function normalizeCountry(raw?: string | null, fallbackState?: string): string {
  const s = String(raw ?? '').trim()
  if (!s) return fallbackState ? 'India' : 'India'
  const low = s.toLowerCase()
  if (low === 'in' || low === 'ind' || low.includes('india') || low === 'bharat') return 'India'
  if (low === 'us' || low === 'usa' || low.includes('united states') || low.includes('america')) return 'USA'
  if (low === 'uk' || low === 'gb' || low.includes('united kingdom') || low.includes('england') || low.includes('britain')) return 'UK'
  if (low === 'ae' || low === 'uae' || low.includes('emirates') || low.includes('dubai')) return 'UAE'
  if (low.includes('germany') || low === 'de') return 'Germany'
  if (low.includes('france') || low === 'fr') return 'France'
  if (low.includes('australia') || low === 'au') return 'Australia'
  if (low.includes('canada') || low === 'ca') return 'Canada'
  if (low.includes('singapore') || low === 'sg') return 'Singapore'
  if (low.includes('russia') || low === 'ru') return 'Russia'
  if (low.includes('switzerland') || low === 'ch') return 'Switzerland'
  if (low.includes('italy') || low === 'it') return 'Italy'
  if (low.includes('spain') || low === 'es') return 'Spain'
  if (low.includes('netherlands') || low === 'nl') return 'Netherlands'
  if (low.includes('saudi') || low === 'sa') return 'Saudi Arabia'
  if (low.includes('oman') || low === 'om') return 'Oman'
  if (low.includes('qatar') || low === 'qa') return 'Qatar'
  if (low === 'na' || low === 'n/a' || low === 'null' || low === 'undefined' || low === '-') {
    return fallbackState ? 'India' : 'Unspecified'
  }
  return s.charAt(0).toUpperCase() + s.slice(1)
}

export type AcquisitionBucket = 'direct' | 'travelAgent' | 'reference' | 'returningClient'

export function classifyAcquisitionBucket(params: {
  sourceKey: string
  nbdCrr?: string | null
  repeatClient?: string | null
}): AcquisitionBucket {
  const nbd = String(params.nbdCrr ?? '').trim().toUpperCase()
  const rep = String(params.repeatClient ?? '').trim().toLowerCase()
  const src = params.sourceKey.toUpperCase()

  if (nbd === 'CRR' || rep === 'yes' || src === 'CRR' || src.includes('REPEAT') || src.includes('RETURNING')) {
    return 'returningClient'
  }
  if (src.includes('TRAVEL AGENT') || src === 'OTA' || src.includes('AGENT') || src.includes('B2B')) {
    return 'travelAgent'
  }
  if (src.includes('REFERENCE') || src.includes('REFERRAL') || src.includes('MANAGEMENT')) {
    return 'reference'
  }
  return 'direct'
}

export function isOnlineSource(sourceKey: string, orderType?: string | null): boolean {
  const ot = String(orderType ?? '').toUpperCase()
  if (ot.includes('ONLINE')) return true
  const s = sourceKey.toUpperCase()
  return (
    s.includes('FACEBOOK') ||
    s.includes('GOOGLE') ||
    s.includes('WEBSITE') ||
    s.includes('ONLINE') ||
    s.includes('BOOKING ENGINE') ||
    s.includes('BOOKING_ENGINE') ||
    s.includes('AI') ||
    s.includes('PRIYA') ||
    s.includes('AARIKA') ||
    s.includes('ANJALI') ||
    s.includes('ZOPIM') ||
    s.includes('SITE EXIT') ||
    s.includes('MAGENTO') ||
    s.includes('SHOPIFY') ||
    s.includes('INSTAGRAM') ||
    s.includes('WHATSAPP') ||
    s === 'OTA'
  )
}

export interface CanonicalChannelMeta {
  id: string
  label: string
}

export function mapSourceToCanonicalChannel(sourceKey: string, sourceLabel: string): CanonicalChannelMeta {
  const s = sourceKey.toUpperCase()
  if (s === 'FACEBOOK' || s.includes('FACEBOOK') && !s.includes('AI')) {
    return { id: 'facebook_ads', label: 'Facebook / Instagram Ads' }
  }
  if (s === 'GOOGLE' || s.includes('GOOGLE') || s.includes('PPC') || s.includes('ADWORD')) {
    return { id: 'google_ppc', label: 'Google PPC' }
  }
  if (s.includes('PRIYA') || s.includes('AARIKA') || s.includes('ANJALI') || s.includes('AI-') || s.includes('AI CHAT')) {
    return { id: 'ai_assistants', label: 'AI Chat Assistants (Priya / Aarika / Anjali)' }
  }
  if (s === 'WEBSITE' || s.includes('WEBSITE') || s.includes('SITE EXIT') || s.includes('ZOPIM')) {
    return { id: 'website_organic', label: 'Website & Live Chat' }
  }
  if (s === 'IVR' || s.includes('IVR') || s.includes('KNOWLARITY')) {
    return { id: 'ivr', label: 'IVR / Inbound Telephony' }
  }
  if (s.includes('ONLINE ORDER') || s.includes('ONLINE BOOKING') || s.includes('BOOKING_ENGINE') || s.includes('MAGENTO') || s.includes('SHOPIFY')) {
    return { id: 'online_order', label: 'Online Order & Booking Engine' }
  }
  if (s.includes('TRAVEL AGENT') || s === 'OTA') {
    return { id: 'travel_agent', label: 'Travel Agent & OTA' }
  }
  if (s.includes('REFERENCE') || s.includes('REFERRAL') || s.includes('MANAGEMENT')) {
    return { id: 'reference', label: 'Reference & Management' }
  }
  if (s === 'CRR') {
    return { id: 'crr_returning', label: 'CRR (Returning Clients)' }
  }
  if (s === 'DIRECT' || s.includes('WALK')) {
    return { id: 'direct_walkin', label: 'Direct / Walk-In' }
  }
  if (s === 'OTHERS') {
    return { id: 'others', label: 'Others' }
  }
  return {
    id: s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'others',
    label: sourceLabel || 'Others',
  }
}

/* ============================================================================
   SQL EXPRESSIONS & SAFE NUMERIC HELPERS
============================================================================ */

const LEAD_COMPANY_SQL = `
  CASE
    WHEN LOWER(TRIM(COALESCE(s.Lead_Relates_to_which_company, ''))) = 'villaraag'
      OR LOWER(TRIM(COALESCE(s.Lead_Relates_to_which_company, ''))) LIKE '%villa%raag%'
      OR (TRIM(COALESCE(s.Lead_Relates_to_which_company, '')) = '' AND UPPER(TRIM(COALESCE(s.KAPPL_KTAHV, ''))) IN ('VILLARAAG', 'VILARAAG'))
      THEN 'VILLARAAG'
    WHEN LOWER(TRIM(COALESCE(s.Lead_Relates_to_which_company, ''))) IN (
      'kairali the ayurvedic healing village',
      'kairali ayurvedic centers',
      'kairali ayurvedic center',
      'kairali ayurvedic healing village',
      'ktahv',
      'katahv'
    )
      OR LOWER(TRIM(COALESCE(s.Lead_Relates_to_which_company, ''))) LIKE '%healing village%'
      OR LOWER(TRIM(COALESCE(s.Lead_Relates_to_which_company, ''))) LIKE '%ayurvedic cent%'
      OR (TRIM(COALESCE(s.Lead_Relates_to_which_company, '')) = '' AND UPPER(TRIM(COALESCE(s.KAPPL_KTAHV, ''))) IN ('KTAHV', 'KATAHV'))
      THEN 'KTAHV'
    ELSE 'KAPPL'
  END
`

const LEAD_EFFECTIVE_DT_SQL = `
  CASE
    WHEN m.Date_Time IS NULL OR m.Date_Time < '2000-01-01 00:00:00'
      THEN m.Timestamp
    ELSE m.Date_Time
  END
`

function parseAmount(val: unknown): number {
  if (val === null || val === undefined || val === '') return 0
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0
  const cleaned = String(val).replace(/[^0-9.-]+/g, '')
  const n = Number(cleaned)
  return Number.isFinite(n) ? n : 0
}

function round1(n: number): number {
  return Number.isFinite(n) ? Math.round(n * 10) / 10 : 0
}

function round2(n: number): number {
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0
}

function pctDelta(actual: number, plan: number): number {
  if (!plan || plan === 0) return actual > 0 ? 100 : 0
  return round1(((actual - plan) / Math.abs(plan)) * 100)
}

function normalizeMobile10(raw?: unknown): string {
  const digits = String(raw ?? '').replace(/\D/g, '')
  return digits.length >= 10 ? digits.slice(-10) : ''
}

function cleanTreatmentName(raw?: string | null, company?: CanonicalCompany, billingType?: string | null): string {
  const s = String(raw ?? '').trim()
  if (s && !/^(na|n\/a|null|undefined|-|--|none)$/i.test(s)) {
    // Strip trailing "-Single" / "-Double" suffix so treatment report groups by therapy cleanly
    return s.replace(/\s*-\s*(Single|Double|Triple)\s*$/i, '').trim()
  }
  if (company === 'KAPPL') {
    const bt = String(billingType ?? '').trim()
    if (bt && !/^(na|n\/a|null|undefined|-)$/i.test(bt)) {
      if (/razorpay|online|cod|cash on delivery/i.test(bt)) return 'Ayurvedic Products (Online Retail)'
      if (/^b2b$/i.test(bt)) return 'Ayurvedic Products (B2B Wholesale)'
      if (/^b2d/i.test(bt) || /doctor/i.test(bt)) return 'Ayurvedic Products (Doctor / Clinic)'
      if (/^b2c$/i.test(bt)) return 'Ayurvedic Products (Direct Consumer)'
      return `Ayurvedic Products (${bt})`
    }
    return 'Ayurvedic Products & Medicines'
  }
  if (company === 'VILLARAAG') return 'Villa Raag Wellness Stay'
  return 'Ayurvedic Wellness Consultation'
}

function cleanOccupancyLabel(params: {
  company: CanonicalCompany
  roomType?: string | null
  adults?: number | null
  orderType?: string | null
}): string {
  if (params.company === 'KAPPL') {
    const ot = String(params.orderType ?? '').trim().toUpperCase()
    if (ot.includes('ONLINE')) return 'Online Product Order'
    if (ot.includes('SAMPLE')) return 'Sample Order'
    return 'Direct / Assisted Product Order'
  }
  const rt = String(params.roomType ?? '').trim().toLowerCase()
  if (rt.includes('single')) return 'Single Occupancy'
  if (rt.includes('double') || rt.includes('twin')) return 'Double Occupancy'
  if (rt.includes('triple') || rt.includes('group') || rt.includes('family')) return 'Triple / Group Occupancy'
  const ad = Number(params.adults ?? 0)
  if (ad === 1) return 'Single Occupancy'
  if (ad === 2) return 'Double Occupancy'
  if (ad >= 3) return 'Triple / Group Occupancy'
  return 'Standard Occupancy'
}

function cleanGenderLabel(raw?: string | null): string {
  const s = String(raw ?? '').trim().toUpperCase()
  if (s === 'M' || s === 'MALE' || s.startsWith('MR')) return 'Male'
  if (s === 'F' || s === 'FEMALE' || s.startsWith('MRS') || s.startsWith('MS')) return 'Female'
  if (s && s !== 'UNDEFINED' && s !== 'NULL' && s !== 'NA' && s !== 'N/A' && s !== '-') return 'Other'
  return 'Unspecified'
}

/* ============================================================================
   CACHE & ENRICHMENT SNAPSHOTS
============================================================================ */

interface BookingEnrichmentMaps {
  expiresAt: number
  ktahvByResId: Map<
    string,
    {
      pkg: string
      gender: string
      roomType: string
      adults: number
      country: string
      state: string
      city: string
      repeatClient: string
      recvAmt: number
      avStatus: string
    }
  >
  vrByResId: Map<
    string,
    {
      pkg: string
      gender: string
      roomCat: string
      adults: number
      country: string
      sourceType: string
    }
  >
  ordersByOrderId: Map<
    string,
    {
      orderType: string
      billingType: string
      state: string
      city: string
    }
  >
  masterConvByOrderId: Map<
    string,
    {
      utmCampaign: string
      state: string
      city: string
    }
  >
}

interface CachedDashboardEntry {
  expiresAt: number
  payload: MarketingFunnelDashboardPayload
  classifiedStageLeads: Array<{
    leadId: string
    company: CanonicalCompany
    source: string
    sortDt: number
    stages: Record<FunnelStageKey, boolean>
  }>
}

interface HistoricalTrendsSnapshot {
  expiresAt: number
  planRowsRaw: any[]
  monthlyLeadsTrendRaw: any[]
  monthlyConvTrendRaw: any[]
  monthlySpendTrendRaw: any[]
}

const CACHE_TTL_MS = 60_000
const HISTORICAL_TRENDS_TTL_MS = 30 * 60_000
const MAX_DASHBOARD_CACHE = 20

declare global {
  var _marketingEnrichmentCache: BookingEnrichmentMaps | undefined
  var _marketingHistoricalTrendsCache: HistoricalTrendsSnapshot | undefined
  var _marketingMonthlyLeadsTrendCache: { expiresAt: number; rows: any[] } | undefined
  var _marketingMonthlyLeadsTrendPromise: Promise<any[]> | undefined
  var _marketingDashboardCache: Map<string, CachedDashboardEntry> | undefined
}

function loadMonthlyLeadsTrend(pool: any, force = false): Promise<any[]> {
  const now = Date.now()
  if (!force && global._marketingMonthlyLeadsTrendCache && global._marketingMonthlyLeadsTrendCache.expiresAt > now) {
    return Promise.resolve(global._marketingMonthlyLeadsTrendCache.rows)
  }
  if (!force && global._marketingMonthlyLeadsTrendPromise) {
    return global._marketingMonthlyLeadsTrendPromise
  }

  const p = pool
    .query(
      `SELECT
         DATE_FORMAT(eff_dt, '%Y-%m') AS ym,
         company,
         COALESCE(NULLIF(TRIM(Verified_Source), ''), NULLIF(TRIM(Data_Source), ''), 'Others') AS src,
         COUNT(*) AS cnt
       FROM (
         SELECT
           (${LEAD_EFFECTIVE_DT_SQL}) AS eff_dt,
           (${LEAD_COMPANY_SQL}) AS company,
           m.Verified_Source,
           m.Data_Source,
           ROW_NUMBER() OVER (PARTITION BY m.lead_id ORDER BY s.Timestamp_2 DESC, s.sl_no DESC, m.sl_no DESC) AS rn
         FROM master_buffer m
         STRAIGHT_JOIN staging_buffer_new s ON s.Lead_id = m.lead_id
         WHERE m.Timestamp >= '2024-04-01 00:00:00'
           AND m.lead_id IS NOT NULL AND m.lead_id != '' AND m.lead_id != '-'
           AND LOWER(COALESCE(m.WebSite_Name, '')) NOT LIKE '%kserve api outcome%'
       ) t
       WHERE rn = 1 AND eff_dt >= '2024-04-01 00:00:00'
       GROUP BY ym, company, src`
    )
    .then(([rows]: any) => {
      const safeRows = rows || []
      global._marketingMonthlyLeadsTrendCache = {
        expiresAt: Date.now() + HISTORICAL_TRENDS_TTL_MS,
        rows: safeRows,
      }
      if (global._marketingHistoricalTrendsCache) {
        global._marketingHistoricalTrendsCache.monthlyLeadsTrendRaw = safeRows
      }
      return safeRows
    })
    .finally(() => {
      global._marketingMonthlyLeadsTrendPromise = undefined
    })

  global._marketingMonthlyLeadsTrendPromise = p
  return p
}

function isPaymentReceivedStatus(status: string | undefined | null): boolean {
  return String(status ?? '').trim().toLowerCase() === 'payment received'
}

function isKtahvBookingVerified(
  isVerFlag: boolean,
  statusLower: string,
  recvAmt: number,
  avStatus: string | undefined | null
): boolean {
  return (
    statusLower === 'confirmed' &&
    (isVerFlag || isPaymentReceivedStatus(avStatus) || (Number(recvAmt) || 0) > 0)
  )
}

async function loadHistoricalMonthlyTrends(
  pool: any,
  force = false
): Promise<HistoricalTrendsSnapshot & { leadsTrendReady: boolean }> {
  const now = Date.now()
  if (!force && global._marketingHistoricalTrendsCache && global._marketingHistoricalTrendsCache.expiresAt > now) {
    const cachedLeads = global._marketingMonthlyLeadsTrendCache
    if (cachedLeads && cachedLeads.expiresAt > now) {
      return {
        ...global._marketingHistoricalTrendsCache,
        monthlyLeadsTrendRaw: cachedLeads.rows,
        leadsTrendReady: true,
      }
    }
    // Kick off heavy historical leads query in the background so cold loads stay sub-second
    void loadMonthlyLeadsTrend(pool, false).catch(() => {})
    return {
      ...global._marketingHistoricalTrendsCache,
      leadsTrendReady: false,
    }
  }

  const leadsPromise = force ? loadMonthlyLeadsTrend(pool, true) : null
  if (!force) {
    void loadMonthlyLeadsTrend(pool, false).catch(() => {})
  }

  const [
    [planRowsRaw],
    [monthlyNonKtahvConvRaw],
    [ktahvHistConvRaw],
    [monthlySpendTrendRaw],
    awaitedMonthlyLeadsRaw,
  ]: any =
    await Promise.all([
      pool.query(
        `SELECT
           company,
           medium,
           year,
           month,
           SUM(planned_lead_received) AS planLeads,
           SUM(planned_conversion_quantity) AS planConv,
           SUM(planned_conversion_amount) AS planAmt,
           SUM(expense_amount) AS planSpend
         FROM marketing_campaign_expense
         WHERE year >= 2024
         GROUP BY company, medium, year, month`
      ),
      pool.query(
        `SELECT
           DATE_FORMAT(date_and_time, '%Y-%m') AS ym,
           company,
           COALESCE(NULLIF(TRIM(verified_source), ''), NULLIF(TRIM(data_source), ''), 'Others') AS src,
           SUM(CASE WHEN is_verified = 1 AND ((company = 'KAPPL' AND COALESCE(return_id, '') = '') OR (company <> 'KAPPL' AND LOWER(COALESCE(booking_status, '')) = 'confirmed')) THEN 1 ELSE 0 END) AS verCnt,
           SUM(CASE WHEN is_verified = 1 AND ((company = 'KAPPL' AND COALESCE(return_id, '') = '') OR (company <> 'KAPPL' AND LOWER(COALESCE(booking_status, '')) = 'confirmed'))
             THEN CASE WHEN company = 'KAPPL' THEN COALESCE(NULLIF(amount_after_return, 0), conversion_amount, 0) ELSE COALESCE(conversion_amount, 0) END ELSE 0 END) AS verAmt
         FROM conversion_updates_employeewise
         WHERE date_and_time >= '2024-04-01 00:00:00'
           AND company <> 'KTAHV'
         GROUP BY ym, company, src`
      ),
      pool.query(
        `SELECT
           DATE_FORMAT(date_and_time, '%Y-%m') AS ym,
           booking_order_id,
           is_verified,
           conversion_amount,
           COALESCE(NULLIF(TRIM(verified_source), ''), NULLIF(TRIM(data_source), ''), 'Others') AS src
         FROM conversion_updates_employeewise
         WHERE date_and_time >= '2024-04-01 00:00:00'
           AND company = 'KTAHV'
           AND LOWER(COALESCE(booking_status, '')) = 'confirmed'`
      ),
      pool.query(
        `SELECT
           DATE_FORMAT(date, '%Y-%m') AS ym,
           company,
           COALESCE(NULLIF(TRIM(source), ''), 'Others') AS src,
           SUM(expense_amount) AS spend
         FROM expense_performance
         WHERE date >= '2024-04-01'
         GROUP BY ym, company, src`
      ),
      leadsPromise ?? Promise.resolve(global._marketingMonthlyLeadsTrendCache?.rows || []),
    ])

  const leadsTrendReady =
    Boolean(leadsPromise) ||
    Boolean(global._marketingMonthlyLeadsTrendCache && global._marketingMonthlyLeadsTrendCache.expiresAt > Date.now())
  const monthlyLeadsTrendRaw = awaitedMonthlyLeadsRaw || []

  // Verify KTAHV historical confirmed bookings where is_verified flag was not synced
  const unflaggedKtahvIds = [
    ...new Set(
      (ktahvHistConvRaw || [])
        .filter((r: any) => Number(r.is_verified) !== 1)
        .map((r: any) => String(r.booking_order_id ?? '').trim())
        .filter(Boolean)
    ),
  ] as string[]

  const recvAmtByResId = new Map<string, number>()
  const avStatusByResId = new Map<string, string>()

  if (unflaggedKtahvIds.length > 0) {
    const chunkSize = 1500
    const chunks: string[][] = []
    for (let i = 0; i < unflaggedKtahvIds.length; i += chunkSize) {
      chunks.push(unflaggedKtahvIds.slice(i, i + chunkSize))
    }
    const [p1Chunks, avChunks] = await Promise.all([
      Promise.all(
        chunks.map((ch) =>
          pool
            .query(
              `SELECT reservation_id, nb_pch_total_recv_amount
               FROM ktahv_bookings_fms_v3_part1
               WHERE reservation_id IN (?)`,
              [ch]
            )
            .catch(() => [[]])
        )
      ),
      Promise.all(
        chunks.map((ch) =>
          pool
            .query(
              `SELECT reservation_id, av_apcs_pay_recv_status
               FROM ktahv_bookings_fms_v3_av_AccountsVerify_frontoffice
               WHERE reservation_id IN (?)`,
              [ch]
            )
            .catch(() => [[]])
        )
      ),
    ])
    for (const res of p1Chunks) {
      for (const r of (res as any)[0] || []) {
        const id = String(r.reservation_id ?? '').trim()
        if (!id) continue
        const amt = parseAmount(r.nb_pch_total_recv_amount)
        if (amt > (recvAmtByResId.get(id) || 0)) recvAmtByResId.set(id, amt)
      }
    }
    for (const res of avChunks) {
      for (const r of (res as any)[0] || []) {
        const id = String(r.reservation_id ?? '').trim()
        if (!id) continue
        const st = String(r.av_apcs_pay_recv_status ?? '').trim()
        if (!st) continue
        const prev = avStatusByResId.get(id)
        if (!prev || isPaymentReceivedStatus(st)) {
          avStatusByResId.set(id, st)
        }
      }
    }
  }

  const ktahvMonthlyAgg = new Map<string, { ym: string; company: string; src: string; verCnt: number; verAmt: number }>()
  for (const r of ktahvHistConvRaw || []) {
    const boid = String(r.booking_order_id ?? '').trim()
    const isVerFlag = Number(r.is_verified) === 1
    const recvAmt = boid ? recvAmtByResId.get(boid) || 0 : 0
    const avStatus = boid ? avStatusByResId.get(boid) || '' : ''
    if (!isKtahvBookingVerified(isVerFlag, 'confirmed', recvAmt, avStatus)) continue
    const ym = String(r.ym ?? '').trim()
    const src = String(r.src ?? 'Others').trim() || 'Others'
    const key = `${ym}|${src}`
    const cur = ktahvMonthlyAgg.get(key) || { ym, company: 'KTAHV', src, verCnt: 0, verAmt: 0 }
    cur.verCnt += 1
    cur.verAmt += parseAmount(r.conversion_amount)
    ktahvMonthlyAgg.set(key, cur)
  }

  const monthlyConvTrendRaw = [
    ...(monthlyNonKtahvConvRaw || []),
    ...Array.from(ktahvMonthlyAgg.values()),
  ]

  const snap: HistoricalTrendsSnapshot = {
    expiresAt: Date.now() + HISTORICAL_TRENDS_TTL_MS,
    planRowsRaw: planRowsRaw || [],
    monthlyLeadsTrendRaw: monthlyLeadsTrendRaw || [],
    monthlyConvTrendRaw,
    monthlySpendTrendRaw: monthlySpendTrendRaw || [],
  }
  global._marketingHistoricalTrendsCache = snap
  return { ...snap, leadsTrendReady }
}

async function loadBookingEnrichmentMaps(
  pool: any,
  bookingIds: { ktahv: string[]; vr: string[]; kappl: string[]; all: string[] },
  force = false
): Promise<BookingEnrichmentMaps> {
  const now = Date.now()
  if (force || !global._marketingEnrichmentCache || global._marketingEnrichmentCache.expiresAt <= now) {
    global._marketingEnrichmentCache = {
      expiresAt: now + 5 * 60_000,
      ktahvByResId: new Map(),
      vrByResId: new Map(),
      ordersByOrderId: new Map(),
      masterConvByOrderId: new Map(),
    }
  }
  const cache = global._marketingEnrichmentCache

  const missingKtahv = [...new Set(bookingIds.ktahv.filter((id) => id && !cache.ktahvByResId.has(id)))]
  const missingVr = [...new Set(bookingIds.vr.filter((id) => id && !cache.vrByResId.has(id)))]
  const missingKappl = [...new Set(bookingIds.kappl.filter((id) => id && !cache.ordersByOrderId.has(id)))]
  const missingAll = [...new Set(bookingIds.all.filter((id) => id && !cache.masterConvByOrderId.has(id)))]

  const chunkIds = (arr: string[], size = 1500) => {
    const out: string[][] = []
    for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size))
    return out
  }

  const [kbChunks, kbAvChunks, vrRowsWrap, ofmsChunks, mcChunks] = await Promise.all([
    Promise.all(
      chunkIds(missingKtahv).map((ch) =>
        pool
          .query(
            `SELECT reservation_id, prog_pkg_name, package_type, gender, room_type, room_category,
                    number_of_adults, country, state, district, billing_address, pin_code, repeat_client,
                    nb_pch_total_recv_amount
             FROM ktahv_bookings_fms_v3_part1
             WHERE reservation_id IN (?)`,
            [ch]
          )
          .catch(() => [[]])
      )
    ),
    Promise.all(
      chunkIds(missingKtahv).map((ch) =>
        pool
          .query(
            `SELECT reservation_id, av_apcs_pay_recv_status
             FROM ktahv_bookings_fms_v3_av_AccountsVerify_frontoffice
             WHERE reservation_id IN (?)`,
            [ch]
          )
          .catch(() => [[]])
      )
    ),
    missingVr.length > 0 && cache.vrByResId.size === 0
      ? pool
          .query(
            `SELECT reservation_number, booking_id, meal_plans, meal_plan_type, room_category,
                    number_of_adults, gender, country, billing_address, source_type
             FROM villa_raag_client_booking_fms`
          )
          .catch(() => [[]])
      : Promise.resolve([[]]),
    Promise.all(
      chunkIds(missingKappl).map((ch) =>
        pool
          .query(
            `SELECT order_id, order_type, billing_type, match_state, pin_code,
                    LEFT(COALESCE(shipping_address, billing_address, ''), 240) AS addr
             FROM orders_fms
             WHERE order_id IN (?)`,
            [ch]
          )
          .catch(() => [[]])
      )
    ),
    Promise.all(
      chunkIds(missingAll).map((ch) =>
        pool
          .query(
            `SELECT order_id, utm_campaign,
                    LEFT(COALESCE(shipping_address, billing_address, ''), 240) AS addr
             FROM master_conversion_sheet_kappl_ktahv
             WHERE order_id IN (?)`,
            [ch]
          )
          .catch(() => [[]])
      )
    ),
  ])

  const kbAvStatusByResId = new Map<string, string>()
  for (const res of kbAvChunks) {
    for (const r of (res as any)[0] || []) {
      const id = String(r.reservation_id ?? '').trim()
      if (!id) continue
      const st = String(r.av_apcs_pay_recv_status ?? '').trim()
      if (!st) continue
      const prev = kbAvStatusByResId.get(id)
      if (!prev || isPaymentReceivedStatus(st)) {
        kbAvStatusByResId.set(id, st)
      }
    }
  }

  for (const res of kbChunks) {
    for (const r of (res as any)[0] || []) {
      const id = String(r.reservation_id ?? '').trim()
      if (!id) continue
      const addr = String(r.billing_address ?? '')
      const st = String(r.state ?? '').trim() || inferStateFromPinOrText(r.pin_code, addr)
      let city = String(r.district ?? '').trim()
      if (!city) {
        for (const c of KNOWN_CITIES) {
          if (c.pattern.test(addr)) {
            city = c.canonical
            break
          }
        }
      }
      const prev = cache.ktahvByResId.get(id)
      const recvAmt = Math.max(prev?.recvAmt || 0, parseAmount(r.nb_pch_total_recv_amount))
      const avStatus = kbAvStatusByResId.get(id) || prev?.avStatus || ''
      cache.ktahvByResId.set(id, {
        pkg: String(r.prog_pkg_name || r.package_type || '').trim(),
        gender: String(r.gender ?? '').trim(),
        roomType: String(r.room_type || r.room_category || '').trim(),
        adults: Number(r.number_of_adults ?? 0),
        country: String(r.country ?? '').trim(),
        state: st,
        city,
        repeatClient: String(r.repeat_client ?? '').trim(),
        recvAmt,
        avStatus,
      })
    }
  }

  // Ensure reservations present only in AccountsVerify still carry payment verification status
  for (const [id, avStatus] of kbAvStatusByResId.entries()) {
    if (!cache.ktahvByResId.has(id)) {
      cache.ktahvByResId.set(id, {
        pkg: '',
        gender: '',
        roomType: '',
        adults: 0,
        country: '',
        state: '',
        city: '',
        repeatClient: '',
        recvAmt: 0,
        avStatus,
      })
    }
  }

  for (const r of (vrRowsWrap as any)[0] || []) {
    const rec = {
      pkg: [r.room_category, r.meal_plans].map((x) => String(x ?? '').trim()).filter(Boolean).join(' · '),
      gender: String(r.gender ?? '').trim(),
      roomCat: String(r.room_category ?? '').trim(),
      adults: Number(r.number_of_adults ?? 0),
      country: String(r.country ?? '').trim(),
      sourceType: String(r.source_type ?? '').trim(),
    }
    const rn = String(r.reservation_number ?? '').trim()
    const bid = String(r.booking_id ?? '').trim()
    if (rn) cache.vrByResId.set(rn, rec)
    if (bid) cache.vrByResId.set(bid, rec)
  }

  for (const res of ofmsChunks) {
    for (const r of (res as any)[0] || []) {
      const id = String(r.order_id ?? '').trim()
      if (!id) continue
      const addr = String(r.addr ?? '')
      const st = String(r.match_state ?? '').trim() || inferStateFromPinOrText(r.pin_code, addr)
      let city = ''
      for (const c of KNOWN_CITIES) {
        if (c.pattern.test(addr)) {
          city = c.canonical
          break
        }
      }
      cache.ordersByOrderId.set(id, {
        orderType: String(r.order_type ?? '').trim(),
        billingType: String(r.billing_type ?? '').trim(),
        state: st,
        city,
      })
    }
  }

  for (const res of mcChunks) {
    for (const r of (res as any)[0] || []) {
      const id = String(r.order_id ?? '').trim()
      if (!id) continue
      const addr = String(r.addr ?? '')
      const st = inferStateFromPinOrText('', addr)
      let city = ''
      for (const c of KNOWN_CITIES) {
        if (c.pattern.test(addr)) {
          city = c.canonical
          break
        }
      }
      cache.masterConvByOrderId.set(id, {
        utmCampaign: String(r.utm_campaign ?? '').trim(),
        state: st,
        city,
      })
    }
  }

  return cache
}

/* ============================================================================
   CONVERTED REPORTS AGGREGATOR HELPER
============================================================================ */

interface RawLeadRecord {
  leadId: string
  date: string
  company: CanonicalCompany
  sourceKey: string
  sourceLabel: string
  nbdCrr: 'NBD' | 'CRR'
  intent: 'high' | 'medium' | 'low' | 'unclassified'
  treatment: string
  campaign: string
  country: string
  state: string
  city: string
  isOnline: boolean
  isDomestic: boolean
  bucket: AcquisitionBucket
  assignedTo: string
  sbnStatus: string
  hasSbnIntent: boolean
  hasSbnEval: boolean
  isSbnConv: boolean
  mobile10: string
  sortDt: number
}

interface RawConversionRecord {
  date: string
  company: CanonicalCompany
  bookingOrderId: string
  sourceKey: string
  sourceLabel: string
  nbdCrr: string
  isVerified: boolean
  isUnverified: boolean
  isCancelled: boolean
  amount: number
  treatment: string
  campaign: string
  gender: string
  occupancy: string
  city: string
  state: string
  country: string
  isOnline: boolean
  isDomestic: boolean
  bucket: AcquisitionBucket
  mobile10: string
}

function buildConvertedDimensionSet(
  leads: RawLeadRecord[],
  verifiedConvs: RawConversionRecord[]
): ConvertedDimensionSet {
  // General table: Direct, Travel Agent, Reference, Returning Client
  const bucketMeta: Array<{ key: AcquisitionBucket; label: string }> = [
    { key: 'direct', label: 'Direct' },
    { key: 'travelAgent', label: 'Travel Agent' },
    { key: 'reference', label: 'Reference' },
    { key: 'returningClient', label: 'Returning Client' },
  ]

  const general: ConvertedGeneralRow[] = bucketMeta.map(({ key, label }) => {
    const lCnt = leads.filter((l) => l.bucket === key).length
    const cList = verifiedConvs.filter((c) => c.bucket === key)
    const cCnt = cList.length
    const cAmt = Math.round(cList.reduce((sum, c) => sum + c.amount, 0))
    return {
      name: label,
      totalLeads: lCnt,
      convertedLeads: cCnt,
      conversionRate: lCnt > 0 ? round1((cCnt / lCnt) * 100) : cCnt > 0 ? 100 : 0,
      conversionAmount: cAmt,
      avgTicketSize: cCnt > 0 ? Math.round(cAmt / cCnt) : 0,
    }
  })

  function buildCategoryRows(
    leadKeyFn: ((l: RawLeadRecord) => string) | null,
    convKeyFn: (c: RawConversionRecord) => string,
    maxRows = 15
  ): ConvertedCategoryRow[] {
    const map = new Map<
      string,
      Record<AcquisitionBucket, { leads: number; conv: number; amt: number }>
    >()

    const ensure = (name: string) => {
      let row = map.get(name)
      if (!row) {
        row = {
          direct: { leads: 0, conv: 0, amt: 0 },
          travelAgent: { leads: 0, conv: 0, amt: 0 },
          reference: { leads: 0, conv: 0, amt: 0 },
          returningClient: { leads: 0, conv: 0, amt: 0 },
        }
        map.set(name, row)
      }
      return row
    }

    if (leadKeyFn) {
      for (const l of leads) {
        const k = leadKeyFn(l)
        if (!k) continue
        ensure(k)[l.bucket].leads += 1
      }
    }

    for (const c of verifiedConvs) {
      const k = convKeyFn(c)
      if (!k) continue
      const cell = ensure(k)[c.bucket]
      cell.conv += 1
      cell.amt += c.amount
    }

    // If lead dimension isn't captured on raw leads (e.g. Gender / Occupancy),
    // set totalLeads >= convertedLeads so conversion rate never divides by 0.
    const rows: Array<{ row: ConvertedCategoryRow; totalConv: number; totalAmt: number; totalLeads: number }> = []
    for (const [name, buckets] of map.entries()) {
      const mkMetrics = (b: { leads: number; conv: number; amt: number }): ConvertedCategoryMetrics => {
        const effLeads = leadKeyFn ? b.leads : Math.max(b.leads, b.conv)
        const amt = Math.round(b.amt)
        return {
          totalLeads: effLeads,
          convertedLeads: b.conv,
          conversionRate: effLeads > 0 ? round1(Math.min(100, (b.conv / effLeads) * 100)) : b.conv > 0 ? 100 : 0,
          conversionAmount: amt,
        }
      }

      const direct = mkMetrics(buckets.direct)
      const travelAgent = mkMetrics(buckets.travelAgent)
      const reference = mkMetrics(buckets.reference)
      const returningClient = mkMetrics(buckets.returningClient)
      const totalConv =
        direct.convertedLeads +
        travelAgent.convertedLeads +
        reference.convertedLeads +
        returningClient.convertedLeads
      const totalAmt =
        direct.conversionAmount +
        travelAgent.conversionAmount +
        reference.conversionAmount +
        returningClient.conversionAmount
      const totalLeads =
        direct.totalLeads +
        travelAgent.totalLeads +
        reference.totalLeads +
        returningClient.totalLeads

      if (totalConv > 0 || totalLeads > 0) {
        rows.push({
          row: { name, direct, travelAgent, reference, returningClient },
          totalConv,
          totalAmt,
          totalLeads,
        })
      }
    }

    rows.sort((a, b) => b.totalAmt - a.totalAmt || b.totalConv - a.totalConv || b.totalLeads - a.totalLeads)
    return rows.slice(0, maxRows).map((r) => r.row)
  }

  return {
    general,
    treatment: buildCategoryRows(
      (l) => l.treatment,
      (c) => c.treatment,
      15
    ),
    campaign: buildCategoryRows(
      (l) => l.campaign || 'Organic / Direct (No UTM)',
      (c) => c.campaign || 'Organic / Direct (No UTM)',
      15
    ),
    gender: buildCategoryRows(
      null,
      (c) => c.gender || 'Unspecified',
      6
    ),
    occupancy: buildCategoryRows(
      null,
      (c) => c.occupancy || 'Standard Occupancy',
      8
    ),
    city: buildCategoryRows(
      (l) => l.city || '',
      (c) => c.city || 'Unspecified City',
      15
    ),
    state: buildCategoryRows(
      (l) => l.state || '',
      (c) => c.state || (c.isDomestic ? 'Other India States' : 'International'),
      15
    ),
    country: buildCategoryRows(
      (l) => l.country || 'India',
      (c) => c.country || 'India',
      15
    ),
  }
}

/* ============================================================================
   MAIN UNIFIED SQL COMPUTATION ENGINE
============================================================================ */

function buildCacheKey(f: ResolvedMarketingFilters): string {
  return [
    f.companies.slice().sort().join(','),
    f.preset,
    f.fromDate || 'MIN',
    f.toDate || 'MAX',
    f.search.toLowerCase(),
    f.channels.slice().sort().join(','),
  ].join('|')
}

export async function getMarketingFunnelDashboardData(
  input: MarketingFunnelQueryInput = {}
): Promise<MarketingFunnelDashboardPayload> {
  const entry = await loadCachedDashboardEntry(input)
  return entry.payload
}

export async function getMarketingFunnelStageLeads(
  input: MarketingFunnelQueryInput & {
    stage: FunnelStageKey
    source?: string | null
    page?: number
    limit?: number
  }
) {
  const entry = await loadCachedDashboardEntry(input)
  const stageKey: FunnelStageKey = ['A', 'B', 'C', 'D', 'E', 'F', 'X', 'U', 'P'].includes(input.stage)
    ? input.stage
    : 'A'
  const srcFilter = String(input.source ?? '').trim()
  const filterBySrc = Boolean(srcFilter && srcFilter.toUpperCase() !== 'ALL')
  const page = Math.max(1, Number(input.page) || 1)
  const limit = Math.min(100, Math.max(10, Number(input.limit) || 25))
  const offset = (page - 1) * limit

  const matched = entry.classifiedStageLeads.filter((item) => {
    if (!item.stages[stageKey]) return false
    if (filterBySrc && item.source !== srcFilter) return false
    return true
  })

  const totalCount = matched.length
  const pageIds = matched.slice(offset, offset + limit).map((m) => m.leadId)
  const pool = await getPool()
  const rawResults = pageIds.length > 0 ? await fetchBulkLeadJourneys(pool, pageIds) : []
  const byId = new Map(rawResults.map((r: any) => [r.leadId, r]))
  const orderedResults = pageIds.map((id) => byId.get(id)).filter(Boolean)

  return {
    success: true,
    results: orderedResults,
    totalCount,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(totalCount / limit)),
    stage: stageKey,
    source: filterBySrc ? srcFilter : 'ALL',
  }
}

async function loadCachedDashboardEntry(input: MarketingFunnelQueryInput): Promise<CachedDashboardEntry> {
  const filters = resolveMarketingFilters(input)
  const cacheKey = buildCacheKey(filters)
  if (!global._marketingDashboardCache) {
    global._marketingDashboardCache = new Map()
  }

  const now = Date.now()
  if (!input.force) {
    const hit = global._marketingDashboardCache.get(cacheKey)
    if (hit && hit.expiresAt > now) {
      return hit
    }
  }

  const pool = await getPool()
  const companySet = new Set<CanonicalCompany>(filters.companies)
  const today = getTodayIstYmd()

  // Date SQL bounds for primary window
  const hasDateWindow = Boolean(filters.fromDate && filters.toDate)
  const startDt = hasDateWindow ? `${filters.fromDate} 00:00:00` : null
  const endExclusiveYmd = hasDateWindow ? addDaysYmd(filters.toDate!, 1) : null
  const endExclusiveDt = endExclusiveYmd ? `${endExclusiveYmd} 00:00:00` : null

  // Previous period bounds for KPI MoM comparison
  const prevStartDt = filters.prevFromDate ? `${filters.prevFromDate} 00:00:00` : null
  const prevEndExclusiveYmd = filters.prevToDate ? addDaysYmd(filters.prevToDate, 1) : null
  const prevEndExclusiveDt = prevEndExclusiveYmd ? `${prevEndExclusiveYmd} 00:00:00` : null

  const leadDateWhere = hasDateWindow
    ? `AND ((m.Date_Time >= ? AND m.Date_Time < ?) OR ((m.Date_Time IS NULL OR m.Date_Time < '2000-01-01 00:00:00') AND m.Timestamp >= ? AND m.Timestamp < ?))`
    : ''
  const leadDateParams = hasDateWindow ? [startDt, endExclusiveDt, startDt, endExclusiveDt] : []

  const convDateWhere = hasDateWindow ? `WHERE date_and_time >= ? AND date_and_time < ?` : ''
  const convDateParams = hasDateWindow ? [startDt, endExclusiveDt] : []

  const expDateWhere = hasDateWindow ? `WHERE date >= ? AND date <= ?` : ''
  const expDateParams = hasDateWindow ? [filters.fromDate, filters.toDate] : []

  const trafficDateWhere = hasDateWindow ? `WHERE date >= ? AND date <= ?` : ''
  const trafficDateParams = hasDateWindow ? [filters.fromDate, filters.toDate] : []

  // Run all primary & trend read-only SQL queries in parallel
  const [
    histTrends,
    [leadRowsRaw],
    [convRowsRaw],
    [expRowsRaw],
    [trafficRowsRaw],
    [prevLeadAggRaw],
    [prevConvAggRaw],
    [prevKtahvConvRaw],
    [prevExpAggRaw],
  ]: any = await Promise.all([
    loadHistoricalMonthlyTrends(pool, Boolean(input.force)),

    // 1. Deduplicated leads in active window (matches Leads / Assign & Marketing Daily Report)
    pool.query(
      `SELECT
         lead_id,
         DATE_FORMAT(eff_dt, '%Y-%m-%d') AS d,
         eff_dt,
         company,
         Verified_Source,
         Data_Source,
         Mobile,
         Subjects,
         Assign_To_MR_Main,
         NBD_CRR,
         Intent,
         UTM_Campaign_Name,
         Country,
         Lead_Category,
         Enquiry_Status_Last,
         Converted_Amount,
         Converted_Date
       FROM (
         SELECT
           m.lead_id,
           (${LEAD_EFFECTIVE_DT_SQL}) AS eff_dt,
           (${LEAD_COMPANY_SQL}) AS company,
           m.Verified_Source,
           m.Data_Source,
           m.Mobile,
           LEFT(COALESCE(m.Subjects, ''), 160) AS Subjects,
           m.WebSite_Name,
           s.Assign_To_MR_Main,
           s.NBD_CRR,
           s.Intent,
           s.UTM_Campaign_Name,
           s.Country,
           s.Lead_Category,
           s.Enquiry_Status_Last,
           s.Converted_Amount,
           s.Converted_Date,
           ROW_NUMBER() OVER (PARTITION BY m.lead_id ORDER BY s.Timestamp_2 DESC, s.sl_no DESC, m.sl_no DESC) AS rn
         FROM master_buffer m
         STRAIGHT_JOIN staging_buffer_new s ON s.Lead_id = m.lead_id
         WHERE m.lead_id IS NOT NULL
           AND m.lead_id != ''
           AND m.lead_id != '-'
           AND LOWER(COALESCE(m.WebSite_Name, '')) NOT LIKE '%kserve api outcome%'
           ${leadDateWhere}
       ) ranked
       WHERE rn = 1`,
      leadDateParams
    ),

    // 2. Conversions in active window from conversion_updates_employeewise
    pool.query(
      `SELECT
         DATE_FORMAT(date_and_time, '%Y-%m-%d') AS d,
         company,
         booking_order_id,
         mobile,
         NBD_CRR,
         is_verified,
         conversion_amount,
         amount_after_return,
         verified_source,
         data_source,
         campaign_name,
         booking_status,
         booking_type,
         return_id
       FROM conversion_updates_employeewise
       ${convDateWhere}`,
      convDateParams
    ),

    // 3. Ad Spend in active window from expense_performance
    pool.query(
      `SELECT
         DATE_FORMAT(date, '%Y-%m-%d') AS d,
         company,
         COALESCE(NULLIF(TRIM(source), ''), 'Others') AS source,
         TRIM(COALESCE(campaign_name, '')) AS campaign_name,
         SUM(expense_amount) AS spend
       FROM expense_performance
       ${expDateWhere}
       GROUP BY d, company, source, TRIM(COALESCE(campaign_name, ''))`,
      expDateParams
    ),

    // 4. Website Traffic in active window from total_traffic_table
    pool.query(
      `SELECT
         DATE_FORMAT(date, '%Y-%m-%d') AS d,
         comapany_name AS company,
         COALESCE(NULLIF(TRIM(medium), ''), NULLIF(TRIM(source), ''), 'Others') AS source,
         SUM(total_users_count) AS traffic
       FROM total_traffic_table
       ${trafficDateWhere}
       GROUP BY d, comapany_name, COALESCE(NULLIF(TRIM(medium), ''), NULLIF(TRIM(source), ''), 'Others')`,
      trafficDateParams
    ),

    // 6. Previous window aggregate leads for MoM delta
    prevStartDt && prevEndExclusiveDt
      ? pool.query(
          `SELECT company, COUNT(*) AS cnt FROM (
             SELECT
               (${LEAD_COMPANY_SQL}) AS company,
               ROW_NUMBER() OVER (PARTITION BY m.lead_id ORDER BY s.Timestamp_2 DESC, s.sl_no DESC, m.sl_no DESC) AS rn
             FROM master_buffer m
             STRAIGHT_JOIN staging_buffer_new s ON s.Lead_id = m.lead_id
             WHERE m.lead_id IS NOT NULL AND m.lead_id != '' AND m.lead_id != '-'
               AND LOWER(COALESCE(m.WebSite_Name, '')) NOT LIKE '%kserve api outcome%'
               AND ((m.Date_Time >= ? AND m.Date_Time < ?) OR ((m.Date_Time IS NULL OR m.Date_Time < '2000-01-01 00:00:00') AND m.Timestamp >= ? AND m.Timestamp < ?))
           ) t WHERE rn = 1 GROUP BY company`,
          [prevStartDt, prevEndExclusiveDt, prevStartDt, prevEndExclusiveDt]
        )
      : Promise.resolve([[]]),

    // 7. Previous window aggregate conversions for MoM delta (non-KTAHV in SQL; KTAHV enriched below)
    prevStartDt && prevEndExclusiveDt
      ? pool.query(
          `SELECT
             company,
             SUM(CASE WHEN is_verified = 1 AND ((company = 'KAPPL' AND COALESCE(return_id, '') = '') OR (company <> 'KAPPL' AND LOWER(COALESCE(booking_status, '')) = 'confirmed')) THEN 1 ELSE 0 END) AS verCnt,
             SUM(CASE WHEN is_verified = 1 AND ((company = 'KAPPL' AND COALESCE(return_id, '') = '') OR (company <> 'KAPPL' AND LOWER(COALESCE(booking_status, '')) = 'confirmed'))
               THEN CASE WHEN company = 'KAPPL' THEN COALESCE(NULLIF(amount_after_return, 0), conversion_amount, 0) ELSE COALESCE(conversion_amount, 0) END ELSE 0 END) AS verAmt
           FROM conversion_updates_employeewise
           WHERE date_and_time >= ? AND date_and_time < ?
             AND company <> 'KTAHV'
           GROUP BY company`,
          [prevStartDt, prevEndExclusiveDt]
        )
      : Promise.resolve([[]]),

    // 7b. Previous window KTAHV confirmed conversions (enriched against booking FMS payment verification)
    prevStartDt && prevEndExclusiveDt
      ? pool.query(
          `SELECT booking_order_id, is_verified, conversion_amount, booking_status
           FROM conversion_updates_employeewise
           WHERE date_and_time >= ? AND date_and_time < ?
             AND company = 'KTAHV'
             AND LOWER(COALESCE(booking_status, '')) = 'confirmed'`,
          [prevStartDt, prevEndExclusiveDt]
        )
      : Promise.resolve([[]]),

    // 8. Previous window aggregate spend for MoM delta
    filters.prevFromDate && filters.prevToDate
      ? pool.query(
          `SELECT company, SUM(expense_amount) AS spend
           FROM expense_performance
           WHERE date >= ? AND date <= ?
           GROUP BY company`,
          [filters.prevFromDate, filters.prevToDate]
        )
      : Promise.resolve([[]]),
  ])

  const {
    planRowsRaw,
    monthlyLeadsTrendRaw,
    monthlyConvTrendRaw,
    monthlySpendTrendRaw,
    leadsTrendReady,
  } = histTrends

  const bookingIdsToEnrich = { ktahv: [] as string[], vr: [] as string[], kappl: [] as string[], all: [] as string[] }
  for (const r of convRowsRaw || []) {
    const boid = String(r.booking_order_id ?? '').trim()
    if (!boid) continue
    const co = normalizeCanonicalCompany(r.company) || 'KAPPL'
    bookingIdsToEnrich.all.push(boid)
    if (co === 'KTAHV') bookingIdsToEnrich.ktahv.push(boid)
    else if (co === 'VILLARAAG') bookingIdsToEnrich.vr.push(boid)
    else bookingIdsToEnrich.kappl.push(boid)
  }
  for (const r of prevKtahvConvRaw || []) {
    const boid = String(r.booking_order_id ?? '').trim()
    if (boid) bookingIdsToEnrich.ktahv.push(boid)
  }
  const enrichment = await loadBookingEnrichmentMaps(pool, bookingIdsToEnrich, Boolean(input.force))

  const searchLow = filters.search.toLowerCase()
  const channelFilterSet = new Set(filters.channels.map((c) => c.toLowerCase()))
  const matchesChannelFilter = (sourceLabel: string, channelLabel: string) => {
    if (channelFilterSet.size === 0) return true
    return channelFilterSet.has(sourceLabel.toLowerCase()) || channelFilterSet.has(channelLabel.toLowerCase())
  }

  /* --------------------------------------------------------------------------
     1. Normalize & Filter Active-Window Conversions
  -------------------------------------------------------------------------- */
  const allWindowConvs: RawConversionRecord[] = []
  const verifiedMobileSet = new Set<string>()

  for (const r of convRowsRaw || []) {
    const co = normalizeCanonicalCompany(r.company) || 'KAPPL'
    if (!companySet.has(co)) continue
    const date = String(r.d ?? '').trim()
    if (!date || date.startsWith('0000')) continue

    const vSrcNorm = normalizeVSrc(r.verified_source || r.data_source)
    const chMeta = mapSourceToCanonicalChannel(vSrcNorm.key, vSrcNorm.label)
    if (!matchesChannelFilter(vSrcNorm.label, chMeta.label)) continue

    const status = String(r.booking_status ?? '').trim().toLowerCase()
    const bookingType = String(r.booking_type ?? '').trim().toLowerCase()
    const returnId = String(r.return_id ?? '').trim()
    const isVerFlag = Number(r.is_verified) === 1

    const boid = String(r.booking_order_id ?? '').trim()
    const kb = co === 'KTAHV' && boid ? enrichment.ktahvByResId.get(boid) : undefined
    const vr = co === 'VILLARAAG' && boid ? enrichment.vrByResId.get(boid) : undefined
    const ofms = co === 'KAPPL' && boid ? enrichment.ordersByOrderId.get(boid) : undefined
    const mc = boid ? enrichment.masterConvByOrderId.get(boid) : undefined

    let isVerified = false
    let isUnverified = false
    let isCancelled = false
    let amount = 0

    if (co === 'KAPPL') {
      amount = parseAmount(r.amount_after_return) || parseAmount(r.conversion_amount)
      if (isVerFlag && returnId === '') {
        isVerified = true
      } else if (
        !isVerFlag &&
        returnId === '' &&
        !['voucher', 'complimentary'].includes(status) &&
        bookingType !== 'sample order'
      ) {
        isUnverified = true
      } else if (returnId !== '') {
        isCancelled = true
      }
    } else if (co === 'KTAHV') {
      amount = parseAmount(r.conversion_amount)
      if (isKtahvBookingVerified(isVerFlag, status, kb?.recvAmt || 0, kb?.avStatus)) {
        isVerified = true
      } else if (
        !['booking cancelled', 'cancelled', 'no show', 'voucher', 'complimentary'].includes(status)
      ) {
        isUnverified = true
      } else if (['cancelled', 'booking cancelled', 'no show'].includes(status)) {
        isCancelled = true
      }
    } else {
      amount = parseAmount(r.conversion_amount)
      if (isVerFlag && status === 'confirmed') {
        isVerified = true
      } else if (
        !isVerFlag &&
        !['booking cancelled', 'cancelled', 'no show', 'voucher', 'complimentary'].includes(status)
      ) {
        isUnverified = true
      } else if (['cancelled', 'booking cancelled', 'no show'].includes(status)) {
        isCancelled = true
      }
    }

    const treatment = cleanTreatmentName(
      kb?.pkg || vr?.pkg || '',
      co,
      ofms?.billingType || r.booking_type
    )
    const campaign = String(r.campaign_name || mc?.utmCampaign || '').trim()
    const gender = cleanGenderLabel(kb?.gender || vr?.gender)
    const occupancy = cleanOccupancyLabel({
      company: co,
      roomType: kb?.roomType || vr?.roomCat,
      adults: kb?.adults ?? vr?.adults ?? null,
      orderType: ofms?.orderType || r.booking_type,
    })
    const state = kb?.state || ofms?.state || mc?.state || (co === 'VILLARAAG' ? 'Kerala' : '')
    const city = kb?.city || ofms?.city || mc?.city || ''
    const country = normalizeCountry(kb?.country || vr?.country, state)
    const isDomestic = country === 'India'
    const isOnline = isOnlineSource(vSrcNorm.key, ofms?.orderType || vr?.sourceType || r.booking_type)
    const bucket = classifyAcquisitionBucket({
      sourceKey: vSrcNorm.key,
      nbdCrr: r.NBD_CRR,
      repeatClient: kb?.repeatClient,
    })
    const mob10 = normalizeMobile10(r.mobile)

    if (searchLow) {
      const hay = `${vSrcNorm.label} ${chMeta.label} ${campaign} ${treatment} ${city} ${state} ${country} ${boid}`.toLowerCase()
      if (!hay.includes(searchLow)) continue
    }

    if (isVerified && mob10) {
      verifiedMobileSet.add(mob10)
    }

    allWindowConvs.push({
      date,
      company: co,
      bookingOrderId: boid,
      sourceKey: vSrcNorm.key,
      sourceLabel: vSrcNorm.label,
      nbdCrr: String(r.NBD_CRR ?? '').trim().toUpperCase(),
      isVerified,
      isUnverified,
      isCancelled,
      amount,
      treatment,
      campaign,
      gender,
      occupancy,
      city,
      state,
      country,
      isOnline,
      isDomestic,
      bucket,
      mobile10: mob10,
    })
  }

  /* --------------------------------------------------------------------------
     2. Normalize & Filter Active-Window Leads
  -------------------------------------------------------------------------- */
  const allWindowLeads: RawLeadRecord[] = []

  for (const r of leadRowsRaw || []) {
    const co = (normalizeCanonicalCompany(r.company) || 'KAPPL') as CanonicalCompany
    if (!companySet.has(co)) continue
    const date = String(r.d ?? '').trim()
    if (!date || date.startsWith('0000') || date.startsWith('1969') || date.startsWith('1970')) continue

    const vSrcNorm = normalizeVSrc(r.Verified_Source || r.Data_Source)
    const chMeta = mapSourceToCanonicalChannel(vSrcNorm.key, vSrcNorm.label)
    if (!matchesChannelFilter(vSrcNorm.label, chMeta.label)) continue

    const rawIntent = String(r.Intent ?? '').trim().toLowerCase()
    const intent: RawLeadRecord['intent'] =
      rawIntent === 'high'
        ? 'high'
        : rawIntent === 'medium'
          ? 'medium'
          : rawIntent === 'low'
            ? 'low'
            : 'unclassified'

    const nbdCrr: 'NBD' | 'CRR' =
      String(r.NBD_CRR ?? '').trim().toUpperCase() === 'CRR' ? 'CRR' : 'NBD'

    const campaign = String(r.UTM_Campaign_Name ?? '').trim()
    const subj = String(r.Subjects ?? '').trim()
    const cat = String(r.Lead_Category ?? '').trim()
    const state = inferStateFromPinOrText('', subj)
    let city = ''
    for (const c of KNOWN_CITIES) {
      if (c.pattern.test(subj)) {
        city = c.canonical
        break
      }
    }
    const country = normalizeCountry(r.Country, state)
    const isDomestic = country === 'India'
    const isOnline = isOnlineSource(vSrcNorm.key, '')
    const treatment = cleanTreatmentName(
      co === 'KAPPL' ? '' : cat && !/^(b2c|b2b|fit|ktahv|na|general|m|k|w|b|a)$/i.test(cat) ? cat : '',
      co,
      cat
    )
    const bucket = classifyAcquisitionBucket({
      sourceKey: vSrcNorm.key,
      nbdCrr,
    })

    if (searchLow) {
      const hay = `${vSrcNorm.label} ${chMeta.label} ${campaign} ${treatment} ${cat} ${subj} ${city} ${state} ${country} ${r.lead_id}`.toLowerCase()
      if (!hay.includes(searchLow)) continue
    }

    const sbnStatus = String(r.Enquiry_Status_Last ?? '').trim()
    const sbnLow = sbnStatus.toLowerCase()
    const convAmt = parseAmount(r.Converted_Amount)
    const convDt = String(r.Converted_Date ?? '').trim()

    allWindowLeads.push({
      leadId: String(r.lead_id).trim(),
      date,
      company: co,
      sourceKey: vSrcNorm.key,
      sourceLabel: vSrcNorm.label,
      nbdCrr,
      intent,
      treatment,
      campaign,
      country,
      state,
      city,
      isOnline,
      isDomestic,
      bucket,
      assignedTo: String(r.Assign_To_MR_Main ?? '').trim(),
      sbnStatus,
      hasSbnIntent: /first\s*contact|sales\s*pitch|call\s*back|callback/.test(sbnLow),
      hasSbnEval: /meeting|followup|follow-up|negoti|doctor\s*consult/.test(sbnLow),
      isSbnConv:
        convAmt > 0 ||
        Boolean(convDt && !convDt.startsWith('0000')) ||
        /convert|order|book|won|paid|enrolled|admission/.test(sbnLow),
      mobile10: normalizeMobile10(r.Mobile),
      sortDt: r.eff_dt ? new Date(r.eff_dt).getTime() || 0 : 0,
    })
  }

  /* --------------------------------------------------------------------------
     3. Enrich Stage-Wise 3D Funnel (Awareness A -> Purchase F + X / U / P)
  -------------------------------------------------------------------------- */
  const leadIds = allWindowLeads.map((l) => l.leadId)
  const leadIdSet = new Set(leadIds)
  const kserveLeadIds = allWindowLeads
    .filter((l) => l.assignedTo.toLowerCase() === 'kserve')
    .map((l) => l.leadId)

  const fmsIntentSet = new Set<string>()
  const fmsEvalSet = new Set<string>()
  const fmsConvSet = new Set<string>()
  const fmsLatestDispMap = new Map<string, { disp: string; slNo: number }>()
  const faIntentSet = new Set<string>()
  const faEvalSet = new Set<string>()
  const faLatestDispMap = new Map<string, { disp: string; slNo: number }>()
  const kserveQualMap = new Map<string, string>()

  // Enrich dispositions from lead_fms, followup_activity, and ai_voice_leads_received
  // Chunked cleanly so even large windows stay fast and collation-safe.
  if (leadIds.length > 0 && leadIds.length <= 40_000) {
    const chunks: string[][] = []
    for (let i = 0; i < leadIds.length; i += 2000) {
      chunks.push(leadIds.slice(i, i + 2000))
    }
    const kChunks: string[][] = []
    for (let i = 0; i < kserveLeadIds.length; i += 2000) {
      kChunks.push(kserveLeadIds.slice(i, i + 2000))
    }

    const stripSuffix = (id: string) =>
      String(id || '')
        .trim()
        .replace(/-T[0-9a-f]{20,}$/i, '')
        .replace(/@\d+$/i, '')
        .replace(/\/\d+$/i, '')
        .replace(/-DC-[\w-]+$/i, '')

    const [fmsResList, faResList, kResList] = await Promise.all([
      Promise.all(
        chunks.map((chunk) =>
          pool
            .query(
              `SELECT sl_no, lead_id, Full_Disposition, Conversion_Amount, Lead_Conversion, Order_Sales_Saved_Staus
               FROM lead_fms WHERE lead_id IN (?) ORDER BY sl_no DESC`,
              [chunk]
            )
            .catch(() => [[]])
        )
      ),
      Promise.all(
        chunks.map((chunk) =>
          pool
            .query(
              `SELECT sl_no, lead_id, Full_Disposition
               FROM followup_activity WHERE lead_id IN (?) ORDER BY sl_no DESC`,
              [chunk]
            )
            .catch(() => [[]])
        )
      ),
      Promise.all(
        kChunks.map((chunk) =>
          pool
            .query(
              `SELECT id, lead_id, initial_id, calculated_qualification_status
               FROM ai_voice_leads_received
               WHERE initial_id IN (?) OR lead_id IN (?)
               ORDER BY id DESC`,
              [chunk, chunk]
            )
            .catch(() => [[]])
        )
      ),
    ])

    for (const res of fmsResList) {
      for (const r of (res as any)[0] || []) {
        const baseId = stripSuffix(String(r.lead_id ?? '').trim())
        if (!baseId || !leadIdSet.has(baseId)) continue
        const slNo = Number(r.sl_no || 0)
        const rawDisp = String(r.Full_Disposition ?? '').trim()
        const disp = rawDisp.toLowerCase()
        const lc = String(r.Lead_Conversion ?? '').toLowerCase()
        const oss = String(r.Order_Sales_Saved_Staus ?? '').toLowerCase()

        if (/first\s*contact|sales\s*pitch|call\s*back|callback/.test(disp)) fmsIntentSet.add(baseId)
        if (/meeting|followup|follow-up|negoti|doctor\s*consult/.test(disp)) fmsEvalSet.add(baseId)
        if (
          parseAmount(r.Conversion_Amount) > 0 ||
          /convert|order|book|won|paid/.test(disp) ||
          /convert|yes|won|order/.test(lc) ||
          /convert|order|saved|won/.test(oss)
        ) {
          fmsConvSet.add(baseId)
        }
        const prev = fmsLatestDispMap.get(baseId)
        if (!prev || (slNo > prev.slNo && rawDisp) || (!prev.disp && rawDisp)) {
          fmsLatestDispMap.set(baseId, { disp: rawDisp, slNo })
        }
      }
    }

    for (const res of faResList) {
      for (const r of (res as any)[0] || []) {
        const baseId = stripSuffix(String(r.lead_id ?? '').trim())
        if (!baseId || !leadIdSet.has(baseId)) continue
        const slNo = Number(r.sl_no || 0)
        const rawDisp = String(r.Full_Disposition ?? '').trim()
        const disp = rawDisp.toLowerCase()
        if (/first\s*contact|sales\s*pitch|call\s*back|callback/.test(disp)) faIntentSet.add(baseId)
        if (/meeting|followup|follow-up|negoti|doctor\s*consult/.test(disp)) faEvalSet.add(baseId)
        const prev = faLatestDispMap.get(baseId)
        if (!prev || (slNo > prev.slNo && rawDisp) || (!prev.disp && rawDisp)) {
          faLatestDispMap.set(baseId, { disp: rawDisp, slNo })
        }
      }
    }

    for (const res of kResList) {
      for (const r of (res as any)[0] || []) {
        const initId = String(r.initial_id ?? '').trim()
        const lid = String(r.lead_id ?? '').trim()
        const key = leadIdSet.has(initId) ? initId : lid
        if (!key || !leadIdSet.has(key) || kserveQualMap.has(key)) continue
        kserveQualMap.set(key, String(r.calculated_qualification_status ?? '').trim().toLowerCase())
      }
    }
  }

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
  const funnelSourceTotals = new Map<string, number>()
  const classifiedStageLeads: CachedDashboardEntry['classifiedStageLeads'] = []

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

  for (const l of allWindowLeads) {
    const hasAssign = Boolean(l.assignedTo)
    const isDeleted = hasAssign && /data\s*backup.*delete|deleted/i.test(l.assignedTo)
    const isKserveOnly = hasAssign && l.assignedTo.toLowerCase() === 'kserve'
    const kQual = kserveQualMap.get(l.leadId) || ''
    const isKserveNq =
      isKserveOnly && /\b(non|not)\s*-?\s*qualified\b|disqualif|rejected|junk|invalid|spam|cold/.test(kQual)

    const fmsLatest = fmsLatestDispMap.get(l.leadId)
    const faLatest = faLatestDispMap.get(l.leadId)
    const hasHumanFollowup = Boolean(fmsLatest || faLatest || l.sbnStatus)
    const kserveCompleted = isKserveOnly && Boolean(kQual && kQual !== 'pending')
    const latestDisp = (fmsLatest?.disp || faLatest?.disp || l.sbnStatus || '').toLowerCase()

    const hasIntent = l.hasSbnIntent || fmsIntentSet.has(l.leadId) || faIntentSet.has(l.leadId)
    const hasEval = l.hasSbnEval || fmsEvalSet.has(l.leadId) || faEvalSet.has(l.leadId)
    const isConv =
      l.isSbnConv ||
      fmsConvSet.has(l.leadId) ||
      (Boolean(l.mobile10) && verifiedMobileSet.has(l.mobile10)) ||
      /convert|order|book|paid|won|enrolled|admission/.test(latestDisp)

    const inF = isConv
    const isDispColdDead =
      /not interested|cold|lost|invalid|junk|wrong|spam|dnd|duplicate|cancel|disqualif|non-?qualified|not qualified|did not enquire|irrelevant|\bdead\b(?!\s*call\s*max)|closed lost|fake/.test(
        latestDisp
      )
    const isDeletedDead = !inF && isDeleted
    const isActiveCold =
      hasAssign && !isDeleted && !inF && (hasHumanFollowup || kserveCompleted) && (isDispColdDead || isKserveNq)
    const inX = isDeletedDead || isActiveCold
    const isKserveOnlyNq = isActiveCold && isKserveNq && !hasHumanFollowup
    const isSalesCold = isActiveCold && !isKserveOnlyNq

    const inE = !inF && !inX && !isDeleted && hasAssign && hasHumanFollowup && hasEval
    const inD = !inF && !inX && !inE && !isDeleted && hasAssign && hasHumanFollowup
    const inC = inD || inE || inF || isSalesCold
    const inB = inC || (!isDeleted && !isKserveNq && hasAssign)
    const inA = true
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

    classifiedStageLeads.push({
      leadId: l.leadId,
      company: l.company,
      source: l.sourceLabel,
      sortDt: l.sortDt,
      stages: flags,
    })
    funnelSourceTotals.set(l.sourceLabel, (funnelSourceTotals.get(l.sourceLabel) || 0) + 1)

    for (const k of ['A', 'B', 'C', 'D', 'E', 'F', 'X', 'U', 'P'] as FunnelStageKey[]) {
      if (flags[k]) {
        stageCounts[k] += 1
        const sm = stageSourceCounts[k]
        sm.set(l.sourceLabel, (sm.get(l.sourceLabel) || 0) + 1)
      }
    }
  }

  classifiedStageLeads.sort((a, b) => b.sortDt - a.sortDt)

  const STAGE_META_LIST: Array<{ key: FunnelStageKey; title: string; crmSubtitle: string; description: string }> = [
    { key: 'A', title: 'Awareness', crmSubtitle: 'Total Leads Arrived', description: 'All incoming enquiries captured in Master Buffer for the selected filter' },
    { key: 'B', title: 'Interest', crmSubtitle: 'Valid & Routed', description: 'Actionable enquiries passing buffer & AI voice qualification' },
    { key: 'C', title: 'Consideration', crmSubtitle: 'Sales Contacted (100% Split)', description: 'Sales-contacted leads (= Intent + Evaluation + Purchase + Sales Cold)' },
    { key: 'D', title: 'Intent', crmSubtitle: 'First Contact - Sales Pitch', description: 'Active sales-contacted leads in First Contact / Sales Pitch stage' },
    { key: 'E', title: 'Evaluation', crmSubtitle: 'Meeting - Followup - Negotiation', description: 'Active leads in Meeting - Followup - Negotiation / Doctor Consultation' },
    { key: 'F', title: 'Purchase', crmSubtitle: 'Converted / Won', description: 'Closed-won leads from this cohort with confirmed conversion, booking, or order' },
    { key: 'X', title: 'Cold / Dead', crmSubtitle: 'Deleted · KServe NQ · Sales Cold', description: 'All dropped leads: Buffer Deleted, KServe Non-Qualified, and Sales Cold / Dead' },
    { key: 'U', title: '1st Unassigned', crmSubtitle: 'Awaiting 1st Assignment', description: 'Leads arrived in Master Buffer not yet assigned to KServe or Sales' },
    { key: 'P', title: 'Pending Sales Call', crmSubtitle: 'Assigned · Awaiting Sales Contact', description: 'Valid assigned leads in Interest (B) awaiting 1st human Sales follow-up' },
  ]

  const totalLeadsCount = stageCounts.A
  const pct1 = (n: number, d: number) => (!d || n <= 0 ? 0 : n / d * 100 < 0.1 ? 0.1 : round1((n / d) * 100))
  const pct2 = (n: number, d: number) => (!d || n <= 0 ? 0 : n / d * 100 < 0.01 ? 0.01 : round2((n / d) * 100))

  const stageSummaries: FunnelStageSummary[] = STAGE_META_LIST.map((meta, idx) => {
    const count = stageCounts[meta.key]
    const prevKey =
      meta.key === 'X' || meta.key === 'U'
        ? 'A'
        : meta.key === 'P'
          ? 'B'
          : idx > 0
            ? STAGE_META_LIST[idx - 1].key
            : meta.key
    const prevCount =
      meta.key === 'X' || meta.key === 'U'
        ? totalLeadsCount
        : meta.key === 'P'
          ? stageCounts.B
          : idx > 0
            ? stageCounts[prevKey]
            : totalLeadsCount
    const sm = stageSourceCounts[meta.key]
    const sources: FunnelSourceItem[] = Array.from(sm.entries())
      .map(([source, sCount]) => {
        const srcTotal = funnelSourceTotals.get(source) || sCount
        return {
          source,
          count: sCount,
          pctOfStage: pct1(sCount, count),
          pctOfSourceTotal: pct1(sCount, srcTotal),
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
      pctOfTotal: meta.key === 'A' ? (totalLeadsCount > 0 ? 100 : 0) : pct2(count, totalLeadsCount),
      pctOfPrev: idx === 0 ? (totalLeadsCount > 0 ? 100 : 0) : pct1(count, prevCount),
      sources,
    }
  })

  const stageFunnel: LeadFunnelSummary = {
    totalLeads: totalLeadsCount,
    conversionRatePct: pct2(stageCounts.F, totalLeadsCount),
    coldRatePct: pct2(stageCounts.X, totalLeadsCount),
    coldBreakdown: {
      bufferDeleted: bufferDeletedCount,
      bufferDeletedPct: pct2(bufferDeletedCount, totalLeadsCount),
      kserveNotQualified: kserveNotQualifiedCount,
      kserveNotQualifiedPct: pct2(kserveNotQualifiedCount, totalLeadsCount),
      salesColdDead: salesColdDeadCount,
      salesColdDeadPct: pct2(salesColdDeadCount, totalLeadsCount),
      stageExits: {
        fromA: exitFromA,
        fromAPct: pct2(exitFromA, totalLeadsCount),
        fromB: exitFromB,
        fromBPct: pct2(exitFromB, totalLeadsCount),
        fromC: exitFromC,
        fromCPct: pct2(exitFromC, totalLeadsCount),
        fromD: exitFromD,
        fromDPct: pct2(exitFromD, totalLeadsCount),
        fromE: exitFromE,
        fromEPct: pct2(exitFromE, totalLeadsCount),
      },
    },
    pendingBreakdown: {
      unassigned1st: stageCounts.U,
      unassigned1stPct: pct2(stageCounts.U, totalLeadsCount),
      pendingSalesCall: stageCounts.P,
      pendingSalesCallPct: pct2(stageCounts.P, totalLeadsCount),
      pendingKserveSide: pendingKserveSideCount,
      pendingSalesUntouched: pendingSalesUntouchedCount,
    },
    considerationBreakdown: {
      total: stageCounts.C,
      intentCount: stageCounts.D,
      intentSharePct: pct2(stageCounts.D, stageCounts.C),
      evalCount: stageCounts.E,
      evalSharePct: pct2(stageCounts.E, stageCounts.C),
      purchaseCount: stageCounts.F,
      purchaseSharePct: pct2(stageCounts.F, stageCounts.C),
      salesColdCount: salesColdDeadCount,
      salesColdSharePct: pct2(salesColdDeadCount, stageCounts.C),
    },
    stages: stageSummaries,
  }

  /* --------------------------------------------------------------------------
     4. Normalize Active-Window Spend & Traffic
  -------------------------------------------------------------------------- */
  interface SpendEntry {
    date: string
    company: CanonicalCompany
    sourceKey: string
    sourceLabel: string
    spend: number
  }
  const allWindowSpend: SpendEntry[] = []
  for (const r of expRowsRaw || []) {
    const co = normalizeCanonicalCompany(r.company)
    if (!co || !companySet.has(co)) continue
    const date = String(r.d ?? '').trim()
    if (!date) continue
    const vSrcNorm = normalizeVSrc(r.source)
    const chMeta = mapSourceToCanonicalChannel(vSrcNorm.key, vSrcNorm.label)
    if (!matchesChannelFilter(vSrcNorm.label, chMeta.label)) continue
    if (searchLow) {
      const camp = String(r.campaign_name ?? '')
      const hay = `${vSrcNorm.label} ${chMeta.label} ${camp}`.toLowerCase()
      if (!hay.includes(searchLow)) continue
    }
    const spend = parseAmount(r.spend)
    if (spend === 0) continue
    allWindowSpend.push({
      date,
      company: co,
      sourceKey: vSrcNorm.key,
      sourceLabel: vSrcNorm.label,
      spend,
    })
  }

  const trafficByDateCoSrc = new Map<string, number>()
  let totalTrafficUsers = 0
  for (const r of trafficRowsRaw || []) {
    const co = normalizeCanonicalCompany(r.company)
    if (!co || !companySet.has(co)) continue
    const date = String(r.d ?? '').trim()
    if (!date) continue
    const vSrcNorm = normalizeVSrc(r.source)
    const chMeta = mapSourceToCanonicalChannel(vSrcNorm.key, vSrcNorm.label)
    if (!matchesChannelFilter(vSrcNorm.label, chMeta.label)) continue
    if (searchLow && !`${vSrcNorm.label} ${chMeta.label}`.toLowerCase().includes(searchLow)) continue
    const t = Math.max(0, Number(r.traffic) || 0)
    totalTrafficUsers += t
    const key = `${date}|${co}|${vSrcNorm.key}`
    trafficByDateCoSrc.set(key, (trafficByDateCoSrc.get(key) || 0) + t)
  }

  /* --------------------------------------------------------------------------
     5. Build Daily + Source Unified Cell Matrix (LeadQualitySection & TrafficSourcePerformance)
  -------------------------------------------------------------------------- */
  interface DailyCoSourceCell {
    date: string
    company: CanonicalCompany
    sourceKey: string
    sourceLabel: string
    leads: number
    high: number
    medium: number
    low: number
    unclassified: number
    verConv: number
    unverConv: number
    verSale: number
    unverSale: number
    spend: number
    traffic: number
  }

  const cellMap = new Map<string, DailyCoSourceCell>()
  const getCell = (date: string, company: CanonicalCompany, sourceKey: string, sourceLabel: string) => {
    const key = `${date}|${company}|${sourceKey}`
    let cell = cellMap.get(key)
    if (!cell) {
      cell = {
        date,
        company,
        sourceKey,
        sourceLabel,
        leads: 0,
        high: 0,
        medium: 0,
        low: 0,
        unclassified: 0,
        verConv: 0,
        unverConv: 0,
        verSale: 0,
        unverSale: 0,
        spend: 0,
        traffic: trafficByDateCoSrc.get(key) || 0,
      }
      cellMap.set(key, cell)
    }
    return cell
  }

  for (const l of allWindowLeads) {
    const c = getCell(l.date, l.company, l.sourceKey, l.sourceLabel)
    c.leads += 1
    if (l.intent === 'high') c.high += 1
    else if (l.intent === 'medium') c.medium += 1
    else if (l.intent === 'low') c.low += 1
    else c.unclassified += 1
  }

  for (const cv of allWindowConvs) {
    if (!cv.isVerified && !cv.isUnverified) continue
    const c = getCell(cv.date, cv.company, cv.sourceKey, cv.sourceLabel)
    if (cv.isVerified) {
      c.verConv += 1
      c.verSale += cv.amount
    } else if (cv.isUnverified) {
      c.unverConv += 1
      c.unverSale += cv.amount
    }
  }

  for (const sp of allWindowSpend) {
    const c = getCell(sp.date, sp.company, sp.sourceKey, sp.sourceLabel)
    c.spend += sp.spend
  }

  // Build LeadQualityRow[] aggregated by (date, sourceKey) across selected companies, sorted newest date first
  const lqGroupMap = new Map<string, LeadQualityRow>()
  for (const cell of cellMap.values()) {
    const gKey = `${cell.date}|${cell.sourceKey}`
    let row = lqGroupMap.get(gKey)
    if (!row) {
      row = {
        date: cell.date,
        company: cell.company,
        source: cell.sourceLabel,
        totalTraffic: 0,
        totalLead: 0,
        conversionCountActual: 0,
        unverifiedConversionCount: 0,
        convertPercent: 0,
        conversionAmount: 0,
        unverifiedConversionAmount: 0,
        highQuality: 0,
        highQualityPercent: 0,
        mediumQuality: 0,
        mediumQualityPercent: 0,
        lowQuality: 0,
        lowQualityPercent: 0,
        unclassifiedQuality: 0,
        unclassifiedQualityPercent: 0,
        spend: 0,
        cac: 0,
      }
      lqGroupMap.set(gKey, row)
    }
    row.totalTraffic += cell.traffic
    row.totalLead += cell.leads
    row.conversionCountActual += cell.verConv
    row.unverifiedConversionCount += cell.unverConv
    row.conversionAmount += cell.verSale
    row.unverifiedConversionAmount += cell.unverSale
    row.highQuality += cell.high
    row.mediumQuality += cell.medium
    row.lowQuality += cell.low
    row.unclassifiedQuality += cell.unclassified
    row.spend += cell.spend
  }

  const leadQuality: LeadQualityRow[] = Array.from(lqGroupMap.values())
    .map((row) => {
      const n = row.totalLead
      return {
        ...row,
        conversionAmount: Math.round(row.conversionAmount),
        unverifiedConversionAmount: Math.round(row.unverifiedConversionAmount),
        spend: Math.round(row.spend),
        convertPercent: n > 0 ? round1((row.conversionCountActual / n) * 100) : 0,
        highQualityPercent: n > 0 ? round1((row.highQuality / n) * 100) : 0,
        mediumQualityPercent: n > 0 ? round1((row.mediumQuality / n) * 100) : 0,
        lowQualityPercent: n > 0 ? round1((row.lowQuality / n) * 100) : 0,
        unclassifiedQualityPercent: n > 0 ? round1((row.unclassifiedQuality / n) * 100) : 0,
        cac: n > 0 ? round2(row.spend / n) : 0,
      }
    })
    .sort((a, b) => b.date.localeCompare(a.date) || b.totalLead - a.totalLead || b.spend - a.spend)

  // Build TrafficSourceDateGroup[] sorted newest date first
  const dateTotalSpendMap = new Map<string, number>()
  const dateTotalSaleMap = new Map<string, number>()
  for (const cell of cellMap.values()) {
    dateTotalSpendMap.set(cell.date, (dateTotalSpendMap.get(cell.date) || 0) + cell.spend)
    dateTotalSaleMap.set(cell.date, (dateTotalSaleMap.get(cell.date) || 0) + cell.verSale)
  }

  const tsByDate = new Map<string, Map<string, {
    name: string
    properties: Set<string>
    spent: number
    verConv: number
    unverConv: number
    leads: number
    verSale: number
    unverSale: number
  }>>()

  for (const cell of cellMap.values()) {
    let bySrc = tsByDate.get(cell.date)
    if (!bySrc) {
      bySrc = new Map()
      tsByDate.set(cell.date, bySrc)
    }
    let item = bySrc.get(cell.sourceKey)
    if (!item) {
      item = {
        name: cell.sourceLabel,
        properties: new Set(),
        spent: 0,
        verConv: 0,
        unverConv: 0,
        leads: 0,
        verSale: 0,
        unverSale: 0,
      }
      bySrc.set(cell.sourceKey, item)
    }
    item.properties.add(cell.company === 'VILLARAAG' ? 'VILLA RAAG' : cell.company)
    item.spent += cell.spend
    item.verConv += cell.verConv
    item.unverConv += cell.unverConv
    item.leads += cell.leads
    item.verSale += cell.verSale
    item.unverSale += cell.unverSale
  }

  const trafficSources: TrafficSourceDateGroup[] = Array.from(tsByDate.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([date, srcMap]) => {
      const daySpend = Math.round(dateTotalSpendMap.get(date) || 0)
      const daySale = Math.round(dateTotalSaleMap.get(date) || 0)
      const dayRoas = daySpend > 0 ? round2(daySale / daySpend) : 0

      const sources: TrafficSourceItem[] = Array.from(srcMap.values())
        .sort((a, b) => b.leads - a.leads || b.verSale - a.verSale || b.spent - a.spent)
        .map((s) => {
          const spent = Math.round(s.spent)
          const sale = Math.round(s.verSale)
          const unverSale = Math.round(s.unverSale)
          const provLabel =
            s.unverConv > 0 || unverSale > 0
              ? `${s.unverConv} (₹${unverSale.toLocaleString('en-IN')})`
              : 'N/A'
          return {
            name: s.name,
            property: Array.from(s.properties).join(', '),
            spent,
            conversions: s.verConv + s.unverConv,
            conversionsActual: s.verConv,
            unverifiedConversions: s.unverConv,
            leadsReceived: s.leads,
            sale,
            unverifiedSale: unverSale,
            roasPerChannel: spent > 0 ? round2(sale / spent) : 0,
            totalAdsSpent: daySpend,
            totalRoas: dayRoas,
            provisionalSales: provLabel,
          }
        })

      return { date, sources }
    })

  /* --------------------------------------------------------------------------
     6. Planned Targets Lookup & Daily Lead Target vs Actual Report
  -------------------------------------------------------------------------- */
  // Index monthly plans from marketing_campaign_expense: key = `${company}|${YYYY-MM}`
  const monthlyPlanByCoYm = new Map<
    string,
    { leads: number; conv: number; amt: number; spend: number }
  >()
  const monthlyPlanByCoYmChannel = new Map<
    string,
    { leads: number; conv: number; amt: number; spend: number }
  >()

  for (const r of planRowsRaw || []) {
    const co = normalizeCanonicalCompany(r.company)
    if (!co) continue
    const yr = Number(r.year)
    const mIdx = MONTH_NAME_TO_INDEX[String(r.month ?? '').trim().toUpperCase()]
    if (!yr || !mIdx) continue
    const ym = `${yr}-${pad2(mIdx)}`
    const pLeads = parseAmount(r.planLeads)
    const pConv = parseAmount(r.planConv)
    const pAmt = parseAmount(r.planAmt)
    const pSpend = parseAmount(r.planSpend)

    const key = `${co}|${ym}`
    const cur = monthlyPlanByCoYm.get(key) || { leads: 0, conv: 0, amt: 0, spend: 0 }
    cur.leads += pLeads
    cur.conv += pConv
    cur.amt += pAmt
    cur.spend += pSpend
    monthlyPlanByCoYm.set(key, cur)

    const medNorm = normalizeVSrc(r.medium)
    const ch = mapSourceToCanonicalChannel(medNorm.key, medNorm.label)
    const chKey = `${co}|${ym}|${ch.id}`
    const curCh = monthlyPlanByCoYmChannel.get(chKey) || { leads: 0, conv: 0, amt: 0, spend: 0 }
    curCh.leads += pLeads
    curCh.conv += pConv
    curCh.amt += pAmt
    curCh.spend += pSpend
    monthlyPlanByCoYmChannel.set(chKey, curCh)
  }

  const getDailyTargetForCompanyDate = (co: CanonicalCompany, ymd: string): number => {
    const ym = ymd.slice(0, 7)
    const [yr, mo] = ym.split('-').map(Number)
    const dim = daysInMonth(yr, mo || 1)
    const plan = monthlyPlanByCoYm.get(`${co}|${ym}`)
    // Use standard company daily lead benchmark (KTAHV=100, KAPPL=350, VILLARAAG=25),
    // or the prorated monthly campaign target when explicitly higher for VILLARAAG.
    if (co === 'VILLARAAG' && plan && plan.leads > 0) {
      return Math.max(DEFAULT_DAILY_LEAD_TARGETS.VILLARAAG, Math.round(plan.leads / dim))
    }
    return DEFAULT_DAILY_LEAD_TARGETS[co]
  }

  // Group leads by company + date for LeadTargetReport
  const leadsByCoDate = new Map<string, { fresh: number; crr: number }>()
  const activeDatesSet = new Set<string>()
  for (const l of allWindowLeads) {
    activeDatesSet.add(l.date)
    const k = `${l.company}|${l.date}`
    const cur = leadsByCoDate.get(k) || { fresh: 0, crr: 0 }
    if (l.nbdCrr === 'CRR') cur.crr += 1
    else cur.fresh += 1
    leadsByCoDate.set(k, cur)
  }

  // When a bounded date range (<= 370 days) is active and no search filter restricts rows,
  // include every calendar day in [fromDate, toDate]; otherwise use all dates with activity.
  const targetDates: string[] = []
  if (filters.fromDate && filters.toDate && filters.dayCount <= 370 && !searchLow) {
    let cursor = filters.fromDate
    while (cursor <= filters.toDate) {
      targetDates.push(cursor)
      cursor = addDaysYmd(cursor, 1)
    }
  } else {
    targetDates.push(...Array.from(activeDatesSet).sort())
  }

  const byCompanyTarget: LeadTargetPayload['byCompany'] = {
    KTAHV: { dailyReport: [], totals: { target: 0, fresh: 0, crr: 0, actual: 0, achievementPercent: 0 } },
    KAPPL: { dailyReport: [], totals: { target: 0, fresh: 0, crr: 0, actual: 0, achievementPercent: 0 } },
    VILLARAAG: { dailyReport: [], totals: { target: 0, fresh: 0, crr: 0, actual: 0, achievementPercent: 0 } },
  }

  for (const co of ALL_COMPANIES) {
    const rows: DailyLeadTargetRow[] = []
    let tSum = 0
    let fSum = 0
    let cSum = 0
    let aSum = 0

    for (const d of targetDates) {
      const counts = leadsByCoDate.get(`${co}|${d}`) || { fresh: 0, crr: 0 }
      const targetLead = getDailyTargetForCompanyDate(co, d)
      const freshLead = counts.fresh
      const crrLead = counts.crr
      const actualLead = freshLead + crrLead
      const targetNotAchieved = targetLead > 0 ? round2(((actualLead - targetLead) / targetLead) * 100) : 0

      rows.push({
        date: d,
        targetLead,
        freshLead,
        crrLead,
        actualLead,
        targetNotAchieved,
      })
      tSum += targetLead
      fSum += freshLead
      cSum += crrLead
      aSum += actualLead
    }

    rows.sort((a, b) => b.date.localeCompare(a.date))
    byCompanyTarget[co] = {
      dailyReport: rows,
      totals: {
        target: tSum,
        fresh: fSum,
        crr: cSum,
        actual: aSum,
        achievementPercent: tSum > 0 ? round1(((aSum - tSum) / tSum) * 100) : 0,
      },
    }
  }

  const combinedDailyTargetMap = new Map<string, DailyLeadTargetRow>()
  for (const co of filters.companies) {
    for (const row of byCompanyTarget[co].dailyReport) {
      const ex = combinedDailyTargetMap.get(row.date)
      if (ex) {
        ex.targetLead += row.targetLead
        ex.freshLead += row.freshLead
        ex.crrLead += row.crrLead
        ex.actualLead += row.actualLead
        ex.targetNotAchieved = ex.targetLead > 0 ? round2(((ex.actualLead - ex.targetLead) / ex.targetLead) * 100) : 0
      } else {
        combinedDailyTargetMap.set(row.date, { ...row })
      }
    }
  }

  const combinedDailyReport = Array.from(combinedDailyTargetMap.values()).sort((a, b) =>
    b.date.localeCompare(a.date)
  )
  const combinedTargetTotals = combinedDailyReport.reduce(
    (acc, r) => {
      acc.target += r.targetLead
      acc.fresh += r.freshLead
      acc.crr += r.crrLead
      acc.actual += r.actualLead
      return acc
    },
    { target: 0, fresh: 0, crr: 0, actual: 0, achievementPercent: 0 }
  )
  combinedTargetTotals.achievementPercent =
    combinedTargetTotals.target > 0
      ? round1(((combinedTargetTotals.actual - combinedTargetTotals.target) / combinedTargetTotals.target) * 100)
      : 0

  const leadTarget: LeadTargetPayload = {
    dailyReport: combinedDailyReport,
    byCompany: byCompanyTarget,
    totals: combinedTargetTotals,
  }

  /* --------------------------------------------------------------------------
     7. KPI Summary Cards (Real Totals, Plan vs Actual, MoM & Real Sparklines)
  -------------------------------------------------------------------------- */
  const verifiedWindowConvs = allWindowConvs.filter((c) => c.isVerified)
  const unverifiedWindowConvs = allWindowConvs.filter((c) => c.isUnverified)

  const actualTotalLeads = allWindowLeads.length
  const actualConvertedLeads = verifiedWindowConvs.length
  const actualUnverifiedConversions = unverifiedWindowConvs.length
  const actualRevenueINR = Math.round(verifiedWindowConvs.reduce((s, c) => s + c.amount, 0))
  const actualUnverifiedRevenueINR = Math.round(unverifiedWindowConvs.reduce((s, c) => s + c.amount, 0))
  const actualAdSpendINR = Math.round(allWindowSpend.reduce((s, e) => s + e.spend, 0))
  const actualConversionRate = actualTotalLeads > 0 ? actualConvertedLeads / actualTotalLeads : 0
  const actualRoas = actualAdSpendINR > 0 ? round2(actualRevenueINR / actualAdSpendINR) : 0
  const actualRoiPct = actualAdSpendINR > 0 ? round1(((actualRevenueINR - actualAdSpendINR) / actualAdSpendINR) * 100) : 0

  // Prorated plan for the active window
  let planTotalLeads = combinedTargetTotals.target
  let planConvertedLeads = 0
  let planRevenueINR = 0
  let planSpendINR = 0

  // Sum prorated campaign plans across the months covered by targetDates
  const monthDaysCovered = new Map<string, number>()
  for (const d of targetDates) {
    const ym = d.slice(0, 7)
    monthDaysCovered.set(ym, (monthDaysCovered.get(ym) || 0) + 1)
  }
  for (const [ym, coveredDays] of monthDaysCovered.entries()) {
    const [yr, mo] = ym.split('-').map(Number)
    const dim = daysInMonth(yr, mo || 1)
    const ratio = Math.min(1, coveredDays / dim)
    for (const co of filters.companies) {
      const mp = monthlyPlanByCoYm.get(`${co}|${ym}`)
      if (mp) {
        planConvertedLeads += mp.conv * ratio
        planRevenueINR += mp.amt * ratio
        planSpendINR += mp.spend * ratio
      }
    }
  }
  planConvertedLeads = Math.max(1, Math.round(planConvertedLeads || planTotalLeads * 0.05))
  planRevenueINR = Math.max(1, Math.round(planRevenueINR || actualRevenueINR || 1))
  if (!planTotalLeads) planTotalLeads = Math.max(1, actualTotalLeads)
  const planConversionRate = planTotalLeads > 0 ? planConvertedLeads / planTotalLeads : 0
  const planRoiPct =
    planSpendINR > 0 ? round1(((planRevenueINR - planSpendINR) / planSpendINR) * 100) : 100

  // Previous period MoM / period-over-period comparison
  let prevLeads = 0
  for (const r of prevLeadAggRaw || []) {
    const co = normalizeCanonicalCompany(r.company)
    if (co && companySet.has(co)) prevLeads += Number(r.cnt) || 0
  }
  let prevVerConv = 0
  let prevVerAmt = 0
  for (const r of prevConvAggRaw || []) {
    const co = normalizeCanonicalCompany(r.company)
    if (co && companySet.has(co)) {
      prevVerConv += Number(r.verCnt) || 0
      prevVerAmt += parseAmount(r.verAmt)
    }
  }
  if (companySet.has('KTAHV')) {
    for (const r of prevKtahvConvRaw || []) {
      const boid = String(r.booking_order_id ?? '').trim()
      const kb = boid ? enrichment.ktahvByResId.get(boid) : undefined
      const isVerFlag = Number(r.is_verified) === 1
      const status = String(r.booking_status ?? '').trim().toLowerCase()
      if (isKtahvBookingVerified(isVerFlag, status, kb?.recvAmt || 0, kb?.avStatus)) {
        prevVerConv += 1
        prevVerAmt += parseAmount(r.conversion_amount)
      }
    }
  }
  let prevSpend = 0
  for (const r of prevExpAggRaw || []) {
    const co = normalizeCanonicalCompany(r.company)
    if (co && companySet.has(co)) prevSpend += parseAmount(r.spend)
  }
  const prevConvRate = prevLeads > 0 ? prevVerConv / prevLeads : 0
  const prevRoiPct = prevSpend > 0 ? ((prevVerAmt - prevSpend) / prevSpend) * 100 : 0

  // Real 12-bucket sparkline trends across the active window (or last 12 months)
  const dailyBucketMap = new Map<string, { leads: number; conv: number; rev: number; spend: number }>()
  for (const cell of cellMap.values()) {
    const cur = dailyBucketMap.get(cell.date) || { leads: 0, conv: 0, rev: 0, spend: 0 }
    cur.leads += cell.leads
    cur.conv += cell.verConv
    cur.rev += cell.verSale
    cur.spend += cell.spend
    dailyBucketMap.set(cell.date, cur)
  }
  const sortedBucketDates = Array.from(dailyBucketMap.keys()).sort()
  const sparkBuckets = 12
  const sparkLeads: number[] = []
  const sparkConv: number[] = []
  const sparkRev: number[] = []
  const sparkRate: number[] = []
  const sparkRoi: number[] = []

  if (sortedBucketDates.length > 0) {
    const chunkSize = Math.max(1, Math.ceil(sortedBucketDates.length / sparkBuckets))
    for (let i = 0; i < sortedBucketDates.length; i += chunkSize) {
      const slice = sortedBucketDates.slice(i, i + chunkSize)
      let l = 0
      let c = 0
      let r = 0
      let s = 0
      for (const d of slice) {
        const b = dailyBucketMap.get(d)!
        l += b.leads
        c += b.conv
        r += b.rev
        s += b.spend
      }
      sparkLeads.push(l)
      sparkConv.push(c)
      sparkRev.push(Math.round(r))
      sparkRate.push(l > 0 ? round2((c / l) * 100) : 0)
      sparkRoi.push(s > 0 ? round1(((r - s) / s) * 100) : 0)
    }
  }

  const kpis: MarketingKpiPayload = {
    totalLeads: actualTotalLeads,
    convertedLeads: actualConvertedLeads,
    unverifiedConversions: actualUnverifiedConversions,
    conversionRate: round2(actualConversionRate * 1000) / 1000,
    revenueINR: actualRevenueINR,
    unverifiedRevenueINR: actualUnverifiedRevenueINR,
    adSpendINR: actualAdSpendINR,
    roas: actualRoas,
    roiPct: actualRoiPct,
    trafficUsers: totalTrafficUsers,
    trends: {
      totalLeads: sparkLeads,
      convertedLeads: sparkConv,
      revenueINR: sparkRev,
      conversionRate: sparkRate,
      roiPct: sparkRoi,
    },
    planVsActual: {
      totalLeads: { plan: planTotalLeads, actual: actualTotalLeads },
      convertedLeads: { plan: planConvertedLeads, actual: actualConvertedLeads },
      revenueINR: { plan: planRevenueINR, actual: actualRevenueINR },
      conversionRate: {
        plan: round2(planConversionRate * 1000) / 1000,
        actual: round2(actualConversionRate * 1000) / 1000,
      },
      roiPct: { plan: planRoiPct, actual: actualRoiPct },
    },
    mom: {
      totalLeads: prevLeads > 0 ? pctDelta(actualTotalLeads, prevLeads) : 0,
      convertedLeads: prevVerConv > 0 ? pctDelta(actualConvertedLeads, prevVerConv) : 0,
      conversionRate: prevConvRate > 0 ? pctDelta(actualConversionRate, prevConvRate) : 0,
      revenueINR: prevVerAmt > 0 ? pctDelta(actualRevenueINR, prevVerAmt) : 0,
      roiPct: prevRoiPct !== 0 ? round1(actualRoiPct - prevRoiPct) : 0,
    },
  }

  /* --------------------------------------------------------------------------
     8. Converted Leads Analysis Reports (All / Offline / Online x Domestic / Intl)
  -------------------------------------------------------------------------- */
  const offlineLeads = allWindowLeads.filter((l) => !l.isOnline)
  const onlineLeads = allWindowLeads.filter((l) => l.isOnline)
  const offlineConvs = verifiedWindowConvs.filter((c) => !c.isOnline)
  const onlineConvs = verifiedWindowConvs.filter((c) => c.isOnline)

  const convertedReports: ConvertedLeadsReportsPayload = {
    all: {
      allMarkets: buildConvertedDimensionSet(allWindowLeads, verifiedWindowConvs),
      domestic: buildConvertedDimensionSet(
        allWindowLeads.filter((l) => l.isDomestic),
        verifiedWindowConvs.filter((c) => c.isDomestic)
      ),
      international: buildConvertedDimensionSet(
        allWindowLeads.filter((l) => !l.isDomestic),
        verifiedWindowConvs.filter((c) => !c.isDomestic)
      ),
    },
    offline: {
      allMarkets: buildConvertedDimensionSet(offlineLeads, offlineConvs),
      domestic: buildConvertedDimensionSet(
        offlineLeads.filter((l) => l.isDomestic),
        offlineConvs.filter((c) => c.isDomestic)
      ),
      international: buildConvertedDimensionSet(
        offlineLeads.filter((l) => !l.isDomestic),
        offlineConvs.filter((c) => !c.isDomestic)
      ),
    },
    online: {
      allMarkets: buildConvertedDimensionSet(onlineLeads, onlineConvs),
      domestic: buildConvertedDimensionSet(
        onlineLeads.filter((l) => l.isDomestic),
        onlineConvs.filter((c) => c.isDomestic)
      ),
      international: buildConvertedDimensionSet(
        onlineLeads.filter((l) => !l.isDomestic),
        onlineConvs.filter((c) => !c.isDomestic)
      ),
    },
  }

  /* --------------------------------------------------------------------------
     9. Channel Performance Cards & 12-Month Real Conversion Trends
  -------------------------------------------------------------------------- */
  // Build last 12 calendar months list ending at current IST month
  const last12Ym: string[] = []
  const last12Labels: string[] = []
  const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  {
    const [cy, cm] = today.slice(0, 7).split('-').map(Number)
    for (let offset = 11; offset >= 0; offset--) {
      const dt = new Date(Date.UTC(cy, cm - 1 - offset, 1))
      const y = dt.getUTCFullYear()
      const m = dt.getUTCMonth() + 1
      last12Ym.push(`${y}-${pad2(m)}`)
      last12Labels.push(`${SHORT_MONTHS[m - 1]} '${String(y).slice(2)}`)
    }
  }

  const histLeadsByYmCh = new Map<string, number>()
  const histConvByYmCh = new Map<string, number>()
  const histLeadsByYm = new Map<string, number>()
  const histConvByYm = new Map<string, number>()
  const histRevByYm = new Map<string, number>()
  const histSpendByYm = new Map<string, number>()

  for (const r of monthlyLeadsTrendRaw || []) {
    const co = normalizeCanonicalCompany(r.company)
    if (!co || !companySet.has(co)) continue
    const ym = String(r.ym ?? '')
    if (!ym) continue
    const vNorm = normalizeVSrc(r.src)
    const ch = mapSourceToCanonicalChannel(vNorm.key, vNorm.label)
    if (!matchesChannelFilter(vNorm.label, ch.label)) continue
    const cnt = Number(r.cnt) || 0
    histLeadsByYm.set(ym, (histLeadsByYm.get(ym) || 0) + cnt)
    histLeadsByYmCh.set(`${ym}|${ch.id}`, (histLeadsByYmCh.get(`${ym}|${ch.id}`) || 0) + cnt)
  }

  for (const r of monthlyConvTrendRaw || []) {
    const co = normalizeCanonicalCompany(r.company)
    if (!co || !companySet.has(co)) continue
    const ym = String(r.ym ?? '')
    if (!ym) continue
    const vNorm = normalizeVSrc(r.src)
    const ch = mapSourceToCanonicalChannel(vNorm.key, vNorm.label)
    if (!matchesChannelFilter(vNorm.label, ch.label)) continue
    const cCnt = Number(r.verCnt) || 0
    const cAmt = parseAmount(r.verAmt)
    histConvByYm.set(ym, (histConvByYm.get(ym) || 0) + cCnt)
    histRevByYm.set(ym, (histRevByYm.get(ym) || 0) + cAmt)
    histConvByYmCh.set(`${ym}|${ch.id}`, (histConvByYmCh.get(`${ym}|${ch.id}`) || 0) + cCnt)
  }

  for (const r of monthlySpendTrendRaw || []) {
    const co = normalizeCanonicalCompany(r.company)
    if (!co || !companySet.has(co)) continue
    const ym = String(r.ym ?? '')
    if (!ym) continue
    const vNorm = normalizeVSrc(r.src)
    const ch = mapSourceToCanonicalChannel(vNorm.key, vNorm.label)
    if (!matchesChannelFilter(vNorm.label, ch.label)) continue
    histSpendByYm.set(ym, (histSpendByYm.get(ym) || 0) + parseAmount(r.spend))
  }

  const channelAggMap = new Map<
    string,
    {
      id: string
      label: string
      leads: number
      conv: number
      rev: number
      spend: number
      planLeads: number
      planConv: number
      planRev: number
      planSpend: number
    }
  >()

  const ensureCh = (meta: CanonicalChannelMeta) => {
    let entry = channelAggMap.get(meta.id)
    if (!entry) {
      entry = {
        id: meta.id,
        label: meta.label,
        leads: 0,
        conv: 0,
        rev: 0,
        spend: 0,
        planLeads: 0,
        planConv: 0,
        planRev: 0,
        planSpend: 0,
      }
      channelAggMap.set(meta.id, entry)
    }
    return entry
  }

  for (const cell of cellMap.values()) {
    const ch = ensureCh(mapSourceToCanonicalChannel(cell.sourceKey, cell.sourceLabel))
    ch.leads += cell.leads
    ch.conv += cell.verConv
    ch.rev += cell.verSale
    ch.spend += cell.spend
  }

  // Attach prorated channel plans from marketing_campaign_expense where available
  for (const [ym, coveredDays] of monthDaysCovered.entries()) {
    const [yr, mo] = ym.split('-').map(Number)
    const dim = daysInMonth(yr, mo || 1)
    const ratio = Math.min(1, coveredDays / dim)
    for (const co of filters.companies) {
      for (const chId of ['facebook_ads', 'google_ppc']) {
        const mp = monthlyPlanByCoYmChannel.get(`${co}|${ym}|${chId}`)
        if (mp) {
          const meta =
            chId === 'facebook_ads'
              ? { id: 'facebook_ads', label: 'Facebook / Instagram Ads' }
              : { id: 'google_ppc', label: 'Google PPC' }
          const ch = ensureCh(meta)
          ch.planLeads += mp.leads * ratio
          ch.planConv += mp.conv * ratio
          ch.planRev += mp.amt * ratio
          ch.planSpend += mp.spend * ratio
        }
      }
    }
  }

  const channels: ChannelCardData[] = Array.from(channelAggMap.values())
    .filter((c) => c.leads > 0 || c.conv > 0 || c.rev > 0 || c.spend > 0)
    .sort((a, b) => b.rev - a.rev || b.leads - a.leads)
    .map((c) => {
      // For organic / non-paid channels without a dedicated marketing_campaign_expense row,
      // derive a proportional share of the company target so Plan vs Actual is honest and consistent.
      const leadShare = actualTotalLeads > 0 ? c.leads / actualTotalLeads : 0
      const pLeads = Math.round(c.planLeads > 0 ? c.planLeads : planTotalLeads * leadShare)
      const pConv = Math.round(c.planConv > 0 ? c.planConv : Math.max(c.conv > 0 ? 1 : 0, planConvertedLeads * leadShare))
      const pRev = Math.round(c.planRev > 0 ? c.planRev : planRevenueINR * leadShare)
      const pSpend = Math.round(c.planSpend > 0 ? c.planSpend : c.spend)

      const actRate = c.leads > 0 ? round1((c.conv / c.leads) * 100) : 0
      const planRate = pLeads > 0 ? round1((pConv / pLeads) * 100) : actRate
      const actRev = Math.round(c.rev)
      const actSpend = Math.round(c.spend)
      const actRoi = actSpend > 0 ? round1(((actRev - actSpend) / actSpend) * 100) : actRev > 0 ? 100 : 0
      const pRoi = pSpend > 0 ? round1(((pRev - pSpend) / pSpend) * 100) : actRoi

      const trend12mo = last12Ym.map((ym) => {
        const ml = histLeadsByYmCh.get(`${ym}|${c.id}`) || 0
        const mc = histConvByYmCh.get(`${ym}|${c.id}`) || 0
        return ml > 0 ? round1(Math.min(100, (mc / ml) * 100)) : 0
      })

      return {
        id: c.id,
        label: c.label,
        spendINR: actSpend,
        roas: actSpend > 0 ? round2(actRev / actSpend) : 0,
        metrics: {
          leads: { plan: pLeads, actual: c.leads, deltaPct: pctDelta(c.leads, pLeads) },
          converted: { plan: pConv, actual: c.conv, deltaPct: pctDelta(c.conv, pConv) },
          conversionRate: { plan: planRate, actual: actRate, deltaPct: pctDelta(actRate, planRate) },
          revenueINR: { plan: pRev, actual: actRev, deltaPct: pctDelta(actRev, pRev) },
          roiPct: { plan: pRoi, actual: actRoi, deltaPct: round1(actRoi - pRoi) },
        },
        trend12mo,
        trendMonths: last12Labels,
      }
    })

  /* --------------------------------------------------------------------------
     10. Performance Overview & Analytics Charts (100% Real SQL Data)
  -------------------------------------------------------------------------- */
  const channelPerformance = channels.slice(0, 10).map((c) => ({
    channelId: c.id,
    channel: c.label,
    totalLeads: c.metrics.leads.actual,
    convertedLeads: c.metrics.converted.actual,
    revenueINR: c.metrics.revenueINR.actual,
    spendINR: c.spendINR,
  }))

  // Geographic performance by Indian State (+ International card when present)
  const geoMap = new Map<string, { leads: number; converted: number; revenueINR: number }>()
  for (const l of allWindowLeads) {
    const st = l.isDomestic ? l.state || '' : 'International'
    if (!st) continue
    const g = geoMap.get(st) || { leads: 0, converted: 0, revenueINR: 0 }
    g.leads += 1
    geoMap.set(st, g)
  }
  for (const cv of verifiedWindowConvs) {
    const st = cv.isDomestic ? cv.state || 'Other India States' : 'International'
    const g = geoMap.get(st) || { leads: 0, converted: 0, revenueINR: 0 }
    g.converted += 1
    g.revenueINR += cv.amount
    geoMap.set(st, g)
  }
  const geo = Array.from(geoMap.entries())
    .map(([state, v]) => ({
      state,
      leads: Math.max(v.leads, v.converted),
      converted: v.converted,
      revenueINR: Math.round(v.revenueINR),
    }))
    .filter((g) => g.leads > 0 || g.converted > 0)
    .sort((a, b) => b.revenueINR - a.revenueINR || b.converted - a.converted || b.leads - a.leads)
    .slice(0, 9)

  // Monthly trends across last 12 months
  const monthly = last12Ym.map((ym, idx) => {
    const [yr, mo] = ym.split('-').map(Number)
    const dim = daysInMonth(yr, mo || 1)
    let lPlan = 0
    let cPlan = 0
    for (const co of filters.companies) {
      lPlan += DEFAULT_DAILY_LEAD_TARGETS[co] * dim
      const mp = monthlyPlanByCoYm.get(`${co}|${ym}`)
      if (mp) cPlan += mp.conv
    }
    cPlan = Math.round(cPlan || lPlan * 0.05)
    return {
      month: last12Labels[idx],
      leadsPlan: lPlan,
      leadsActual: histLeadsByYm.get(ym) || 0,
      convPlan: cPlan,
      convActual: histConvByYm.get(ym) || 0,
    }
  })

  const planningLeads = monthly.map((m) => ({
    period: m.month,
    plan: m.leadsPlan,
    actual: m.leadsActual,
  }))

  const leadsAndConversion = monthly.map((m) => ({
    period: m.month,
    leadsPlan: m.leadsPlan,
    leadsActual: m.leadsActual,
    convPlan: m.convPlan,
    convActual: m.convActual,
  }))

  // Leads vs Revenue correlation: daily points when active window <= 45 days, else monthly points
  const leadsVsRevenue =
    sortedBucketDates.length > 0 && sortedBucketDates.length <= 45
      ? sortedBucketDates.map((d) => {
          const b = dailyBucketMap.get(d)!
          return {
            date: d,
            leads: b.leads,
            revenueINR: Math.round(b.rev),
          }
        })
      : last12Ym.map((ym) => ({
          date: `${ym}-01`,
          leads: histLeadsByYm.get(ym) || 0,
          revenueINR: Math.round(histRevByYm.get(ym) || 0),
        }))

  // Revenue by normalized source in active window
  const revBySrcMap = new Map<string, number>()
  for (const cv of verifiedWindowConvs) {
    revBySrcMap.set(cv.sourceLabel, (revBySrcMap.get(cv.sourceLabel) || 0) + cv.amount)
  }
  const revenueBySource = Array.from(revBySrcMap.entries())
    .map(([source, rev]) => ({ source, revenueINR: Math.round(rev) }))
    .filter((r) => r.revenueINR > 0)
    .sort((a, b) => b.revenueINR - a.revenueINR)
    .slice(0, 12)

  // Quarterly Performance across Indian Fiscal Years (Apr-Jun Q1, Jul-Sep Q2, Oct-Dec Q3, Jan-Mar Q4)
  // FY2025 = Apr 2024 - Mar 2025, FY2026 = Apr 2025 - Mar 2026, FY2027 = Apr 2026 - Mar 2027
  const fiscalYears = ['FY2025', 'FY2026', 'FY2027']
  const fyStartYears = [2024, 2025, 2026]
  const quarterly: MarketingChartsPayload['quarterly'] = []

  fyStartYears.forEach((startYr, fyIdx) => {
    const fyLabel = fiscalYears[fyIdx]
    const qDefs: Array<{ q: string; months: Array<[number, number]> }> = [
      { q: 'Q1', months: [[startYr, 4], [startYr, 5], [startYr, 6]] },
      { q: 'Q2', months: [[startYr, 7], [startYr, 8], [startYr, 9]] },
      { q: 'Q3', months: [[startYr, 10], [startYr, 11], [startYr, 12]] },
      { q: 'Q4', months: [[startYr + 1, 1], [startYr + 1, 2], [startYr + 1, 3]] },
    ]
    for (const qd of qDefs) {
      let lPlan = 0
      let lAct = 0
      let cPlan = 0
      let cAct = 0
      for (const [y, m] of qd.months) {
        const ym = `${y}-${pad2(m)}`
        if (ym > today.slice(0, 7)) continue
        const dim = ym === today.slice(0, 7) ? Number(today.slice(8, 10)) : daysInMonth(y, m)
        for (const co of filters.companies) {
          lPlan += DEFAULT_DAILY_LEAD_TARGETS[co] * dim
          const mp = monthlyPlanByCoYm.get(`${co}|${ym}`)
          if (mp) cPlan += mp.conv
        }
        lAct += histLeadsByYm.get(ym) || 0
        cAct += histConvByYm.get(ym) || 0
      }
      quarterly.push({
        fy: fyLabel,
        quarter: qd.q,
        leadsPlan: lPlan,
        leadsActual: lAct,
        convPlan: Math.round(cPlan || lPlan * 0.05),
        convActual: cAct,
      })
    }
  })

  const charts: MarketingChartsPayload = {
    channelPerformance,
    funnel: {
      total: stageCounts.A,
      qualified: stageCounts.B,
      converted: actualConvertedLeads,
      followups: stageCounts.D + stageCounts.E,
    },
    geo,
    planningLeads,
    leadsAndConversion,
    leadsVsRevenue,
    monthly,
    quarterly,
    fiscalYears,
    revenueBySource,
  }

  const payload: MarketingFunnelDashboardPayload = {
    success: true,
    generatedAt: new Date().toISOString(),
    filters: {
      companies: filters.companies,
      preset: filters.preset,
      fromDate: filters.fromDate,
      toDate: filters.toDate,
      search: filters.search,
      dayCount: targetDates.length || filters.dayCount,
    },
    kpis,
    stageFunnel,
    leadQuality,
    trafficSources,
    leadTarget,
    convertedReports,
    channels,
    charts,
  }

  if (global._marketingDashboardCache.size >= MAX_DASHBOARD_CACHE) {
    const firstKey = global._marketingDashboardCache.keys().next().value
    if (firstKey) global._marketingDashboardCache.delete(firstKey)
  }
  const cacheEntry: CachedDashboardEntry = {
    expiresAt: Date.now() + (leadsTrendReady ? CACHE_TTL_MS : 5_000),
    payload,
    classifiedStageLeads,
  }
  global._marketingDashboardCache.set(cacheKey, cacheEntry)
  return cacheEntry
}
