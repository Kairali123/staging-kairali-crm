import {
  actor,
  boundedJson,
  headers,
  requireOrigin,
} from "@/lib/email-marketing/workbench/auth";
import { NextRequest, NextResponse } from "next/server";
const getPool = async () => (await import("@/lib/db")).getPool();

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  if (!actor(req, true))
    return NextResponse.json(
      { error: "Administrator access required" },
      { status: 403, headers },
    );

  try {
    requireOrigin(req);
    const { id } = await context.params;
    if (!id) {
      return NextResponse.json(
        { success: false, error: "Campaign ID is required" },
        { status: 400 },
      );
    }

    const pool = await getPool();
    const [result] = await pool.query<any>(
      "DELETE FROM email_marketing_campaigns WHERE id = ?",
      [id],
    );
    if (!result?.affectedRows) {
      return NextResponse.json(
        { success: false, error: "Campaign not found" },
        { status: 404 },
      );
    }

    return NextResponse.json({ success: true });
  } catch (error: any) {
    if (error instanceof Error && error.message === "Invalid request origin")
      return NextResponse.json(
        { error: "Invalid request origin" },
        { status: 403, headers },
      );
    console.error("[api/email/campaigns DELETE] Error:", error);
    return NextResponse.json(
      {
        success: false,
        error: "Email Marketing request failed. Please retry.",
      },
      { status: 500 },
    );
  }
}
