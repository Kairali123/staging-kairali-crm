import { NextRequest, NextResponse } from 'next/server'
import { getSessionUser, hasPermission } from '@/lib/authz'
import { buildCallsReport } from '@/lib/calls-report'
import { getCallsSourceFromSql } from '@/lib/calls-report-sql'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// No cache: every request reads SQL and builds the report fresh.
export async function GET(request: NextRequest) {
  const user = getSessionUser(request)
  if (!user) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  if (!hasPermission(user, 'calls_report.view')) return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 })

  try {
    const report = buildCallsReport(await getCallsSourceFromSql())
    return NextResponse.json(
      { success: true, data: report, fetchedAt: new Date().toISOString() },
      { headers: { 'Cache-Control': 'no-store' } }
    )
  } catch (err) {
    console.error('[calls-report] error:', err)
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Calls data is unavailable' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } }
    )
  }
}
