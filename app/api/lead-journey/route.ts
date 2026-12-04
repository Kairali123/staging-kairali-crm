import { NextRequest, NextResponse } from 'next/server'
import { getPool } from '@/lib/db'
import { getSessionUser } from '@/lib/authz'
import {
  fetchExactLeadJourney,
  fetchLeadJourney,
  fetchBulkLeadJourneys,
  fetchLeadsByDateRange,
  fetchLeadFunnelSummary,
  fetchFunnelStageLeads,
  FunnelStageKey,
} from '@/lib/lead-journey'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  try {
    const user = await getSessionUser(request)
    if (!user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    }

    const { searchParams } = request.nextUrl
    const exactLeadId = searchParams.get('leadId')?.trim() || ''
    const q = searchParams.get('q')?.trim() || ''
    const ids = searchParams.get('ids')?.split(',').map(s => s.trim()).filter(Boolean) || []
    const preset = (searchParams.get('preset') || searchParams.get('datePreset') || '') as any
    const startDate = searchParams.get('startDate') || ''
    const endDate = searchParams.get('endDate') || ''
    const company = searchParams.get('company') || 'ALL'
    const datasource = searchParams.get('datasource') || 'ALL'
    const funnelOnly = searchParams.get('funnelOnly') === '1'
    const funnelStage = (searchParams.get('funnelStage') || '').trim().toUpperCase()
    const funnelSource = searchParams.get('funnelSource') || ''
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1)
    const limit = Math.min(200, Math.max(10, parseInt(searchParams.get('limit') || '50', 10) || 50))

    const pool = await getPool()

    if (funnelOnly) {
      const funnel = await fetchLeadFunnelSummary(pool, {
        preset: preset || 'today',
        startDate,
        endDate,
        company,
        datasource,
      })
      return NextResponse.json({
        success: true,
        funnel,
        datePreset: preset || 'today',
        company,
        datasource,
      })
    }

    if (funnelStage && ['A', 'B', 'C', 'D', 'E', 'F', 'X', 'U', 'P'].includes(funnelStage)) {
      const drill = await fetchFunnelStageLeads(pool, {
        preset: preset || 'today',
        startDate,
        endDate,
        company,
        datasource,
        stage: funnelStage as FunnelStageKey,
        source: funnelSource,
        page,
        limit,
      })
      return NextResponse.json({
        success: true,
        ...drill,
      })
    }

    if (exactLeadId) {
      const results = await fetchExactLeadJourney(pool, exactLeadId)
      return NextResponse.json({
        success: true,
        results,
        count: results.length,
      })
    }

    if (ids.length > 0) {
      const results = await fetchBulkLeadJourneys(pool, ids)
      return NextResponse.json({ success: true, results, count: results.length })
    }

    if (q) {
      const rawResults = await fetchLeadJourney(pool, q)
      const normalizedCo = company.trim().toUpperCase()
      const targetCo = normalizedCo === 'KATAHV' ? 'KTAHV' : normalizedCo
      const targetDs = datasource.trim()
      let results = targetCo && targetCo !== 'ALL'
        ? rawResults.filter((r: any) => (r.company || '').toUpperCase() === targetCo)
        : rawResults
      if (targetDs && targetDs.toUpperCase() !== 'ALL') {
        results = results.filter((r: any) => {
          const src = (r.verifiedSource || r.dataSource || r.leadSource || '').trim()
          return src === targetDs || (r.dataSource || '').trim() === targetDs
        })
      }
      return NextResponse.json({ 
        success: true, 
        results, 
        count: results.length, 
        totalCount: results.length,
        page: 1,
        limit: results.length || 50,
        totalPages: 1,
        company: targetCo || 'ALL',
        datasource: targetDs || 'ALL',
        query: q 
      })
    }

    // Date range filter query (Today / Yesterday / Last 7 Days / This Month / Last Month / Custom)
    const dateData = await fetchLeadsByDateRange(pool, {
      preset: preset || 'today',
      startDate,
      endDate,
      company,
      datasource,
      page,
      limit,
    })

    return NextResponse.json({
      success: true,
      results: dateData.results,
      count: dateData.results.length,
      totalCount: dateData.totalCount,
      page: dateData.page,
      limit: dateData.limit,
      totalPages: dateData.totalPages,
      datePreset: preset || 'today',
      company: dateData.company,
      datasource: dateData.datasource,
      availableDatasources: dateData.availableDatasources,
      kpi: dateData.kpi,
      startDate,
      endDate,
      isToday: !preset || preset === 'today',
    })
  } catch (err: any) {
    console.error('[lead-journey] error:', err)
    const detail = process.env.NODE_ENV !== 'production' ? (err?.sqlMessage || err?.message) : undefined
    return NextResponse.json({ success: false, error: 'Server error', detail }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await getSessionUser(request)
    if (!user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json().catch(() => ({}))
    const rawIds: string[] = Array.isArray(body?.ids)
      ? body.ids.map((s: any) => String(s || '').trim()).filter(Boolean)
      : String(body?.ids || '')
          .split(/[\r\n,;]+/)
          .map(s => s.trim())
          .filter(Boolean)

    if (rawIds.length === 0) {
      return NextResponse.json({ success: false, error: 'No Lead IDs provided' }, { status: 400 })
    }

    const pool = await getPool()
    const results = await fetchBulkLeadJourneys(pool, rawIds)
    return NextResponse.json({
      success: true,
      results,
      count: results.length,
      submittedCount: Math.min(rawIds.length, 200),
    })
  } catch (err: any) {
    console.error('[lead-journey] bulk POST error:', err)
    const detail = process.env.NODE_ENV !== 'production' ? (err?.sqlMessage || err?.message) : undefined
    return NextResponse.json({ success: false, error: 'Server error', detail }, { status: 500 })
  }
}
