import { NextRequest, NextResponse } from "next/server"
import { getPool } from "@/lib/db"
import { authorizeKtahvBookingAction } from "@/lib/ktahv-booking-auth"
import {
  APPROVAL_DELEGATE,
  HT_COLUMNS,
  MAX_ISSUE_LEN,
  buildApprovalCells,
  createApprovalHt,
  ensureApprovalRequestTable,
  findRecentRequest,
  loadApprovalBooking,
} from "@/lib/booking-approval-ht"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const revalidate = 0

const noStore = { "Cache-Control": "private, no-store" }

function actorOf(user: any) {
  return {
    name: String(user?.name || user?.fullName || user?.email || "").trim(),
    email: String(user?.email || "").trim(),
  }
}

/** Server-built preview of the HT row (what the popup shows). */
export async function GET(req: NextRequest) {
  const bookingId = String(new URL(req.url).searchParams.get("bookingId") || "").trim()
  if (!bookingId) {
    return NextResponse.json({ success: false, error: "bookingId is required" }, { status: 400, headers: noStore })
  }
  const access = await authorizeKtahvBookingAction(req, bookingId, "approvalSelf", "approvalAll")
  if (!access.ok) return access.response

  try {
    const pool = await getPool()
    await ensureApprovalRequestTable(pool)
    const booking = await loadApprovalBooking(pool, bookingId)
    if (!booking) {
      return NextResponse.json({ success: false, error: "Booking not found" }, { status: 404, headers: noStore })
    }
    const cells = buildApprovalCells({ booking, actor: actorOf(access.user) })
    const existing = await findRecentRequest(pool, bookingId)
    return NextResponse.json(
      {
        success: true,
        columns: HT_COLUMNS,
        cells,
        delegate: APPROVAL_DELEGATE,
        maxIssueLength: MAX_ISSUE_LEN,
        existing: existing ? { htId: existing.ht_id, requestedBy: existing.requested_by, createdAt: existing.created_at } : null,
      },
      { headers: noStore },
    )
  } catch (err) {
    console.error("[request-approval] preview failed", err)
    return NextResponse.json({ success: false, error: "Unable to prepare approval request" }, { status: 500, headers: noStore })
  }
}

export async function POST(req: NextRequest) {
  let body: any
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ success: false, error: "Invalid request body" }, { status: 400, headers: noStore })
  }
  const bookingId = String(body?.bookingId || "").trim()
  if (!bookingId) {
    return NextResponse.json({ success: false, error: "bookingId is required" }, { status: 400, headers: noStore })
  }
  const issueText = typeof body?.issueText === "string" ? body.issueText : ""
  if (!issueText.trim()) {
    return NextResponse.json({ success: false, error: "Challenge/Issue text is required" }, { status: 400, headers: noStore })
  }
  if (issueText.length > MAX_ISSUE_LEN * 2) {
    return NextResponse.json({ success: false, error: `Challenge/Issue is too long (max ${MAX_ISSUE_LEN})` }, { status: 400, headers: noStore })
  }

  const access = await authorizeKtahvBookingAction(req, bookingId, "approvalSelf", "approvalAll")
  if (!access.ok) return access.response

  try {
    const pool = await getPool()
    await ensureApprovalRequestTable(pool)
    const booking = await loadApprovalBooking(pool, bookingId)
    if (!booking) {
      return NextResponse.json({ success: false, error: "Booking not found" }, { status: 404, headers: noStore })
    }
    const { htId, cells } = await createApprovalHt({ pool, booking, actor: actorOf(access.user), issueText })
    return NextResponse.json({ success: true, htId, cells }, { headers: noStore })
  } catch (err: any) {
    const status = Number(err?.status) || 500
    if (status === 500) console.error("[request-approval] create failed", err)
    return NextResponse.json(
      { success: false, error: status === 500 ? "Unable to create approval request" : err.message, htId: err?.htId },
      { status, headers: noStore },
    )
  }
}
