import { NextRequest, NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/authz'
import {
  getMarketingFunnelDashboardData,
  getMarketingFunnelStageLeads,
  parseQueryFromSearchParams,
} from '@/lib/marketing-funnel-server'
import type { FunnelStageKey } from '@/lib/lead-journey'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  try {
    const user = getSessionUser(request)
    if (!user) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401, headers: { 'Cache-Control': 'private, no-store' } }
      )
    }

    const sp = request.nextUrl.searchParams
    const query = parseQueryFromSearchParams(sp)
    const funnelStage = (sp.get('funnelStage') || '').trim().toUpperCase()

    if (funnelStage && ['A', 'B', 'C', 'D', 'E', 'F', 'X', 'U', 'P'].includes(funnelStage)) {
      const drill = await getMarketingFunnelStageLeads({
        ...query,
        stage: funnelStage as FunnelStageKey,
        source: sp.get('funnelSource') || 'ALL',
        page: Math.max(1, parseInt(sp.get('page') || '1', 10) || 1),
        limit: Math.min(100, Math.max(10, parseInt(sp.get('limit') || '25', 10) || 25)),
      })
      return NextResponse.json(drill, {
        headers: { 'Cache-Control': 'private, no-store' },
      })
    }

    const payload = await getMarketingFunnelDashboardData(query)
    return NextResponse.json(payload, {
      headers: { 'Cache-Control': 'private, no-store' },
    })
  } catch (err: unknown) {
    console.error('[api/marketing/funnel-dashboard] error:', err)
    const message = err instanceof Error ? err.message : 'Failed to load marketing funnel data'
    return NextResponse.json(
      { success: false, error: message },
      { status: 500, headers: { 'Cache-Control': 'private, no-store' } }
    )
  }
}
