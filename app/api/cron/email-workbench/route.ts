import { NextRequest, NextResponse } from "next/server";
import { secureEqual } from "@/lib/trigger-monitor/security";
import { run } from "@/lib/email-marketing/workbench/runner";
export const runtime = "nodejs";
export const maxDuration = 300;
export async function GET(req: NextRequest) {
  if (
    !process.env.CRON_SECRET ||
    !secureEqual(
      req.headers.get("authorization") || "",
      `Bearer ${process.env.CRON_SECRET}`,
    )
  )
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    return NextResponse.json(await run(), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return NextResponse.json(
      { error: "Email worker failed; inspect connection and storage status" },
      { status: 503 },
    );
  }
}
