import { NextRequest, NextResponse } from "next/server";
import { createHash } from "node:crypto";
import {
  job,
  campaign,
  recordEvent,
  suppress,
} from "@/lib/email-marketing/workbench/store";
import { validSignature } from "@/lib/email-marketing/workbench/delivery";
import { attributes } from "@/lib/email-marketing/workbench/quality";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = {
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
  "Content-Security-Policy":
    "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
};
const page = (title: string, body: string) =>
  new NextResponse(
    `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title></head><body style="font:17px system-ui;background:#f4f1e9;color:#143d30;padding:8vw"><main style="max-width:560px;margin:auto;background:white;padding:32px;border-radius:20px"><h1>${title}</h1>${body}</main></body></html>`,
    { headers: { ...headers, "Content-Type": "text/html; charset=utf-8" } },
  );
async function handle(req: NextRequest, action: string) {
  const p = req.nextUrl.searchParams,
    id = Buffer.from(p.get("j") || "", "base64url").toString("utf8"),
    extra = p.get("u") || "";
  if (
    ["j", "s", "u"].some((k) => p.getAll(k).length > 1) ||
    !/^[a-f\d]{64}$/.test(id) ||
    !["open", "click", "unsubscribe", "preferences"].includes(action) ||
    !validSignature([id, action, extra].join("|"), p.get("s") || "")
  )
    return new NextResponse("Invalid link", { status: 403, headers });
  const j = await job(id);
  if (!j) return new NextResponse("Link unavailable", { status: 404, headers });
  const c = await campaign(j.campaignId);
  if (!c) return new NextResponse("Link unavailable", { status: 404, headers });
  const at = new Date().toISOString();
  if (action === "unsubscribe" || action === "preferences") {
    if (req.method === "POST") {
      // RFC 8058 one-click POST is token-authenticated; GET never changes consent.
      if (j.mode === "audience") await suppress(j.email, "unsubscribe");
      await recordEvent({
        id: createHash("sha256")
          .update(id + "|unsubscribe")
          .digest("hex"),
        campaignId: c.id,
        jobId: id,
        type: "unsubscribe",
        at,
      });
      return page(
        j.mode === "test" ? "Private test confirmed" : "You are unsubscribed",
        `<p>${j.mode === "test" ? "This was a private test. No subscriber preference was changed." : "You will no longer receive email marketing from this system."}</p>`,
      );
    }
    return page(
      action === "preferences" ? "Email preferences" : "Unsubscribe",
      `<p>Stop all email marketing from this system.</p>${j.mode === "test" ? "<p><strong>Private test: no subscriber will be changed.</strong></p>" : ""}<form method="post"><button style="border:0;background:#164d3c;color:white;padding:14px 22px;border-radius:9px">${j.mode === "test" ? "Test unsubscribe" : "Unsubscribe"}</button></form>`,
    );
  }
  if (req.method !== "GET")
    return new NextResponse("Method not allowed", { status: 405, headers });
  if (action === "open") {
    await recordEvent({
      id: createHash("sha256")
        .update(id + "|open")
        .digest("hex"),
      campaignId: c.id,
      jobId: id,
      type: "open",
      at,
    });
    return new NextResponse(
      Buffer.from(
        "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
        "base64",
      ),
      { headers: { "Content-Type": "image/gif", "Cache-Control": "no-store" } },
    );
  }
  if (c.version !== j.version)
    return new NextResponse("This test version has changed", {
      status: 410,
      headers,
    });
  const url = attributes(c.html, "a", "href")[Number(extra)];
  if (!/^\d+$/.test(extra) || !url || !/^https:\/\//i.test(url))
    return new NextResponse("Invalid destination", { status: 400, headers });
  await recordEvent({
    id: createHash("sha256")
      .update([id, "click", url, at].join("|"))
      .digest("hex"),
    campaignId: c.id,
    jobId: id,
    type: "click",
    at,
    url,
  });
  return NextResponse.redirect(url, { status: 302, headers });
}
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ action: string }> },
) {
  try {
    return await handle(req, (await params).action);
  } catch {
    return new NextResponse("Link temporarily unavailable", {
      status: 503,
      headers,
    });
  }
}
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ action: string }> },
) {
  try {
    return await handle(req, (await params).action);
  } catch {
    return new NextResponse("Link temporarily unavailable", {
      status: 503,
      headers,
    });
  }
}
