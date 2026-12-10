import { NextRequest, NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/authz'
import { loadLeadLostActualForPreview } from '@/lib/email-triggers/load-lead-lost-actual'
import { buildLeadLostActualAlertEmail } from '@/lib/email-triggers/templates/lead-lost-actual-alert'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const noStoreHeaders = {
  'Cache-Control': 'no-store, no-cache, must-revalidate',
  Pragma: 'no-cache',
  Expires: '0',
}

export async function GET(request: NextRequest) {
  const user = getSessionUser(request)
  if (!user) {
    return new NextResponse('Unauthorized', { status: 401 })
  }

  try {
    const dateParam = request.nextUrl.searchParams.get('date') || ''
    const date = /^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? dateParam : undefined
    const company = request.nextUrl.searchParams.get('company') || 'All companies'
    const details = request.nextUrl.searchParams.get('details') || 'Full report'
    const sample = request.nextUrl.searchParams.get('sample') === '1'
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || request.nextUrl.origin

    const summary = await loadLeadLostActualForPreview({
      date,
      company,
      fallbackToSample: sample,
    })
    const html = buildLeadLostActualAlertEmail(summary, appUrl, {
      includeDetails: details !== 'Summary only',
    })

    return new NextResponse(html, {
      status: 200,
      headers: {
        ...noStoreHeaders,
        'Content-Type': 'text/html; charset=utf-8',
      },
    })
  } catch (error: any) {
    console.error('[lead-lost-actual-alert-preview] Error:', error)
    return new NextResponse(
      `<p style="font:14px Arial;padding:25px;color:#b91c1c">Error generating preview: ${error?.message || 'Unknown error'}</p>`,
      { status: 500, headers: { ...noStoreHeaders, 'Content-Type': 'text/html; charset=utf-8' } }
    )
  }
}
