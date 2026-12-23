import { NextRequest, NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/authz'
import {
  getMarketingFunnelDashboardData,
  parseQueryFromSearchParams,
} from '@/lib/marketing-funnel-server'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  try {
    if (!getSessionUser(request)) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    }
    const data = await getMarketingFunnelDashboardData(
      parseQueryFromSearchParams(request.nextUrl.searchParams)
    )
    return NextResponse.json(data.charts.leadsAndConversion, {
      headers: { 'Cache-Control': 'private, no-store' },
    })
  } catch (err: unknown) {
    console.error('[api/marketing/planning/leads-and-conversion] error:', err)
    return NextResponse.json(
      { success: false, error: 'Failed to load leads and conversion planning' },
      { status: 500 }
    )
  }
}
