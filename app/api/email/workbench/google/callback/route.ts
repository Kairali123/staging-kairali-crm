import { NextRequest, NextResponse } from "next/server";
import { actor } from "@/lib/email-marketing/workbench/auth";
import { finishGoogle } from "@/lib/email-marketing/workbench/imports";
import { decrypt, secureEqual } from "@/lib/trigger-monitor/security";
export async function GET(req: NextRequest) {
  let ok = false;
  try {
    const user = actor(req, true);
    if (!user) throw Error();
    const data = JSON.parse(decrypt(req.cookies.get("em_google")?.value || ""));
    if (
      Date.now() - data.at > 600000 ||
      data.user !== String(user.id) ||
      !secureEqual(data.state, req.nextUrl.searchParams.get("state") || "")
    )
      throw Error();
    await finishGoogle(
      req.nextUrl.searchParams.get("code") || "",
      data.verifier,
    );
    ok = true;
  } catch {}
  const res = NextResponse.redirect(
    new URL(
      "/email-marketing/connections?google=" + (ok ? "connected" : "failed"),
      req.url,
    ),
  );
  res.cookies.delete("em_google");
  return res;
}
