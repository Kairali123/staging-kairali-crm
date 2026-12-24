import { NextRequest, NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { secureEqual } from "@/lib/trigger-monitor/security";
import {
  recordEvent,
  job,
  jobForMessage,
  suppress,
} from "@/lib/email-marketing/workbench/store";
import type { Event } from "@/lib/email-marketing/workbench/model";
export const runtime = "nodejs";
// Configure the ESP webhook with the dedicated bearer credential. SendGrid supports OAuth;
// a gateway can authenticate provider signatures and forward with this bearer credential.
// Never accept an unsigned public event or a measurement/API session token here.
export async function POST(req: NextRequest) {
  const secret = process.env.EMAIL_MARKETING_WEBHOOK_SECRET;
  if (
    !secret ||
    !secureEqual(req.headers.get("authorization") || "", `Bearer ${secret}`)
  )
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    if (Number(req.headers.get("content-length") || 0) > 500000) throw Error();
    const raw = await req.text();
    if (raw.length > 500000) throw Error();
    const body = JSON.parse(raw),
      items = Array.isArray(body) ? body : [body];
    if (items.length > 500) throw Error();
    let recorded = 0;
    for (const item of items) {
      let id = String(item.job_id || item.jobId || "");
      if (!id && item["X-Mailin-custom"]) {
        try {
          id = JSON.parse(item["X-Mailin-custom"]).jobId || "";
        } catch {}
      }
      let j = id ? await job(id) : null;
      if (!j)
        j = await jobForMessage(
          String(item["message-id"] || item.sg_message_id || ""),
        );
      if (!j) continue;
      const map: Record<string, Event["type"]> = {
        delivered: "delivered",
        opened: "open",
        unique_opened: "open",
        open: "open",
        click: "click",
        hard_bounce: "bounce",
        bounce: "bounce",
        spam: "complaint",
        spamreport: "complaint",
        unsubscribed: "unsubscribe",
        unsubscribe: "unsubscribe",
        group_unsubscribe: "unsubscribe",
      };
      const type = map[item.event];
      if (!type) continue;
      if (
        ["unsubscribe", "bounce", "complaint"].includes(type) &&
        j.mode === "audience"
      )
        await suppress(j.email, type);
      const timestamp = Number(item.timestamp || item.ts_event || item.ts);
      const at =
        Number.isFinite(timestamp) && timestamp > 0
          ? new Date(timestamp * 1000).toISOString()
          : new Date().toISOString();
      const url = String(item.url || item.link || "");
      const eventId = createHash("sha256")
        .update(
          JSON.stringify([j.id, type, item.sg_event_id || item.id || at, url]),
        )
        .digest("hex");
      if (
        await recordEvent({
          id: eventId,
          campaignId: j.campaignId,
          jobId: j.id,
          type,
          at,
          url: url || undefined,
        })
      )
        recorded++;
    }
    return NextResponse.json({ recorded });
  } catch {
    return NextResponse.json(
      { error: "Invalid event payload" },
      { status: 400 },
    );
  }
}
