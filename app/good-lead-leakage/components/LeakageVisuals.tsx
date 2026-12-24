'use client'

import { useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts'
import { Filter, Info, ListChecks, PieChart as PieIcon, TrendingDown, Users } from 'lucide-react'
import type { LeakageConversionRow, LeakageReasonRow } from '@/lib/good-lead-leakage'
import { percent, type Breakdown, type Metrics } from '@/lib/good-lead-leakage-view'
import styles from '../dashboard.module.css'

const fmt = (n: number) => Number(n || 0).toLocaleString('en-IN')
const inr = (n: number) => '₹' + Math.round(Number(n || 0)).toLocaleString('en-IN')

export function OutcomePieChart({
  totals,
  loading,
  hasData,
}: {
  totals: Metrics
  loading: boolean
  hasData: boolean
}) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null)

  const segments = useMemo(() => {
    const reviewed = Math.max(0, totals.cold - totals.pending)
    const manualOther = totals.manualReassign + totals.manualEscalated
    const confirmedCold = Math.max(0, reviewed - totals.manualReopened - manualOther)
    return [
      {
        name: 'Confirmed Manual Reopen',
        value: totals.manualReopened,
        color: '#10b981',
        bg: '#ecfdf5',
        desc: 'Senior-confirmed good leads reopened',
      },
      {
        name: 'Reassigned / Escalated',
        value: manualOther,
        color: '#0d9488',
        bg: '#f0fdfa',
        desc: 'Manual reassignment or escalation decisions',
      },
      {
        name: 'Reverified & Confirmed Cold',
        value: confirmedCold,
        color: '#3b82f6',
        bg: '#eff6ff',
        desc: 'Completed reverifications that stayed cold',
      },
      {
        name: 'Pending to Reverify',
        value: totals.pending,
        color: '#f59e0b',
        bg: '#fffbeb',
        desc: 'Awaiting executive or senior reverification (not zero leakage)',
      },
    ]
  }, [totals])

  const nonZero = segments.filter((s) => s.value > 0)

  return (
    <motion.section
      className={styles.panel}
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: 'easeOut' }}
    >
      <div className={styles.panelHead}>
        <div>
          <p className={styles.eyebrow}>Outcome distribution</p>
          <h2>Reverify Outcome Pie Chart</h2>
        </div>
        <span className={styles.smallBadge}>
          <PieIcon size={12} /> Interactive breakdown
        </span>
      </div>

      {loading ? (
        <div className={styles.chartSkeletonWrap}>
          <div className={styles.pieSkeleton} />
          <div className={styles.legendSkeleton}>
            <span className={styles.skeleton} />
            <span className={styles.skeleton} />
            <span className={styles.skeleton} />
          </div>
        </div>
      ) : !hasData || totals.cold === 0 ? (
        <div className={styles.empty}>
          <strong>No outcome data in this period</strong>
          Adjust filters or date range to inspect the distribution.
        </div>
      ) : (
        <div className={styles.pieLayout}>
          <div className={styles.pieWrap} aria-label="Review outcome pie chart">
            <ResponsiveContainer width="100%" height={235}>
              <PieChart>
                <Pie
                  data={nonZero}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={62}
                  outerRadius={94}
                  paddingAngle={2.5}
                  cornerRadius={5}
                  isAnimationActive
                  animationDuration={800}
                  onMouseEnter={(_, idx) => setActiveIndex(idx)}
                  onMouseLeave={() => setActiveIndex(null)}
                >
                  {nonZero.map((entry, idx) => (
                    <Cell
                      key={entry.name}
                      fill={entry.color}
                      stroke="#ffffff"
                      strokeWidth={activeIndex === idx ? 3 : 1.5}
                      style={{
                        filter:
                          activeIndex === idx ? 'drop-shadow(0 4px 10px rgba(15, 23, 42, 0.16))' : 'none',
                        transition: 'all 200ms ease',
                        cursor: 'pointer',
                      }}
                    />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(value: unknown, name: unknown) => [
                    `${fmt(Number(value))} (${percent(Number(value), totals.cold)}%)`,
                    String(name),
                  ]}
                  contentStyle={{
                    borderRadius: '10px',
                    border: '1px solid #d9e6df',
                    boxShadow: '0 8px 24px rgba(16, 44, 34, 0.12)',
                    fontSize: '12px',
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
            <div className={styles.pieCenter}>
              <strong>{fmt(totals.cold)}</strong>
              <span>Total records</span>
            </div>
          </div>

          <div className={styles.pieLegend}>
            {segments.map((seg) => (
              <div key={seg.name} className={styles.pieLegendItem} style={{ background: seg.bg }}>
                <div className={styles.pieLegendLeft}>
                  <span className={styles.pieDot} style={{ background: seg.color }} />
                  <div>
                    <div className={styles.pieLegendTitle}>{seg.name}</div>
                    <div className={styles.pieLegendSub}>{seg.desc}</div>
                  </div>
                </div>
                <div className={styles.pieLegendRight}>
                  <strong>{fmt(seg.value)}</strong>
                  <span>{percent(seg.value, totals.cold)}%</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </motion.section>
  )
}

export function LeakageFunnelChart({
  totals,
  conversionTotals,
  loading,
  hasData,
}: {
  totals: Metrics
  conversionTotals: { convertedLeads: number; convertedOrders: number; totalAmount: number }
  loading: boolean
  hasData: boolean
}) {
  const reviewed = Math.max(0, totals.cold - totals.pending)

  const stages = [
    {
      label: 'Total Reverify Records',
      sub: 'Cold Reverify Done + Pending to Reverify',
      count: totals.cold,
      pctOfTotal: '100.0',
      extra: 'Base volume',
      widthPct: 100,
      gradient: 'linear-gradient(90deg, #1e4b3d 0%, #2d6a54 100%)',
      badgeBg: '#e7f2ec',
      badgeColor: '#1b4739',
      pendingConversion: false,
    },
    {
      label: 'Cold Reverify Done',
      sub: 'Executive & senior reverification completed',
      count: reviewed,
      pctOfTotal: percent(reviewed, totals.cold),
      extra: `${percent(totals.pending, totals.cold)}% pending to reverify`,
      widthPct: totals.cold > 0 ? Math.max(18, (reviewed / totals.cold) * 100) : 18,
      gradient: 'linear-gradient(90deg, #2563eb 0%, #3b82f6 100%)',
      badgeBg: '#eff6ff',
      badgeColor: '#1d4ed8',
      pendingConversion: false,
    },
    {
      label: 'Reopen Signal (AI or Manual)',
      sub: 'Any potential leakage signal (overlap counted once)',
      count: totals.reopened,
      pctOfTotal: percent(totals.reopened, totals.cold),
      extra: `${percent(totals.reopened, reviewed)}% of reverified`,
      widthPct: totals.cold > 0 ? Math.max(16, (totals.reopened / totals.cold) * 100) : 16,
      gradient: 'linear-gradient(90deg, #6366f1 0%, #818cf8 100%)',
      badgeBg: '#eef2ff',
      badgeColor: '#4338ca',
      pendingConversion: false,
    },
    {
      label: 'Confirmed Manual Reopens',
      sub: 'Senior-approved reopen decisions',
      count: totals.manualReopened,
      pctOfTotal: percent(totals.manualReopened, totals.cold),
      extra: `${percent(totals.manualReopened, reviewed)}% of reverified`,
      widthPct: totals.cold > 0 ? Math.max(14, (totals.manualReopened / totals.cold) * 100) : 14,
      gradient: 'linear-gradient(90deg, #059669 0%, #10b981 100%)',
      badgeBg: '#ecfdf5',
      badgeColor: '#047857',
      pendingConversion: false,
    },
    {
      label: 'Converted from Reopen',
      sub: `Matched by phone/email in conversion table · ${inr(conversionTotals.totalAmount)} (${fmt(conversionTotals.convertedOrders)} orders)`,
      count: conversionTotals.convertedLeads,
      pctOfTotal: percent(conversionTotals.convertedLeads, totals.reopened),
      extra: `${inr(conversionTotals.totalAmount)} revenue`,
      widthPct:
        totals.cold > 0
          ? Math.max(12, (conversionTotals.convertedLeads / Math.max(1, totals.cold)) * 100)
          : 12,
      gradient: 'linear-gradient(90deg, #d97706 0%, #f59e0b 100%)',
      badgeBg: '#fef2f2',
      badgeColor: '#dc2626',
      pendingConversion: false,
      pctSuffix: 'of reopened',
    },
  ]

  return (
    <motion.section
      className={styles.panel}
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, delay: 0.06, ease: 'easeOut' }}
    >
      <div className={styles.panelHead}>
        <div>
          <p className={styles.eyebrow}>Stage progression</p>
          <h2>Good Lead Leakage Funnel</h2>
        </div>
        <span className={styles.smallBadge}>
          <TrendingDown size={12} /> Cold → Reopen → Converted
        </span>
      </div>

      {loading ? (
        <div className={styles.funnelBody}>
          {[100, 82, 54, 34, 24].map((w, i) => (
            <div key={i} className={styles.funnelSkeleton} style={{ width: `${w}%` }} />
          ))}
        </div>
      ) : !hasData || totals.cold === 0 ? (
        <div className={styles.empty}>
          <strong>No funnel records in this period</strong>
          Select a wider date range or another company.
        </div>
      ) : (
        <div className={styles.funnelBody}>
          {stages.map((stage, idx) => (
            <motion.div
              key={stage.label}
              className={styles.funnelRow}
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.32, delay: idx * 0.07 }}
            >
              <div className={styles.funnelMeta}>
                <div>
                  <span className={styles.funnelStepNum}>{idx + 1}</span>
                  <strong className={styles.funnelLabel}>{stage.label}</strong>
                  <span className={styles.funnelSub}>{stage.sub}</span>
                </div>
                <div className={styles.funnelNumbers}>
                  {stage.pendingConversion ? (
                    <span
                      className={styles.funnelBadge}
                      style={{ background: stage.badgeBg, color: stage.badgeColor }}
                    >
                      Pending verification · —%
                    </span>
                  ) : (
                    <>
                      <strong>{fmt(stage.count ?? 0)}</strong>
                      <span
                        className={styles.funnelBadge}
                        style={{ background: '#fef2f2', color: '#dc2626', border: '1px solid #fecaca' }}
                      >
                        {stage.pctOfTotal}% {'pctSuffix' in stage && stage.pctSuffix ? stage.pctSuffix : 'of total'}
                      </span>
                    </>
                  )}
                </div>
              </div>
              <div className={styles.funnelTrack}>
                <motion.div
                  className={`${styles.funnelBar} ${stage.pendingConversion ? styles.funnelBarPending : ''}`}
                  style={{ background: stage.gradient }}
                  initial={{ width: 0 }}
                  animate={{ width: `${Math.min(100, stage.widthPct)}%` }}
                  transition={{ duration: 0.65, delay: 0.1 + idx * 0.08, ease: 'easeOut' }}
                />
                <span className={styles.funnelExtra}>{stage.extra}</span>
              </div>
            </motion.div>
          ))}
          <div className={styles.note} style={{ marginTop: 10 }}>
            <Info size={13} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>
              Conversions are matched via normalized 10-digit phone or external email in{' '}
              <code>conversion_updates_employeewise</code> with booking date on or after the reopen date (excluding
              cancelled, no-show, complimentary, voucher &amp; sample orders).
            </span>
          </div>
        </div>
      )}
    </motion.section>
  )
}

export function OwnerConcentrationPanel({
  owners,
  conversions,
  loading,
  hasData,
}: {
  owners: Breakdown[]
  conversions: LeakageConversionRow[]
  loading: boolean
  hasData: boolean
}) {
  const maxCold = useMemo(() => Math.max(1, ...owners.map((o) => o.cold)), [owners])
  const convByOwner = useMemo(() => {
    const map = new Map<string, { convertedLeads: number; convertedOrders: number; totalAmount: number }>()
    for (const c of conversions) {
      const key = `${c.company}::${c.owner}`
      const cur = map.get(key) || { convertedLeads: 0, convertedOrders: 0, totalAmount: 0 }
      map.set(key, {
        convertedLeads: cur.convertedLeads + Number(c.convertedLeads || 0),
        convertedOrders: cur.convertedOrders + Number(c.convertedOrders || 0),
        totalAmount: cur.totalAmount + Number(c.totalAmount || 0),
      })
    }
    return map
  }, [conversions])

  return (
    <motion.section
      className={styles.panel}
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.42, ease: 'easeOut' }}
    >
      <div className={styles.panelHead}>
        <div>
          <p className={styles.eyebrow}>Sales person overview (marked cold by)</p>
          <h2>Where reopens are concentrated</h2>
        </div>
        <span className={styles.smallBadge}>
          <Users size={12} /> Top 6 Sales Persons · Confirmed Reopen first
        </span>
      </div>

      <div className={styles.ownerLegendBar}>
        <span className={styles.legendChip}>
          <i style={{ background: '#3b82f6' }} /> Cold Marked (Reverify Records)
        </span>
        <span className={styles.legendChip}>
          <i style={{ background: '#10b981' }} /> Confirmed Reopen (% of Cold)
        </span>
        <span className={styles.legendChip}>
          <i style={{ background: '#f59e0b' }} /> Converted from Reopen (Phone/Email Match)
        </span>
      </div>

      <div className={styles.ownerList}>
        {owners.map((owner, index) => {
          const reopenPctOfCold = Number(percent(owner.manualReopened, owner.cold))
          const reopenPctOfReviewed = percent(owner.manualReopened, owner.reviewed)
          const coldWidthPct = Math.max(16, (owner.cold / maxCold) * 100)
          const reopenBarInnerPct = owner.cold > 0 ? Math.min(100, (owner.manualReopened / owner.cold) * 100) : 0
          const ownerConv = convByOwner.get(`${owner.company}::${owner.name}`) || {
            convertedLeads: 0,
            convertedOrders: 0,
            totalAmount: 0,
          }
          const convPctOfReopened = percent(ownerConv.convertedLeads, Math.max(owner.reopened, owner.manualReopened))

          return (
            <motion.div
              className={styles.ownerEnhanced}
              key={owner.key}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, delay: index * 0.05 }}
            >
              <div className={styles.ownerTopRow}>
                <div className={styles.ownerIdentity}>
                  <span className={styles.rank}>{String(index + 1).padStart(2, '0')}</span>
                  <div>
                    <div className={styles.ownerName}>{owner.name}</div>
                    <div className={styles.sub}>
                      {owner.company} · Reverify Done {fmt(owner.reviewed)} · Pending to Reverify {fmt(owner.pending)} · AI signals{' '}
                      {fmt(owner.aiReopened)}
                    </div>
                  </div>
                </div>
                <div className={styles.ownerPills}>
                  <span className={styles.pillCold} title="Total cold review records for this owner">
                    Cold: <strong>{fmt(owner.cold)}</strong> <small className={styles.pctRed}>(100%)</small>
                  </span>
                  <span
                    className={styles.pillReopen}
                    title={`${reopenPctOfCold.toFixed(1)}% of total cold records (${reopenPctOfReviewed}% of reviewed)`}
                  >
                    Reopened: <strong>{fmt(owner.manualReopened)}</strong>{' '}
                    <small className={styles.pctRed}>({reopenPctOfCold.toFixed(1)}%)</small>
                  </span>
                  <span
                    className={styles.pillConverted}
                    title={`Matched by phone/email after reopen: ${fmt(ownerConv.convertedLeads)} leads, ${fmt(ownerConv.convertedOrders)} orders, ${inr(ownerConv.totalAmount)}`}
                  >
                    Converted: <strong>{fmt(ownerConv.convertedLeads)}</strong>{' '}
                    <small className={styles.pctRed}>({convPctOfReopened}%)</small>
                    {ownerConv.totalAmount > 0 ? ` · ${inr(ownerConv.totalAmount)}` : ''}
                  </span>
                </div>
              </div>

              <div className={styles.ownerBarSection}>
                <div className={styles.ownerBarOuter} title={`Cold review records: ${fmt(owner.cold)}`}>
                  <motion.div
                    className={styles.ownerBarCold}
                    initial={{ width: 0 }}
                    animate={{ width: `${coldWidthPct}%` }}
                    transition={{ duration: 0.6, delay: 0.08 + index * 0.05, ease: 'easeOut' }}
                  >
                    <motion.div
                      className={styles.ownerBarReopen}
                      initial={{ width: 0 }}
                      animate={{ width: `${reopenBarInnerPct}%` }}
                      transition={{ duration: 0.7, delay: 0.16 + index * 0.05, ease: 'easeOut' }}
                    />
                  </motion.div>
                </div>
                <div className={styles.ownerBarCaption}>
                  <span>
                    Reopen rate: <strong className={styles.pctRed}>{reopenPctOfCold.toFixed(1)}%</strong> of cold ·{' '}
                    <strong className={styles.pctRed}>{reopenPctOfReviewed}%</strong> of reverified
                  </span>
                  <span>
                    Converted from reopen: <strong>{fmt(ownerConv.convertedLeads)}</strong> (
                    <strong className={styles.pctRed}>{convPctOfReopened}%</strong>)
                    {ownerConv.totalAmount > 0 ? ` · ${inr(ownerConv.totalAmount)}` : ''}
                  </span>
                </div>
              </div>
            </motion.div>
          )
        })}

        {!owners.length && (
          <div className={styles.empty}>
            <strong>
              {loading
                ? 'Loading owner overview'
                : hasData
                  ? 'No reopen signals in this period'
                  : 'Owner overview unavailable'}
            </strong>
            {hasData ? 'Try another date range or company.' : 'The overview appears when the report loads.'}
          </div>
        )}
      </div>
    </motion.section>
  )
}

export function ReasonWisePanel({
  reasons,
  totalRecords,
  loading,
  hasData,
}: {
  reasons: LeakageReasonRow[]
  totalRecords: number
  loading: boolean
  hasData: boolean
}) {
  const [hideGeneric, setHideGeneric] = useState(false)
  const [showAll, setShowAll] = useState(false)

  const filteredReasons = useMemo(() => {
    const normalized = reasons.map((r) => ({
      reason: r.reason || 'Unspecified',
      total: Number(r.total || 0),
      reviewed: Number(r.reviewed || 0),
      pending: Number(r.pending || 0),
      manualReopened: Number(r.manualReopened || 0),
      aiReopened: Number(r.aiReopened || 0),
      reopened: Number(r.reopened || 0),
    }))
    if (!hideGeneric) return normalized
    return normalized.filter(
      (r) =>
        ![
          'unspecified',
          'unspecified (no remarks)',
          'other (specify)',
          'other (check remarks)',
          'other',
        ].includes(r.reason.trim().toLowerCase()),
    )
  }, [reasons, hideGeneric])

  const visible = showAll ? filteredReasons : filteredReasons.slice(0, 8)
  const maxTotal = Math.max(1, ...visible.map((r) => r.total))

  return (
    <motion.section
      className={styles.panel}
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.42, ease: 'easeOut' }}
    >
      <div className={styles.panelHead}>
        <div>
          <p className={styles.eyebrow}>Root cause analysis</p>
          <h2>Reason-Wise Cold &amp; Reopen Breakdown</h2>
        </div>
        <div className={styles.reasonHeadActions}>
          <button
            type="button"
            className={`${styles.filterToggle} ${hideGeneric ? styles.filterToggleActive : ''}`}
            onClick={() => setHideGeneric((v) => !v)}
          >
            <Filter size={11} /> {hideGeneric ? 'Showing specific reasons' : 'Hide Unspecified / Other'}
          </button>
          <span className={styles.smallBadge}>
            <ListChecks size={12} /> {filteredReasons.length} reasons
          </span>
        </div>
      </div>

      {loading ? (
        <div className={styles.reasonBody}>
          {[90, 72, 58, 44, 30].map((w, i) => (
            <div key={i} className={styles.funnelSkeleton} style={{ width: `${w}%` }} />
          ))}
        </div>
      ) : !hasData || !visible.length ? (
        <div className={styles.empty}>
          <strong>No reason breakdown available for this selection</strong>
          {hideGeneric
            ? 'All records in this period are marked Unspecified or Other. Toggle the filter above to view them.'
            : 'Try another date range or company filter.'}
        </div>
      ) : (
        <div className={styles.reasonBody}>
          <div className={styles.reasonGrid}>
            {visible.map((item, idx) => {
              const sharePct = percent(item.total, totalRecords)
              const reopenPct = percent(item.manualReopened, item.total)
              const barWidth = Math.max(8, (item.total / maxTotal) * 100)
              const reopenSegmentPct = item.total > 0 ? Math.min(100, (item.manualReopened / item.total) * 100) : 0
              const pendingSegmentPct = item.total > 0 ? Math.min(100 - reopenSegmentPct, (item.pending / item.total) * 100) : 0

              return (
                <motion.div
                  key={item.reason}
                  className={styles.reasonRow}
                  initial={{ opacity: 0, x: -8 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.28, delay: idx * 0.04 }}
                >
                  <div className={styles.reasonHeader}>
                    <div className={styles.reasonTitleWrap}>
                      <span className={styles.rank}>{String(idx + 1).padStart(2, '0')}</span>
                      <span className={styles.reasonName}>{item.reason}</span>
                    </div>
                    <div className={styles.reasonMetrics}>
                      <span className={styles.reasonCount}>
                        <strong>{fmt(item.total)}</strong> <small className={styles.pctRed}>({sharePct}%)</small>
                      </span>
                      <span className={styles.reasonPillReopen}>
                        Reopen: <strong>{fmt(item.manualReopened)}</strong>{' '}
                        <span className={styles.pctRed}>({reopenPct}%)</span>
                      </span>
                      <span className={styles.reasonPillPending}>Pending: {fmt(item.pending)}</span>
                    </div>
                  </div>
                  <div className={styles.reasonTrack}>
                    <motion.div
                      className={styles.reasonBarTotal}
                      initial={{ width: 0 }}
                      animate={{ width: `${barWidth}%` }}
                      transition={{ duration: 0.55, delay: 0.05 + idx * 0.04, ease: 'easeOut' }}
                    >
                      {reopenSegmentPct > 0 && (
                        <div className={styles.reasonSegReopen} style={{ width: `${reopenSegmentPct}%` }} />
                      )}
                      {pendingSegmentPct > 0 && (
                        <div className={styles.reasonSegPending} style={{ width: `${pendingSegmentPct}%` }} />
                      )}
                    </motion.div>
                  </div>
                </motion.div>
              )
            })}
          </div>

          {filteredReasons.length > 8 && (
            <div className={styles.reasonFooter}>
              <button
                type="button"
                className={styles.showMoreBtn}
                onClick={() => setShowAll((v) => !v)}
              >
                {showAll ? 'Show top 8 reasons' : `Show all ${filteredReasons.length} reasons`}
              </button>
            </div>
          )}
        </div>
      )}
    </motion.section>
  )
}
