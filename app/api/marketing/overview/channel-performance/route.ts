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
    return NextResponse.json(data.charts.channelPerformance, {
      headers: { 'Cache-Control': 'private, no-store' },
    })
  } catch (err: unknown) {
    console.error('[api/marketing/overview/channel-performance] error:', err)
    return NextResponse.json(
      { success: false, error: 'Failed to load channel performance' },
      { status: 500 }
    )
  }
}
