import { NextRequest, NextResponse } from "next/server"
import { getPool } from "@/lib/db"
import { getSessionUser, hasAdminRole, hasPermission, hasServerActionPermission } from "@/lib/authz"
import { istTimestampSql } from "@/lib/ht-automation"
import { computeWeeklyAudit, ensureAuditTables } from "@/lib/weekly-booking-audit"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const revalidate = 0

const noStore = { "Cache-Control": "private, no-store" }

function allowed(user: unknown): boolean {
  return (
    hasAdminRole(user, "lower") ||
    hasPermission(user, "all") ||
    hasServerActionPermission(user, "ktahvPage", "viewAll") ||
    hasServerActionPermission(user, "ktahvPage", "accountsVerify")
  )
}

export async function GET(req: NextRequest) {
  const user = getSessionUser(req)
  if (!user) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401, headers: noStore })
  if (!allowed(user)) return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403, headers: noStore })

  const sp = new URL(req.url).searchParams
  try {
    const pool = await getPool()
    const audit = await computeWeeklyAudit(pool, sp.get("from"), sp.get("to"))
    return NextResponse.json({ success: true, audit }, { headers: noStore })
  } catch (err) {
    console.error("[weekly-audit] load failed", err)
    return NextResponse.json({ success: false, error: "Unable to load weekly audit" }, { status: 500, headers: noStore })
  }
}

/** Mark a flagged booking as Verified / Query (upsert). */
export async function POST(req: NextRequest) {
  const user = getSessionUser(req) as any
  if (!user) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401, headers: noStore })
  if (!allowed(user)) return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403, headers: noStore })

  let body: any
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ success: false, error: "Invalid request body" }, { status: 400, headers: noStore })
  }
  const bookingId = String(body?.bookingId || "").trim()
  const kind = body?.kind
  const status = body?.status
  const note = String(body?.note || "").replace(/[\u0000-\u001f]+/g, " ").trim().slice(0, 500)
  if (!bookingId || !["discrepancy", "cancellation"].includes(kind) || !["Verified", "Query"].includes(status)) {
    return NextResponse.json({ success: false, error: "bookingId, kind and status are required" }, { status: 400, headers: noStore })
  }
  if (status === "Query" && !note) {
    return NextResponse.json({ success: false, error: "Add a short note when raising a query" }, { status: 400, headers: noStore })
  }
  try {
    const pool = await getPool()
    await ensureAuditTables(pool)
    const reviewer = String(user.name || user.email || "Unknown").trim()
    const now = new Date()
    const reviewedAtSql = istTimestampSql(now)
    await pool.query(
      `INSERT INTO booking_weekly_audit_reviews (booking_id, kind, status, note, reviewed_by, reviewed_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE status = VALUES(status), note = VALUES(note), reviewed_by = VALUES(reviewed_by), reviewed_at = VALUES(reviewed_at)`,
      [bookingId, kind, status, note, reviewer, reviewedAtSql],
    )
    return NextResponse.json({ success: true, review: { status, note, reviewedBy: reviewer, reviewedAt: now.toISOString() } }, { headers: noStore })
  } catch (err) {
    console.error("[weekly-audit] review save failed", err)
    return NextResponse.json({ success: false, error: "Unable to save review" }, { status: 500, headers: noStore })
  }
}
