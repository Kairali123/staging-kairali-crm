'use client'

import { Fragment, useEffect, useMemo, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { motion, MotionConfig } from 'framer-motion'
import {
  AlertTriangle,
  ArrowUpDown,
  ArrowUpRight,
  Bot,
  Building2,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Database,
  HelpCircle,
  IndianRupee,
  Info,
  Layers3,
  Lightbulb,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react'
import type {
  LeakageConversionRow,
  LeakagePendingDoerRow,
  LeakageReasonRow,
  LeakageRow,
} from '@/lib/good-lead-leakage'
import {
  computeManagementInsights,
  groupRows,
  groupSourcesByCategory,
  percent,
  quickRange,
  reportDate,
  sumRows,
  type Breakdown,
  type GroupDimension,
} from '@/lib/good-lead-leakage-view'
import {
  LeakageFunnelChart,
  OutcomePieChart,
  OwnerConcentrationPanel,
  ReasonWisePanel,
} from './components/LeakageVisuals'
import styles from './dashboard.module.css'

type DatePreset = 'all' | 'today' | 'week' | 'last30' | 'month' | 'previous' | 'last90' | 'custom'
type Filters = { from: string; to: string; company: string; review: string; datePreset: DatePreset }
type Report = {
  rows: LeakageRow[]
  reasons?: LeakageReasonRow[]
  pendingDoers?: LeakagePendingDoerRow[]
  conversions?: LeakageConversionRow[]
  generatedAt: string
  diagnostics: {
    records: number
    distinctReviewIds: number
    distinctLeadIds: number
    missingReviewIds: number
    missingLeadIds: number
    firstReview: string | null
    lastReview: string | null
  }
  provenance: {
    database: string
    tables: string[]
    dateBasis: string
    countBasis: string
  }
}

type SortKey = 'name' | 'cold' | 'reviewed' | 'manualReopened' | 'aiReopened' | 'pending' | 'reopenRate'

const number = (n: number) => Number(n || 0).toLocaleString('en-IN')
const currency = (n: number) =>
  '₹' + Math.round(Number(n || 0)).toLocaleString('en-IN')
const dateLabel = (date: string) =>
  date === 'ALL'
    ? 'All Dates'
    : new Date(date + 'T00:00:00Z').toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
      })

function resolvePresetRange(preset: Exclude<DatePreset, 'custom'>): { from: string; to: string } {
  const to = reportDate()
  if (preset === 'all') return { from: 'ALL', to: 'ALL' }
  if (preset === 'today') return { from: to, to }
  if (preset === 'week' || preset === 'month' || preset === 'previous') return quickRange(preset)
  const daysBack = preset === 'last30' ? 29 : 89
  const from = new Date(Date.parse(to + 'T00:00:00Z') - daysBack * 86400000).toISOString().slice(0, 10)
  return { from, to }
}
const pageSize = 10

export default function GoodLeadLeakagePage() {
  const [filters, setFilters] = useState<Filters>(() => ({
    ...quickRange('month'),
    company: 'ALL',
    review: 'ALL',
    datePreset: 'month',
  }))
  const [draft, setDraft] = useState(filters)
  const [refresh, setRefresh] = useState(0)
  const [result, setResult] = useState<{
    key: string
    data?: Report
    error?: string
    status?: number
  } | null>(null)
  const [dimension, setDimension] = useState<GroupDimension>('source')
  const [sourceViewMode, setSourceViewMode] = useState<'grouped' | 'detailed'>('grouped')
  const [expandedCategories, setExpandedCategories] = useState<Record<string, boolean>>({})
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [sortKey, setSortKey] = useState<SortKey>('manualReopened')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc')
  const [openTooltip, setOpenTooltip] = useState<string | null>(null)
  const [showIntro, setShowIntro] = useState(false)

  useEffect(() => {
    if (!showIntro) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowIntro(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [showIntro])

  const query = new URLSearchParams({
    from: filters.from,
    to: filters.to,
    company: filters.company,
    review: filters.review,
  }).toString()
  const requestKey = query + '&refresh=' + refresh

  useEffect(() => {
    const controller = new AbortController()
    let disposed = false
    const timer = setTimeout(() => controller.abort(), 50000)
    fetch('/api/good-lead-leakage?' + query, { signal: controller.signal, cache: 'no-store' })
      .then(async (response) => {
        const body = await response.json()
        if (!disposed) {
          setResult(
            response.ok
              ? { key: requestKey, data: body }
              : { key: requestKey, error: body.error || 'Unable to load report.', status: response.status },
          )
        }
      })
      .catch(() => {
        if (!disposed) {
          setResult({
            key: requestKey,
            error: controller.signal.aborted
              ? 'The report took too long to load. Try a shorter date range or refresh.'
              : 'Could not reach the report. Please check your connection and retry.',
          })
        }
      })
      .finally(() => clearTimeout(timer))
    return () => {
      disposed = true
      clearTimeout(timer)
      controller.abort()
    }
  }, [query, requestKey])

  const loading = result?.key !== requestKey
  const data = !loading ? result?.data : undefined
  const error = !loading ? result?.error : undefined
  const rows = useMemo(() => data?.rows || [], [data])
  const reasons = useMemo(() => data?.reasons || [], [data])
  const pendingDoers = useMemo(() => data?.pendingDoers || [], [data])
  const conversions = useMemo(() => data?.conversions || [], [data])
  const conversionTotals = useMemo(
    () =>
      conversions.reduce(
        (acc, c) => ({
          convertedLeads: acc.convertedLeads + Number(c.convertedLeads || 0),
          convertedOrders: acc.convertedOrders + Number(c.convertedOrders || 0),
          totalAmount: acc.totalAmount + Number(c.totalAmount || 0),
        }),
        { convertedLeads: 0, convertedOrders: 0, totalAmount: 0 },
      ),
    [conversions],
  )
  const totals = useMemo(() => sumRows(rows), [rows])
  const reviewedTotal = Math.max(0, totals.cold - totals.pending)
  const actualManualReopened = Math.max(0, totals.manualReopened - totals.bothReopened)
  const confirmedColdTotal = Math.max(
    0,
    reviewedTotal - totals.manualReopened - totals.manualReassign - totals.manualEscalated,
  )
  const insights = useMemo(() => computeManagementInsights(rows), [rows])
  const topPendingDoer = pendingDoers[0] || null
  const attentionMessage = useMemo(() => {
    if (!rows.length) return insights.attentionNote
    const pendingShare = Number(percent(totals.pending, totals.cold))
    if (topPendingDoer && pendingShare >= 25) {
      return `${pendingShare.toFixed(1)}% of records are pending reverification — Marketing doer ${topPendingDoer.doer} (${topPendingDoer.stage}) holds the largest queue (${number(Number(topPendingDoer.pending))} pending${insights.topPendingCompany ? `, mostly in ${insights.topPendingCompany.name}` : ''}).`
    }
    if (topPendingDoer && Number(topPendingDoer.pending) > 0) {
      return `Marketing doer ${topPendingDoer.doer} (${topPendingDoer.stage}) has ${number(Number(topPendingDoer.pending))} pending reverifications, while ${insights.topReopenSource ? insights.topReopenSource.name : 'top sources'} leads confirmed reopens.`
    }
    return insights.attentionNote
  }, [rows.length, totals.pending, totals.cold, topPendingDoer, insights])

  const owners = useMemo(
    () =>
      groupRows(rows, 'owner')
        .filter((row) => row.manualReopened > 0 || row.aiReopened > 0)
        .slice(0, 6),
    [rows],
  )

  const sortMetric = (a: { name: string; cold: number; reviewed: number; manualReopened: number; aiReopened: number; pending: number }, b: typeof a) => {
    const mult = sortDir === 'asc' ? 1 : -1
    if (sortKey === 'name') return a.name.localeCompare(b.name) * mult
    if (sortKey === 'reopenRate') {
      const ra = a.cold > 0 ? a.manualReopened / a.cold : 0
      const rb = b.cold > 0 ? b.manualReopened / b.cold : 0
      return (ra - rb) * mult || (a.manualReopened - b.manualReopened) * mult
    }
    return ((a[sortKey] as number) - (b[sortKey] as number)) * mult
  }

  const breakdown = useMemo(() => {
    const q = search.trim().toLowerCase()
    return groupRows(rows, dimension)
      .filter((row) => `${row.name} ${row.company}`.toLowerCase().includes(q))
      .sort(sortMetric)
  }, [rows, dimension, search, sortKey, sortDir])

  const groupedSources = useMemo(() => {
    const q = search.trim().toLowerCase()
    return groupSourcesByCategory(rows)
      .filter(
        (cat) =>
          cat.category.toLowerCase().includes(q) ||
          cat.campaigns.some((c) => `${c.name} ${c.company}`.toLowerCase().includes(q)),
      )
      .sort((a, b) =>
        sortMetric(
          { ...a, name: a.category },
          { ...b, name: b.category },
        ),
      )
  }, [rows, search, sortKey, sortDir])

  const isGroupedSourceView = dimension === 'source' && sourceViewMode === 'grouped'
  const activeCount = isGroupedSourceView ? groupedSources.length : breakdown.length
  const totalPages = Math.max(1, Math.ceil(activeCount / pageSize))
  const currentPage = Math.min(page, totalPages)
  const visibleRows: Breakdown[] = breakdown.slice((currentPage - 1) * pageSize, currentPage * pageSize)
  const visibleSourceCategories = groupedSources.slice((currentPage - 1) * pageSize, currentPage * pageSize)

  const pendingChanges = JSON.stringify(draft) !== JSON.stringify(filters)

  function apply(event: FormEvent) {
    event.preventDefault()
    setFilters(draft)
    setPage(1)
    setSearch('')
    setRefresh((n) => n + 1)
  }

  function preset(period: Exclude<DatePreset, 'custom'>) {
    const next: Filters = { ...draft, ...resolvePresetRange(period), datePreset: period }
    setDraft(next)
    setFilters(next)
    setPage(1)
    setSearch('')
  }

  function handleDatePresetChange(nextPreset: DatePreset) {
    if (nextPreset === 'custom') {
      const fallback = draft.from === 'ALL' ? quickRange('month') : { from: draft.from, to: draft.to }
      setDraft({ ...draft, ...fallback, datePreset: 'custom' })
      return
    }
    const range = resolvePresetRange(nextPreset)
    setDraft({ ...draft, ...range, datePreset: nextPreset })
  }

  function toggleSort(key: SortKey) {
    if (sortKey === key) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'))
    } else {
      setSortKey(key)
      setSortDir(key === 'name' ? 'asc' : 'desc')
    }
    setPage(1)
  }

  const metrics = [
    {
      id: 'totalReverifyRecords',
      label: 'Total Reverify Records',
      value: totals.cold,
      note: 'Cold Reverify Done + Pending to Reverify (current & archived)',
      tooltip:
        'Total number of cases in the cold-lead reverification workflow (Cold Reverify Done + Pending to Reverify across current and archived tables).',
      icon: Layers3,
      tone: 'teal',
    },
    {
      id: 'totalReverified',
      label: 'Cold Reverify Done',
      value: reviewedTotal,
      notePct: `${percent(reviewedTotal, totals.cold)}%`,
      noteRest: ' reverification completed',
      note: `${percent(reviewedTotal, totals.cold)}% reverification completed`,
      tooltip:
        'Records where required reverification steps (executive and senior verifier for current records, or archived workflow) are completed.',
      icon: CheckCircle2,
      tone: 'blue',
    },
    {
      id: 'pendingReverify',
      label: 'Pending to Reverify',
      value: totals.pending,
      notePct: `${percent(totals.pending, totals.cold)}%`,
      noteRest: ' awaiting completion · not zero leakage',
      note: `${percent(totals.pending, totals.cold)}% awaiting completion · not zero leakage`,
      tooltip:
        'Records where one or both reverification steps are still pending. Pending records must not be treated as zero leakage.',
      icon: Clock3,
      tone: 'amber',
    },
    {
      id: 'manualReopened',
      label: 'Confirmed Manual Reopens',
      value: actualManualReopened,
      notePct: `${percent(actualManualReopened, totals.cold)}%`,
      noteRest: ' of total · Manual only (excludes AI)',
      note: `${percent(actualManualReopened, totals.cold)}% of total · Manual only (excludes AI)`,
      tooltip:
        'Actual manual reopens confirmed in the Manual workflow only, excluding records that were reopened by AI (no overlap with AI Reopens).',
      icon: CheckCheck,
      primary: true,
      tone: 'primary',
    },
    {
      id: 'aiReopened',
      label: 'AI Reopens',
      value: totals.aiReopened,
      notePct: `${percent(totals.aiReopened, totals.cold)}%`,
      noteRest: ` of total · ${number(totals.bothReopened)} confirmed · ${number(totals.aiRejected)} cold`,
      note: `${percent(totals.aiReopened, totals.cold)}% of total · ${number(totals.bothReopened)} confirmed · ${number(totals.aiRejected)} cold`,
      tooltip:
        'Leads reopened / flagged for reopen by AI separately from Manual Reopens. Shows how many were confirmed Reopen vs. marked Cold.',
      icon: Bot,
      tone: 'violet',
    },
    {
      id: 'reopenConversions',
      label: 'Reopen Conversions',
      value: conversionTotals.convertedLeads,
      notePct: `${percent(conversionTotals.convertedLeads, totals.reopened)}%`,
      noteRest: ' of reopened leads converted',
      note: `${percent(conversionTotals.convertedLeads, totals.reopened)}% of reopened leads converted`,
      tooltip:
        'Reopened leads matched by normalized 10-digit phone or email in conversion_updates_employeewise on or after reopen date (excluding cancelled, no-show, complimentary, voucher & sample orders).',
      icon: IndianRupee,
      tone: 'gold',
    },
  ]

  const overlap = data
    ? Math.max(
        0,
        Number(data.diagnostics.records) -
          Number(data.diagnostics.distinctReviewIds) -
          Number(data.diagnostics.missingReviewIds),
      )
    : 0
  const repeatedLeadIds = data
    ? Math.max(
        0,
        Number(data.diagnostics.records) -
          Number(data.diagnostics.distinctLeadIds) -
          Number(data.diagnostics.missingLeadIds),
      )
    : 0
  const scope = filters.company === 'ALL' ? 'All companies' : filters.company
  const reviewedPct = Number(percent(reviewedTotal, totals.cold))
  const pendingPct = Number(percent(totals.pending, totals.cold))

  return (
    <MotionConfig reducedMotion="user">
      <div className={styles.root}>
        <div className={styles.shell}>
          {/* Hero Header */}
          <section className={styles.hero}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8, flexWrap: 'wrap' }}>
                <p className={styles.eyebrow} style={{ margin: 0 }}>
                  Sales performance / Quality control
                </p>
                <span className={styles.live}>
                  <span className={styles.dot} />
                  {loading ? 'Updating report' : data ? 'Live SQL · Read only' : 'Report unavailable'}
                </span>
              </div>
              <div className={styles.titleRow}>
                <h1>Good Lead Leakage Dashboard</h1>
                <button
                  type="button"
                  className={styles.titleInfoBtn}
                  onClick={() => setShowIntro(true)}
                  aria-label="What is Good Lead Leakage Dashboard?"
                  title="Dashboard guide & overview"
                  aria-haspopup="dialog"
                  aria-expanded={showIntro}
                >
                  <HelpCircle size={17} />
                </button>
              </div>
              <p>
                Management visibility into cold-lead reverification: track reverify progress, spot premature closures,
                and see where pending queues need attention.
              </p>
            </div>
            <div className={styles.heroActions}>
              <Link className={styles.link} href="/fms/enquiry-reverification">
                Open reverify workflow <ArrowUpRight size={14} />
              </Link>
            </div>
          </section>

          {/* Dashboard Guide Modal Popup */}
          {showIntro && (
            <div
              className={styles.modalBackdrop}
              role="dialog"
              aria-modal="true"
              aria-labelledby="leakage-guide-title"
              onClick={() => setShowIntro(false)}
            >
              <motion.div
                className={styles.modalCard}
                initial={{ opacity: 0, scale: 0.96, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                transition={{ duration: 0.2, ease: 'easeOut' }}
                onClick={(e) => e.stopPropagation()}
              >
                <div className={styles.modalHeader}>
                  <div className={styles.modalTitleWrap}>
                    <span className={styles.modalIcon}>
                      <HelpCircle size={18} />
                    </span>
                    <div>
                      <p className={styles.eyebrow} style={{ margin: 0 }}>
                        Dashboard Guide
                      </p>
                      <h2 id="leakage-guide-title">About Good Lead Leakage</h2>
                    </div>
                  </div>
                  <button
                    type="button"
                    className={styles.modalCloseBtn}
                    onClick={() => setShowIntro(false)}
                    aria-label="Close guide"
                  >
                    <X size={16} />
                  </button>
                </div>

                <div className={styles.modalBody}>
                  <div className={styles.modalSection}>
                    <span className={styles.introBadge}>1. What is Good Lead Leakage?</span>
                    <p>
                      When a potentially valid customer enquiry is marked <strong>Cold</strong> prematurely by sales,
                      and quality review flags or confirms it should be <strong>Reopened</strong>.
                    </p>
                  </div>
                  <div className={styles.modalSection}>
                    <span className={styles.introBadge}>2. Why this dashboard exists</span>
                    <p>
                      Built as a read-only management reporting view to measure review completion, highlight confirmed
                      leakage, and prevent pending backlogs from hiding lost opportunities.
                    </p>
                  </div>
                  <div className={styles.modalSection}>
                    <span className={styles.introBadge}>3. Three questions it answers</span>
                    <ul className={styles.introList}>
                      <li>How many cold leads have Cold Reverify Done vs. Pending to Reverify?</li>
                      <li>How many leads showed confirmed leakage (manual reopens)?</li>
                      <li>Which company, owner, or source needs management attention first?</li>
                    </ul>
                  </div>
                </div>
              </motion.div>
            </div>
          )}

          {/* Filter Toolbar (Unchanged existing filters & calculations) */}
          <form className={styles.toolbar} onSubmit={apply}>
            <div className={styles.filterRow}>
              <label className={styles.field}>
                Company
                <select
                  value={draft.company}
                  onChange={(e) => setDraft({ ...draft, company: e.target.value })}
                >
                  <option value="ALL">All companies</option>
                  {['KTAHV', 'KAPPL', 'VILLARAAG'].map((company) => (
                    <option key={company}>{company}</option>
                  ))}
                </select>
              </label>
              <label className={styles.field}>
                Reverify workflow
                <select
                  value={draft.review}
                  onChange={(e) => setDraft({ ...draft, review: e.target.value })}
                >
                  <option value="ALL">All workflows</option>
                  <option value="AI">AI workflow</option>
                  <option value="Manual">Manual workflow</option>
                </select>
              </label>
              <label className={styles.field}>
                Date range
                <select
                  value={draft.datePreset}
                  onChange={(e) => handleDatePresetChange(e.target.value as DatePreset)}
                >
                  <option value="all">All Dates (Full History)</option>
                  <option value="today">Today</option>
                  <option value="week">Last 7 Days</option>
                  <option value="last30">Last 30 Days</option>
                  <option value="month">This Month</option>
                  <option value="previous">Last Month</option>
                  <option value="last90">Last 90 Days</option>
                  <option value="custom">Custom Range</option>
                </select>
              </label>
              {draft.datePreset !== 'all' && (
                <>
                  <label className={styles.field}>
                    Reverify generated from
                    <input
                      required
                      type="date"
                      value={draft.from === 'ALL' ? reportDate() : draft.from}
                      max={draft.to === 'ALL' ? reportDate() : draft.to || reportDate()}
                      onChange={(e) => setDraft({ ...draft, from: e.target.value, datePreset: 'custom' })}
                    />
                  </label>
                  <label className={styles.field}>
                    Through
                    <input
                      required
                      type="date"
                      value={draft.to === 'ALL' ? reportDate() : draft.to}
                      min={draft.from === 'ALL' ? undefined : draft.from}
                      max={reportDate()}
                      onChange={(e) => setDraft({ ...draft, to: e.target.value, datePreset: 'custom' })}
                    />
                  </label>
                </>
              )}
              <button className={styles.apply} type="submit">
                Apply filters
              </button>
            </div>
            <div className={styles.quickRow}>
              <div className={styles.quick}>
                <button type="button" onClick={() => preset('all')}>
                  All Dates
                </button>
                <button type="button" onClick={() => preset('week')}>
                  Last 7 days
                </button>
                <button type="button" onClick={() => preset('month')}>
                  This month
                </button>
                <button type="button" onClick={() => preset('previous')}>
                  Last month
                </button>
              </div>
              <span className={styles.period}>
                {pendingChanges
                  ? 'Filter changes not applied'
                  : draft.datePreset === 'all'
                    ? 'All historical records · IST'
                    : 'Custom up to 93 days · or select All Dates · IST'}
              </span>
            </div>
          </form>

          {/* Status Bar */}
          <div className={styles.status}>
            <span>
              {scope} ·{' '}
              {filters.from === 'ALL' ? 'All Dates (Full History)' : `${dateLabel(filters.from)} – ${dateLabel(filters.to)}`}{' '}
              · {filters.review === 'ALL' ? 'All workflows' : filters.review + ' workflow'}
            </span>
            <button
              className={styles.refresh}
              disabled={loading}
              onClick={() => setRefresh((n) => n + 1)}
            >
              <RefreshCw size={12} className={loading ? styles.spin : ''} />
              {loading
                ? 'Loading…'
                : data
                  ? 'Updated ' +
                    new Date(data.generatedAt).toLocaleTimeString('en-IN', {
                      timeZone: 'Asia/Kolkata',
                      hour: '2-digit',
                      minute: '2-digit',
                    }) +
                    ' IST · Refresh'
                  : 'Retry'}
            </button>
          </div>

          {error && (
            <div className={styles.error} role="alert">
              {error} {result?.status === 401 && <Link href="/">Sign in to CRM</Link>}
            </div>
          )}
          {loading && (
            <span role="status" className="sr-only">
              Loading live dashboard data
            </span>
          )}

          {/* KPI Section with Soft Tinted Color Backdrop + Info Tooltips */}
          <section className={styles.kpiStrip} aria-label="Dashboard summary" aria-busy={loading}>
            <div className={styles.kpiStripHeader}>
              <span className={styles.kpiStripTitle}>Key Performance Summary</span>
              <span className={styles.kpiStripSub}>
                Total Confirmed Reopens (Manual {data ? number(actualManualReopened) : '—'} + AI Confirmed{' '}
                {data ? number(totals.bothReopened) : '—'}):{' '}
                <strong>{data ? number(totals.manualReopened) : '—'}</strong>
              </span>
            </div>
            <div className={styles.cards}>
              {metrics.map((metric, idx) => (
                <motion.article
                  key={metric.id}
                  className={`${styles.metric} ${metric.primary ? styles.metricPrimary : ''} ${styles['tone_' + metric.tone] || ''}`}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.34, delay: idx * 0.05 }}
                >
                  <div className={styles.metricHead}>
                    <div className={styles.metricTitleWrap}>
                      <h2>{metric.label}</h2>
                      <button
                        type="button"
                        className={styles.infoBtn}
                        aria-label={`Explain ${metric.label}`}
                        title={metric.tooltip}
                        onClick={() => setOpenTooltip((cur) => (cur === metric.id ? null : metric.id))}
                      >
                        <Info size={12} />
                      </button>
                    </div>
                    <span className={styles.icon}>
                      <metric.icon size={16} />
                    </span>
                  </div>
                  {loading ? (
                    <span className={styles.skeleton} />
                  ) : (
                    <p className={styles.metricValue}>{data ? number(metric.value) : '—'}</p>
                  )}
                  <p className={styles.metricNote}>
                    {'notePct' in metric && metric.notePct ? (
                      <>
                        <span className={styles.pctRed}>{metric.notePct}</span>
                        {metric.noteRest}
                      </>
                    ) : (
                      metric.note
                    )}
                  </p>
                  {metric.id === 'totalReverified' && !loading && data && (
                    <div className={styles.reverifySplit} aria-label="Cold Reverify Done breakdown">
                      <div className={styles.reverifySplitRow}>
                        <span>
                          <i className={styles.splitDot} style={{ background: '#10b981' }} />
                          Reopen (Manual {number(actualManualReopened)} · AI {number(totals.bothReopened)})
                        </span>
                        <strong>{number(totals.manualReopened)}</strong>
                      </div>
                      <div className={styles.reverifySplitRow}>
                        <span>
                          <i className={styles.splitDot} style={{ background: '#3b82f6' }} />
                          Cold
                        </span>
                        <strong>{number(confirmedColdTotal)}</strong>
                      </div>
                      <div className={styles.reverifySplitRow}>
                        <span>
                          <i className={styles.splitDot} style={{ background: '#0d9488' }} />
                          Reopen to Other
                        </span>
                        <strong>{number(totals.manualReassign)}</strong>
                      </div>
                      <div className={styles.reverifySplitRow}>
                        <span>
                          <i className={styles.splitDot} style={{ background: '#d97706' }} />
                          Reopen and Escalate To Abhilash Sir
                        </span>
                        <strong>{number(totals.manualEscalated)}</strong>
                      </div>
                    </div>
                  )}
                  {metric.id === 'pendingReverify' && !loading && data && (
                    <div className={styles.reverifySplit} aria-label="Pending to Reverify doer breakdown">
                      {pendingDoers.length > 0 ? (
                        pendingDoers.slice(0, 6).map((d) => (
                          <div className={styles.reverifySplitRow} key={`${d.doer}-${d.stage}`}>
                            <span>
                              <i
                                className={styles.splitDot}
                                style={{ background: d.stage === 'Executive' ? '#f59e0b' : '#ea580c' }}
                              />
                              {d.doer} <em className={styles.doerStageTag}>{d.stage === 'Executive' ? 'Exec' : 'Senior'}</em>
                            </span>
                            <strong>{number(Number(d.pending))}</strong>
                          </div>
                        ))
                      ) : (
                        <div className={styles.reverifySplitRow}>
                          <span>All reverifications completed</span>
                          <strong>0</strong>
                        </div>
                      )}
                    </div>
                  )}
                  {metric.id === 'reopenConversions' && !loading && data && (
                    <div className={styles.conversionAmountBox} aria-label="Converted revenue summary">
                      <div className={styles.conversionAmountRow}>
                        <span>Converted Amount</span>
                        <strong>{currency(conversionTotals.totalAmount)}</strong>
                      </div>
                      <div className={styles.conversionSubRow}>
                        <span>Orders matched (phone / email)</span>
                        <strong>{number(conversionTotals.convertedOrders)}</strong>
                      </div>
                    </div>
                  )}
                  {openTooltip === metric.id && (
                    <div className={styles.kpiTooltip} role="note">
                      {metric.tooltip}
                    </div>
                  )}
                </motion.article>
              ))}
            </div>
          </section>

          {/* Varun #3 & #4: Review Status Progress Bar + Dual Reopen Rate Comparison */}
          <div className={styles.rateGrid}>
            <motion.section
              className={styles.panel}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.36 }}
            >
              <div className={styles.panelHead}>
                <div>
                  <p className={styles.eyebrow}>Reverify status</p>
                  <h2>Cold Reverify Done vs. Pending to Reverify</h2>
                </div>
                <span className={styles.smallBadge}>
                  {data ? (
                    <>
                      <span className={styles.pctRed}>{reviewedPct.toFixed(1)}%</span> reverified
                    </>
                  ) : (
                    '—'
                  )}
                </span>
              </div>
              <div className={styles.progressBody}>
                <div className={styles.progressStats}>
                  <div className={styles.progressStatItem}>
                    <span className={styles.dotBadge} style={{ background: '#10b981' }} />
                    <div>
                      <span className={styles.progressLabel}>Cold Reverify Done</span>
                      <strong>
                        {data ? number(reviewedTotal) : '—'}{' '}
                        <small className={styles.pctRed}>({data ? `${reviewedPct.toFixed(1)}%` : '—'})</small>
                      </strong>
                    </div>
                  </div>
                  <div className={styles.progressStatItem}>
                    <span className={styles.dotBadge} style={{ background: '#f59e0b' }} />
                    <div>
                      <span className={styles.progressLabel}>Pending to Reverify</span>
                      <strong>
                        {data ? number(totals.pending) : '—'}{' '}
                        <small className={styles.pctRed}>({data ? `${pendingPct.toFixed(1)}%` : '—'})</small>
                      </strong>
                    </div>
                  </div>
                </div>
                <div className={styles.progressTrack} role="progressbar" aria-valuenow={reviewedPct} aria-valuemin={0} aria-valuemax={100}>
                  <motion.div
                    className={styles.progressReviewed}
                    initial={{ width: 0 }}
                    animate={{ width: `${data ? reviewedPct : 0}%` }}
                    transition={{ duration: 0.7, ease: 'easeOut' }}
                  />
                  <motion.div
                    className={styles.progressPending}
                    initial={{ width: 0 }}
                    animate={{ width: `${data ? pendingPct : 0}%` }}
                    transition={{ duration: 0.7, delay: 0.08, ease: 'easeOut' }}
                  />
                </div>
                <p className={styles.progressFootnote}>
                  <AlertTriangle size={12} /> Pending records are still awaiting verification and must{' '}
                  <strong>not</strong> be treated as zero leakage.
                </p>
              </div>
            </motion.section>

            <motion.section
              className={styles.panel}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.36, delay: 0.06 }}
            >
              <div className={styles.panelHead}>
                <div>
                  <p className={styles.eyebrow}>Reopen rate clarity</p>
                  <h2>Total vs. Reverified Reopen Rate</h2>
                </div>
                <span className={styles.smallBadge}>Why two rates?</span>
              </div>
              <div className={styles.dualRateBody}>
                <div className={styles.dualRateCards}>
                  <div className={styles.rateCard}>
                    <span className={styles.rateCardLabel}>Based on Total Reverify Records</span>
                    <strong>{data ? `${percent(totals.manualReopened, totals.cold)}%` : '—'}</strong>
                    <span className={styles.rateCardSub}>
                      {data ? `${number(totals.manualReopened)} / ${number(totals.cold)} total reverify records` : '—'}
                    </span>
                  </div>
                  <div className={`${styles.rateCard} ${styles.rateCardAccent}`}>
                    <span className={styles.rateCardLabel}>Based on Cold Reverify Done Only</span>
                    <strong>{data ? `${percent(totals.manualReopened, reviewedTotal)}%` : '—'}</strong>
                    <span className={styles.rateCardSub}>
                      {data ? `${number(totals.manualReopened)} / ${number(reviewedTotal)} completed reverifications` : '—'}
                    </span>
                  </div>
                </div>
                <p className={styles.progressFootnote}>
                  <Info size={12} /> Total-record rate includes pending cases (which can dilute the percentage).
                  Reverified-only rate shows the actual reopen rate among completed reverifications.
                </p>
              </div>
            </motion.section>
          </div>

          {/* Varun #5: Automated Management Insights */}
          <motion.section
            className={styles.insightsSection}
            aria-label="Management insights"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.38 }}
          >
            <div className={styles.insightsHeader}>
              <div className={styles.insightsTitle}>
                <Sparkles size={15} />
                <h2>Management Insights</h2>
              </div>
              <span className={styles.insightsTag}>Auto-generated from selected period</span>
            </div>
            <div className={styles.insightsGrid}>
              <div className={styles.insightCard}>
                <div className={styles.insightIcon} style={{ background: '#fff7ed', color: '#c2410c' }}>
                  <Building2 size={15} />
                </div>
                <div>
                  <span className={styles.insightLabel}>Most Pending to Reverify (Company)</span>
                  <strong>
                    {data && insights.topPendingCompany
                      ? `${insights.topPendingCompany.name} (${number(insights.topPendingCompany.pending)})`
                      : data
                        ? 'No pending reviews'
                        : '—'}
                  </strong>
                  <p>
                    {data && insights.topPendingCompany
                      ? `${insights.topPendingCompany.pendingPct}% of ${insights.topPendingCompany.name}'s review records are pending`
                      : 'All company reviews completed'}
                  </p>
                </div>
              </div>

              <div className={styles.insightCard}>
                <div className={styles.insightIcon} style={{ background: '#fefce8', color: '#a16207' }}>
                  <UserCheck size={15} />
                </div>
                <div>
                  <span className={styles.insightLabel}>Most Pending to Reverify (Marketing Doer)</span>
                  <strong>
                    {data && topPendingDoer
                      ? `${topPendingDoer.doer} (${number(Number(topPendingDoer.pending))})`
                      : data
                        ? 'No pending reverifications'
                        : '—'}
                  </strong>
                  <p>
                    {data && topPendingDoer ? (
                      <>
                        {topPendingDoer.stage} verifier ·{' '}
                        <span className={styles.pctRed}>
                          {percent(Number(topPendingDoer.pending), totals.pending)}%
                        </span>{' '}
                        of total pending queue
                      </>
                    ) : (
                      'All marketing reverification queues cleared'
                    )}
                  </p>
                </div>
              </div>

              <div className={styles.insightCard}>
                <div className={styles.insightIcon} style={{ background: '#ecfdf5', color: '#047857' }}>
                  <CheckCheck size={15} />
                </div>
                <div>
                  <span className={styles.insightLabel}>Top Confirmed Reopen Source</span>
                  <strong>
                    {data && insights.topReopenSource
                      ? `${insights.topReopenSource.name} (${number(insights.topReopenSource.manualReopened)})`
                      : data
                        ? 'No confirmed reopens'
                        : '—'}
                  </strong>
                  <p>
                    {data && insights.topReopenSource
                      ? `${insights.topReopenSource.reopenPct}% confirmed reopen rate across ${number(insights.topReopenSource.total)} records`
                      : 'No confirmed manual reopens in period'}
                  </p>
                </div>
              </div>

              <div className={`${styles.insightCard} ${styles.insightCardFocus}`}>
                <div className={styles.insightIcon} style={{ background: '#eef2ff', color: '#4338ca' }}>
                  <Lightbulb size={15} />
                </div>
                <div>
                  <span className={styles.insightLabel}>Where Management Attention Is Needed</span>
                  <p className={styles.insightActionText}>{data ? attentionMessage : 'Loading insights…'}</p>
                </div>
              </div>
            </div>
          </motion.section>

          {/* Pie Chart & Leakage Funnel (User's direct request) */}
          <div className={styles.visualGrid}>
            <OutcomePieChart totals={totals} loading={loading} hasData={Boolean(data)} />
            <LeakageFunnelChart
              totals={totals}
              conversionTotals={conversionTotals}
              loading={loading}
              hasData={Boolean(data)}
            />
          </div>

          {/* Where Reopens Are Concentrated (Enhanced Color-Coded Bars) + Decision Breakdown */}
          <div className={styles.mainGrid}>
            <OwnerConcentrationPanel
              owners={owners}
              conversions={conversions}
              loading={loading}
              hasData={Boolean(data)}
            />
            <section className={styles.panel}>
              <div className={styles.panelHead}>
                <div>
                  <p className={styles.eyebrow}>Decision breakdown</p>
                  <h2>Keep the outcomes distinct</h2>
                </div>
                <Bot size={18} color="#729681" />
              </div>
              <div className={styles.reviewBody}>
                <div className={styles.flow}>
                  <div className={styles.flowCard}>
                    <span>Manual reassignment</span>
                    <strong>{data ? number(totals.manualReassign) : '—'}</strong>
                    <span>Reopen to another owner</span>
                  </div>
                  <div className={styles.flowCard}>
                    <span>Manual escalation</span>
                    <strong>{data ? number(totals.manualEscalated) : '—'}</strong>
                    <span>Senior escalation decision</span>
                  </div>
                </div>
                <div className={styles.reviewLine}>
                  <span>Records with reopen signal (AI or manual)</span>
                  <strong>{data ? number(totals.reopened) : '—'}</strong>
                </div>
                <div className={styles.reviewLine}>
                  <span>AI reassign / escalate recommendations</span>
                  <strong>{data ? `${number(totals.aiReassign)} / ${number(totals.aiEscalated)}` : '—'}</strong>
                </div>
                <div className={styles.reviewLine}>
                  <span>AI reopen later confirmed cold</span>
                  <strong>{data ? number(totals.aiRejected) : '—'}</strong>
                </div>
                <div className={styles.reviewLine}>
                  <span>Both AI and manual ordinary reopen</span>
                  <strong>{data ? number(totals.bothReopened) : '—'}</strong>
                </div>
                <div className={styles.note}>
                  A recommendation is not a recovered sale. Conversion and revenue remain unavailable until the
                  lead-to-booking link is verified.
                </div>
              </div>
            </section>
          </div>

          {/* Reason-Wise Breakdown Section (User's direct request) */}
          <div style={{ marginBottom: 20 }}>
            <ReasonWisePanel
              reasons={reasons}
              totalRecords={totals.cold}
              loading={loading}
              hasData={Boolean(data)}
            />
          </div>

          {/* Performance Detail Table (Abhijeet Issue 1 + Varun #6, #7, #8, #9) */}
          <section className={styles.panel}>
            <div className={styles.panelHead}>
              <div>
                <p className={styles.eyebrow}>Performance detail</p>
                <h2>Explore the reverify records</h2>
              </div>
              <span className={styles.smallBadge}>
                {data ? number(activeCount) : '—'} {isGroupedSourceView ? 'categories' : 'groups'}
              </span>
            </div>

            <div className={styles.tableTools}>
              <div className={styles.tabCluster}>
                <div className={styles.tabs} role="group" aria-label="Group results by">
                  {(['source', 'owner', 'company'] as const).map((tab) => (
                    <button
                      key={tab}
                      aria-pressed={dimension === tab}
                      className={dimension === tab ? styles.active : ''}
                      onClick={() => {
                        setDimension(tab)
                        setSearch('')
                        setPage(1)
                      }}
                    >
                      {tab === 'source' ? 'By source' : tab === 'owner' ? 'By sales person' : 'By company'}
                    </button>
                  ))}
                </div>

                {dimension === 'source' && (
                  <div className={styles.subTabs} role="group" aria-label="Source display mode">
                    <button
                      type="button"
                      className={sourceViewMode === 'grouped' ? styles.subTabActive : ''}
                      onClick={() => {
                        setSourceViewMode('grouped')
                        setPage(1)
                      }}
                    >
                      Grouped categories
                    </button>
                    <button
                      type="button"
                      className={sourceViewMode === 'detailed' ? styles.subTabActive : ''}
                      onClick={() => {
                        setSourceViewMode('detailed')
                        setPage(1)
                      }}
                    >
                      All campaigns
                    </button>
                  </div>
                )}
              </div>

              <label className={styles.search}>
                <span className="sr-only">Search breakdown only</span>
                <Search size={14} />
                <input
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value)
                    setPage(1)
                  }}
                  placeholder={
                    isGroupedSourceView
                      ? 'Search category or campaign'
                      : `Search ${dimension} or company`
                  }
                />
              </label>
            </div>

            {/* Desktop Table */}
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">
                      <button type="button" className={styles.sortBtn} onClick={() => toggleSort('name')}>
                        {isGroupedSourceView ? 'Source category' : dimension}
                        <ArrowUpDown size={11} />
                      </button>
                    </th>
                    <th scope="col">
                      <button type="button" className={styles.sortBtnRight} onClick={() => toggleSort('cold')}>
                        Total Reverify <ArrowUpDown size={11} />
                      </button>
                    </th>
                    <th scope="col">
                      <button type="button" className={styles.sortBtnRight} onClick={() => toggleSort('reviewed')}>
                        Reverify Done <ArrowUpDown size={11} />
                      </button>
                    </th>
                    <th scope="col">
                      <button
                        type="button"
                        className={styles.sortBtnRight}
                        onClick={() => toggleSort('manualReopened')}
                      >
                        Confirmed Reopen <ArrowUpDown size={11} />
                      </button>
                    </th>
                    <th scope="col">
                      <button type="button" className={styles.sortBtnRight} onClick={() => toggleSort('aiReopened')}>
                        AI signals <ArrowUpDown size={11} />
                      </button>
                    </th>
                    <th scope="col">
                      <button type="button" className={styles.sortBtnRight} onClick={() => toggleSort('pending')}>
                        Pending to Reverify <ArrowUpDown size={11} />
                      </button>
                    </th>
                    <th scope="col">
                      <button type="button" className={styles.sortBtnRight} onClick={() => toggleSort('reopenRate')}>
                        Confirmed Reopen % <ArrowUpDown size={11} />
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {isGroupedSourceView
                    ? visibleSourceCategories.map((cat) => {
                        const expanded = Boolean(expandedCategories[cat.key])
                        return (
                          <Fragment key={cat.key}>
                            <tr
                              className={styles.expandableRow}
                              onClick={() =>
                                setExpandedCategories((prev) => ({ ...prev, [cat.key]: !prev[cat.key] }))
                              }
                            >
                              <td>
                                <div className={styles.categoryCell}>
                                  <span className={`${styles.chevron} ${expanded ? styles.chevronOpen : ''}`}>
                                    <ChevronDown size={14} />
                                  </span>
                                  <div>
                                    <div className={styles.tableName}>{cat.category}</div>
                                    <span className={styles.company}>
                                      {cat.campaignCount} campaign{cat.campaignCount === 1 ? '' : 's'} · click to
                                      drill down
                                    </span>
                                  </div>
                                </div>
                              </td>
                              <td>{number(cat.cold)}</td>
                              <td className={styles.pctRed}>{number(cat.reviewed)}</td>
                              <td>
                                <span className={styles.valuePill}>{number(cat.manualReopened)}</span>
                              </td>
                              <td>{number(cat.aiReopened)}</td>
                              <td>{number(cat.pending)}</td>
                              <td>
                                <span className={styles.pctBadgeRed}>{percent(cat.manualReopened, cat.cold)}%</span>
                              </td>
                            </tr>
                            {expanded &&
                              cat.campaigns.map((camp) => (
                                <tr key={camp.key} className={styles.drillRow}>
                                  <td>
                                    <div className={styles.drillIndent}>
                                      <div className={styles.tableName}>{camp.name}</div>
                                      <span className={styles.company}>{camp.company}</span>
                                    </div>
                                  </td>
                                  <td>{number(camp.cold)}</td>
                                  <td className={styles.pctRed}>{number(camp.reviewed)}</td>
                                  <td>
                                    <span className={styles.valuePillSoft}>{number(camp.manualReopened)}</span>
                                  </td>
                                  <td>{number(camp.aiReopened)}</td>
                                  <td>{number(camp.pending)}</td>
                                  <td>
                                    <span className={styles.pctRed}>{percent(camp.manualReopened, camp.cold)}%</span>
                                  </td>
                                </tr>
                              ))}
                          </Fragment>
                        )
                      })
                    : visibleRows.map((row) => {
                        const isMissingCompany = dimension === 'company' && row.name === 'Unattributed'
                        return (
                          <tr key={row.key} className={isMissingCompany ? styles.missingRow : ''}>
                            <td>
                              <div className={styles.tableName}>
                                {row.name}
                                {isMissingCompany && (
                                  <span className={styles.missingBadge}>Missing company</span>
                                )}
                              </div>
                              {dimension !== 'company' && <span className={styles.company}>{row.company}</span>}
                            </td>
                            <td>{number(row.cold)}</td>
                            <td className={styles.pctRed}>{number(row.reviewed)}</td>
                            <td>
                              <span className={styles.valuePill}>{number(row.manualReopened)}</span>
                            </td>
                            <td>{number(row.aiReopened)}</td>
                            <td>{number(row.pending)}</td>
                            <td>
                              <span className={styles.pctBadgeRed}>{percent(row.manualReopened, row.cold)}%</span>
                            </td>
                          </tr>
                        )
                      })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className={styles.mobileList}>
              {isGroupedSourceView
                ? visibleSourceCategories.map((cat) => (
                    <article className={styles.mobileRow} key={cat.key}>
                      <div className={styles.mobileTitle}>
                        <div>
                          <div className={styles.tableName}>{cat.category}</div>
                          <span className={styles.company}>{cat.campaignCount} campaigns</span>
                        </div>
                        <span className={styles.pctBadgeRed}>{percent(cat.manualReopened, cat.cold)}%</span>
                      </div>
                      <div className={styles.mobileStats}>
                        <div>
                          <span>TOTAL REVERIFY</span>
                          <strong>{number(cat.cold)}</strong>
                        </div>
                        <div>
                          <span>REVERIFY DONE</span>
                          <strong className={styles.pctRed}>{number(cat.reviewed)}</strong>
                        </div>
                        <div>
                          <span>CONFIRMED REOPEN</span>
                          <strong>{number(cat.manualReopened)}</strong>
                        </div>
                        <div>
                          <span>PENDING TO REVERIFY</span>
                          <strong>{number(cat.pending)}</strong>
                        </div>
                      </div>
                    </article>
                  ))
                : visibleRows.map((row) => (
                    <article className={styles.mobileRow} key={row.key}>
                      <div className={styles.mobileTitle}>
                        <div>
                          <div className={styles.tableName}>{row.name}</div>
                          <span className={styles.company}>{row.company}</span>
                        </div>
                        <span className={styles.pctBadgeRed}>{percent(row.manualReopened, row.cold)}%</span>
                      </div>
                      <div className={styles.mobileStats}>
                        <div>
                          <span>TOTAL REVERIFY</span>
                          <strong>{number(row.cold)}</strong>
                        </div>
                        <div>
                          <span>REVERIFY DONE</span>
                          <strong className={styles.pctRed}>{number(row.reviewed)}</strong>
                        </div>
                        <div>
                          <span>CONFIRMED REOPEN</span>
                          <strong>{number(row.manualReopened)}</strong>
                        </div>
                        <div>
                          <span>PENDING TO REVERIFY</span>
                          <strong>{number(row.pending)}</strong>
                        </div>
                      </div>
                    </article>
                  ))}
            </div>

            {!activeCount && (
              <div className={styles.empty}>
                <strong>{loading ? 'Loading records' : error ? 'Report unavailable' : 'No matching records'}</strong>
                {search
                  ? 'Clear the search or choose another grouping.'
                  : 'Choose another period or workflow to explore more records.'}
              </div>
            )}

            <div className={styles.pager}>
              <span>
                {activeCount
                  ? `${(currentPage - 1) * pageSize + 1}–${Math.min(currentPage * pageSize, activeCount)} of ${number(activeCount)} ${isGroupedSourceView ? 'categories' : 'groups'}`
                  : '0 groups'}{' '}
                · Search applies to this section only
              </span>
              <div className={styles.pageButtons}>
                <button
                  disabled={currentPage === 1}
                  aria-label="Previous page"
                  onClick={() => setPage(currentPage - 1)}
                >
                  <ChevronLeft size={14} />
                </button>
                <span>
                  {currentPage} / {totalPages}
                </span>
                <button
                  disabled={currentPage === totalPages}
                  aria-label="Next page"
                  onClick={() => setPage(currentPage + 1)}
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>
          </section>

          {/* Bottom Grid: Data Completeness & Connected Source */}
          <div className={styles.bottomGrid}>
            <section className={styles.panel}>
              <div className={styles.panelHead}>
                <div>
                  <p className={styles.eyebrow}>Data completeness</p>
                  <h2>What the numbers can tell us</h2>
                </div>
                <ShieldCheck size={18} color="#729681" />
              </div>
              <div className={styles.quality}>
                <div className={styles.qualityGrid}>
                  {[
                    ['Missing company', totals.missingCompany],
                    ['Missing owner', totals.missingOwner],
                    ['Missing source', totals.missingSource],
                    ['Missing / invalid attempts', totals.missingAttempts],
                  ].map(([label, value]) => (
                    <div className={styles.qualityItem} key={label}>
                      <span>{label}</span>
                      <strong>{data ? number(Number(value)) : '—'}</strong>
                    </div>
                  ))}
                </div>
                <p>
                  <strong>{data ? number(totals.lowAttempts) : '—'}</strong> flagged records have fewer than 3
                  recorded call attempts. Unknown attempts are excluded; this is a follow-up signal, not proof of
                  premature closure.
                </p>
                <p>
                  {data
                    ? `${number(repeatedLeadIds)} additional records share a lead ID; ${number(overlap)} additional records share a review ID. `
                    : ''}
                  Totals count records, not unique leads. Repeated identifiers require reconciliation before treating
                  these as unique opportunities.
                </p>
              </div>
            </section>

            <section className={styles.panel}>
              <div className={styles.panelHead}>
                <div>
                  <p className={styles.eyebrow}>Connected source</p>
                  <h2>Live data, clear definitions</h2>
                </div>
                <Database size={18} color="#729681" />
              </div>
              <div className={styles.quality}>
                <div className={styles.qualityGrid}>
                  <div className={styles.qualityItem}>
                    <span>Current records</span>
                    <strong>
                      {data
                        ? number(rows.filter((r) => r.origin === 'Current').reduce((n, r) => n + Number(r.cold), 0))
                        : '—'}
                    </strong>
                  </div>
                  <div className={styles.qualityItem}>
                    <span>Archived records</span>
                    <strong>
                      {data
                        ? number(rows.filter((r) => r.origin === 'Archive').reduce((n, r) => n + Number(r.cold), 0))
                        : '—'}
                    </strong>
                  </div>
                </div>
              </div>
              <details className={styles.details}>
                <summary>Database, tables &amp; counting rules</summary>
                {data && (
                  <>
                    <p>MySQL · Read only</p>
                    <code>{data.provenance.database}</code>
                    {data.provenance.tables.map((table) => (
                      <code key={table}>{table}</code>
                    ))}
                  </>
                )}
                <p>
                  Dates use review generation in IST. Manual confirmed reopens require a completed senior “Reopen”
                  decision; current reviews also require the executive step. Archived records follow the completed
                  archive workflow.
                </p>
                <p>
                  AI workflow contains recognized current AI categories. Other current records and archives are manual
                  workflow. Reassignments and escalations are counted separately. “Records with reopen signal” is the
                  union of AI and manual ordinary reopens, including AI recommendations later rejected by manual
                  review.
                </p>
              </details>
            </section>
          </div>

          <footer className={styles.foot}>
            <span>Kairali Group · Sales quality intelligence</span>
            <span>Counts reconcile within the selected period. Conversion attribution is pending.</span>
          </footer>
        </div>
      </div>
    </MotionConfig>
  )
}
