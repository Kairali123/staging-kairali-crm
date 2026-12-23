const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const createJiti = require('jiti')

const rootDir = path.resolve(__dirname, '..')
const jiti = createJiti(__filename, {
  alias: {
    '@': rootDir,
  },
})

const { NextRequest } = require('next/server')
const {
  getMarketingFunnelDashboardData,
  getMarketingFunnelStageLeads,
  resolveMarketingFilters,
} = jiti('../lib/marketing-funnel-server.ts')
const { GET: getDashboardRoute } = jiti('../app/api/marketing/funnel-dashboard/route.ts')
const { GET: getKpisRoute } = jiti('../app/api/marketing/kpis/route.ts')
const { GET: getChannelsRoute } = jiti('../app/api/marketing/channels/route.ts')
const { GET: getFunnelRoute } = jiti('../app/api/marketing/overview/funnel/route.ts')
const { getPool } = jiti('../lib/db.ts')

test.after(async () => {
  try {
    const pool = await getPool()
    await pool.end()
  } catch {
    // ignore cleanup error
  }
})

test('anonymous requests to marketing funnel API routes return 401 Unauthorized', async () => {
  const urls = [
    ['http://localhost:3000/api/marketing/funnel-dashboard', getDashboardRoute],
    ['http://localhost:3000/api/marketing/kpis', getKpisRoute],
    ['http://localhost:3000/api/marketing/channels', getChannelsRoute],
    ['http://localhost:3000/api/marketing/overview/funnel', getFunnelRoute],
  ]

  for (const [url, handler] of urls) {
    const req = new NextRequest(url)
    const res = await handler(req)
    assert.equal(res.status, 401, `Expected 401 for unauthenticated ${url}`)
  }
})

test('resolveMarketingFilters normalizes company aliases and IST presets accurately', () => {
  const f = resolveMarketingFilters({
    companies: ['KTAHV', 'VILLA RAAG'],
    range: 'custom',
    from: '2026-12-01',
    to: '2026-12-10',
    search: 'Google',
  })
  assert.deepEqual(f.companies, ['KTAHV', 'VILLARAAG'])
  assert.equal(f.preset, 'custom')
  assert.equal(f.fromDate, '2026-12-01')
  assert.equal(f.toDate, '2026-12-10')
  assert.equal(f.dayCount, 10)
  assert.equal(f.prevFromDate, '2026-11-21')
  assert.equal(f.prevToDate, '2026-11-30')
})

test('live SQL counts reconcile 100% identically across all 8 sections and across KTAHV + KAPPL + VILLARAAG', async () => {
  const all = await getMarketingFunnelDashboardData({
    companies: ['KTAHV', 'KAPPL', 'VILLA RAAG'],
    range: 'this_month',
    force: true,
  })

  assert.equal(all.success, true)
  assert.ok(all.kpis.totalLeads > 0, 'Expected real leads in this_month')

  // 1. Total Leads reconciliation across KPI, 3D Stage Funnel, Lead Quality, Traffic Sources, Lead Target, Channels, Charts, Converted Reports
  const lqLeads = all.leadQuality.reduce((s, r) => s + r.totalLead, 0)
  const lqQualitySum = all.leadQuality.reduce(
    (s, r) => s + r.highQuality + r.mediumQuality + r.lowQuality + r.unclassifiedQuality,
    0
  )
  const tsLeads = all.trafficSources.reduce(
    (s, d) => s + d.sources.reduce((ss, x) => ss + x.leadsReceived, 0),
    0
  )
  const targetLeadsActual = all.leadTarget.totals.actual
  const channelLeads = all.channels.reduce((s, c) => s + c.metrics.leads.actual, 0)
  const convRepGeneralLeads = all.convertedReports.all.allMarkets.general.reduce(
    (s, r) => s + r.totalLeads,
    0
  )

  assert.equal(all.stageFunnel.totalLeads, all.kpis.totalLeads, 'Stage A must equal KPI Total Leads')
  assert.equal(lqLeads, all.kpis.totalLeads, 'Lead Quality total leads must equal KPI Total Leads')
  assert.equal(lqQualitySum, all.kpis.totalLeads, 'High+Medium+Low+Unclassified must equal Total Leads')
  assert.equal(tsLeads, all.kpis.totalLeads, 'Traffic Source leadsReceived must equal KPI Total Leads')
  assert.equal(targetLeadsActual, all.kpis.totalLeads, 'Lead Target Actual (Fresh+CRR) must equal KPI Total Leads')
  assert.equal(
    all.leadTarget.totals.fresh + all.leadTarget.totals.crr,
    all.leadTarget.totals.actual,
    'Fresh + CRR must equal Actual leads'
  )
  assert.equal(channelLeads, all.kpis.totalLeads, 'Channel cards actual leads sum must equal KPI Total Leads')
  assert.equal(all.charts.funnel.total, all.kpis.totalLeads, 'Charts funnel total must equal KPI Total Leads')
  assert.equal(convRepGeneralLeads, all.kpis.totalLeads, 'Converted Reports general leads must equal KPI Total Leads')

  // 2. Verified Conversions reconciliation across KPI, Lead Quality, Traffic Sources, Channels, Charts, Converted Reports
  const lqConv = all.leadQuality.reduce((s, r) => s + r.conversionCountActual, 0)
  const tsConv = all.trafficSources.reduce(
    (s, d) => s + d.sources.reduce((ss, x) => ss + x.conversionsActual, 0),
    0
  )
  const chConv = all.channels.reduce((s, c) => s + c.metrics.converted.actual, 0)
  const convRepGeneralConv = all.convertedReports.all.allMarkets.general.reduce(
    (s, r) => s + r.convertedLeads,
    0
  )

  assert.equal(lqConv, all.kpis.convertedLeads, 'Lead Quality conversions must equal KPI Converted Leads')
  assert.equal(tsConv, all.kpis.convertedLeads, 'Traffic Source actual conversions must equal KPI Converted Leads')
  assert.equal(chConv, all.kpis.convertedLeads, 'Channel cards actual conversions must equal KPI Converted Leads')
  assert.equal(all.charts.funnel.converted, all.kpis.convertedLeads, 'Charts funnel converted must equal KPI Converted Leads')
  assert.equal(convRepGeneralConv, all.kpis.convertedLeads, 'Converted Reports general converted must equal KPI Converted Leads')

  // 3. Verified Revenue & Ad Spend reconciliation
  const tsSale = all.trafficSources.reduce(
    (s, d) => s + d.sources.reduce((ss, x) => ss + x.sale, 0),
    0
  )
  const tsSpend = all.trafficSources.reduce(
    (s, d) => s + d.sources.reduce((ss, x) => ss + x.spent, 0),
    0
  )
  const chRev = all.channels.reduce((s, c) => s + c.metrics.revenueINR.actual, 0)
  const chSpend = all.channels.reduce((s, c) => s + c.spendINR, 0)

  assert.ok(Math.abs(tsSale - all.kpis.revenueINR) <= 50, `Traffic Source sale ${tsSale} vs KPI ${all.kpis.revenueINR}`)
  assert.ok(Math.abs(chRev - all.kpis.revenueINR) <= 50, `Channel revenue ${chRev} vs KPI ${all.kpis.revenueINR}`)
  assert.ok(Math.abs(tsSpend - all.kpis.adSpendINR) <= 50, `Traffic Source spend ${tsSpend} vs KPI ${all.kpis.adSpendINR}`)
  assert.ok(Math.abs(chSpend - all.kpis.adSpendINR) <= 50, `Channel spend ${chSpend} vs KPI ${all.kpis.adSpendINR}`)

  // 4. 3D Stage Funnel exact mathematical partitions (zero mystery gap)
  const byKey = Object.fromEntries(all.stageFunnel.stages.map((s) => [s.key, s.count]))
  const exits = all.stageFunnel.coldBreakdown.stageExits
  assert.equal(
    byKey.A - byKey.B,
    byKey.U + exits.fromA + exits.fromB,
    'Awareness -> Interest bridge must equal Unassigned + Deleted + KServe NQ'
  )
  assert.equal(byKey.B - byKey.C, byKey.P, 'Interest -> Consideration bridge must equal Pending Sales Call')
  assert.equal(
    byKey.C,
    byKey.D + byKey.E + byKey.F + all.stageFunnel.coldBreakdown.salesColdDead,
    'Consideration (C) must equal Intent (D) + Evaluation (E) + Purchase (F) + Sales Cold'
  )

  // 5. Online + Offline and Domestic + International partitions in Converted Reports
  const onlineLeads = all.convertedReports.online.allMarkets.general.reduce((s, r) => s + r.totalLeads, 0)
  const offlineLeads = all.convertedReports.offline.allMarkets.general.reduce((s, r) => s + r.totalLeads, 0)
  assert.equal(onlineLeads + offlineLeads, all.kpis.totalLeads, 'Online + Offline leads must equal Total Leads')

  const domConv = all.convertedReports.all.domestic.general.reduce((s, r) => s + r.convertedLeads, 0)
  const intlConv = all.convertedReports.all.international.general.reduce((s, r) => s + r.convertedLeads, 0)
  assert.equal(domConv + intlConv, all.kpis.convertedLeads, 'Domestic + International conversions must equal Converted Leads')

  // 6. Sum of individual companies (KTAHV + KAPPL + VILLARAAG) === combined All-Companies total
  const [ktahv, kappl, vr] = await Promise.all([
    getMarketingFunnelDashboardData({ companies: ['KTAHV'], range: 'this_month' }),
    getMarketingFunnelDashboardData({ companies: ['KAPPL'], range: 'this_month' }),
    getMarketingFunnelDashboardData({ companies: ['VILLARAAG'], range: 'this_month' }),
  ])
  assert.equal(
    ktahv.kpis.totalLeads + kappl.kpis.totalLeads + vr.kpis.totalLeads,
    all.kpis.totalLeads,
    'KTAHV + KAPPL + VILLARAAG leads must equal combined Total Leads'
  )
  assert.equal(
    ktahv.kpis.convertedLeads + kappl.kpis.convertedLeads + vr.kpis.convertedLeads,
    all.kpis.convertedLeads,
    'KTAHV + KAPPL + VILLARAAG conversions must equal combined Converted Leads'
  )

  // 7. Stage drilldown returns exact stage count and populated popup lead records
  const drillA = await getMarketingFunnelStageLeads({
    companies: ['KTAHV', 'KAPPL', 'VILLARAAG'],
    range: 'this_month',
    stage: 'A',
    page: 1,
    limit: 10,
  })
  assert.equal(drillA.totalCount, all.kpis.totalLeads)
  assert.ok(drillA.results.length > 0, 'Expected drilldown lead rows for Stage A')

  console.log('VERIFIED LIVE THIS_MONTH SUMMARY:', {
    totalLeads: all.kpis.totalLeads,
    ktahvLeads: ktahv.kpis.totalLeads,
    kapplLeads: kappl.kpis.totalLeads,
    villaRaagLeads: vr.kpis.totalLeads,
    verifiedConversions: all.kpis.convertedLeads,
    unverifiedConversions: all.kpis.unverifiedConversions,
    verifiedRevenueINR: all.kpis.revenueINR,
    adSpendINR: all.kpis.adSpendINR,
    roas: all.kpis.roas,
    roiPct: all.kpis.roiPct,
    stageFunnelCounts: byKey,
  })
})
