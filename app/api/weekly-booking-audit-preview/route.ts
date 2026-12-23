import { NextRequest, NextResponse } from "next/server"
import { getPool } from "@/lib/db"
import { getSessionUser } from "@/lib/authz"
import { computeWeeklyAudit, isValidDay } from "@/lib/weekly-booking-audit"
import { buildWeeklyBookingAuditEmail } from "@/lib/email-triggers/templates/weekly-booking-audit"
import { subtractIstDays } from "@/lib/ht-automation"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const html = (body: string, status = 200) =>
  new NextResponse(body, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store" } })

export async function GET(req: NextRequest) {
  if (!getSessionUser(req)) return html('<p style="font:14px Arial;padding:25px">Unauthorized</p>', 401)
  try {
    const sp = new URL(req.url).searchParams
    const date = sp.get("date") || ""
    const to = isValidDay(date) ? date : undefined
    const from = to ? subtractIstDays(to, 6) : undefined
    const audit = await computeWeeklyAudit(await getPool(), from, to)
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || "https://staging-kairali-crm.vercel.app"
    return html(buildWeeklyBookingAuditEmail(audit, appUrl))
  } catch (err) {
    console.error("[weekly-booking-audit-preview]", err)
    return html('<p style="font:14px Arial;padding:25px;color:#b91c1c">Preview unavailable</p>', 500)
  }
}
