import { NextRequest, NextResponse } from "next/server";
import { verifySessionCookieValue } from "@/lib/session";
import { getPool } from "@/lib/db";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export interface KtahvRoomRecord {
  roomNumber: string;
  roomCategory: string;
  bedCategory: string;
  shortForm: string;
  maxCapacityAdult: number;
}

export async function GET(req: NextRequest) {
  let session: unknown = null;
  try {
    const userCookie = req.cookies.get("kairali_user")?.value;
    session = userCookie ? verifySessionCookieValue(userCookie) : null;
  } catch {
    session = null;
  }

  if (!session) {
    return NextResponse.json(
      { success: false, error: "Unauthorized" },
      { status: 401 }
    );
  }

  try {
    const pool = await getPool();
    const [rows] = (await pool.execute(
      `SELECT
        room_number,
        room_category,
        bed_category,
        short_form,
        max_capacity_adult
      FROM ktahv_room
      WHERE room_number IS NOT NULL AND TRIM(room_number) <> ''
      ORDER BY room_category ASC, room_number ASC`
    )) as [Array<Record<string, unknown>>, unknown];

    const seen = new Set<string>();
    const rooms: KtahvRoomRecord[] = [];

    for (const r of rows) {
      const roomNumber = String(r.room_number ?? "").trim();
      if (!roomNumber) continue;
      const key = roomNumber.toUpperCase();
      if (seen.has(key)) continue;
      seen.add(key);

      rooms.push({
        roomNumber,
        roomCategory: String(r.room_category ?? "").trim() || "Standard",
        bedCategory: String(r.bed_category ?? "").trim(),
        shortForm: String(r.short_form ?? "").trim(),
        maxCapacityAdult: Number(r.max_capacity_adult) || 2,
      });
    }

    return NextResponse.json({
      success: true,
      totalRooms: rooms.length,
      rooms,
    });
  } catch (error: unknown) {
    console.error("[ktahv-bookings/rooms] DB error:", error);
    return NextResponse.json(
      { success: false, error: "Failed to load room inventory" },
      { status: 500 }
    );
  }
}
