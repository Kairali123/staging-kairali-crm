import { NextRequest, NextResponse } from "next/server";
import { randomBytes, createHash } from "node:crypto";
import { actor, requireOrigin } from "@/lib/email-marketing/workbench/auth";
import { oauth, googleScopes } from "@/lib/email-marketing/workbench/imports";
import { encrypt } from "@/lib/trigger-monitor/security";
export async function POST(req: NextRequest) {
  if (!actor(req, true))
    return NextResponse.json(
      { error: "Administrator access required" },
      { status: 403 },
    );
  try {
    requireOrigin(req);
    const state = randomBytes(24).toString("base64url"),
      verifier = randomBytes(32).toString("base64url");
    const auth = oauth();
    const url = auth.generateAuthUrl({
      access_type: "offline",
      prompt: "consent",
      scope: googleScopes,
      state,
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256" as never,
    });
    const res = NextResponse.json({ url });
    res.cookies.set(
      "em_google",
      encrypt(
        JSON.stringify({
          state,
          verifier,
          at: Date.now(),
          user: String(actor(req, true)?.id),
        }),
      ),
      {
        httpOnly: true,
        secure: req.nextUrl.protocol === "https:",
        sameSite: "lax",
        maxAge: 600,
        path: "/api/email/workbench/google",
      },
    );
    return res;
  } catch {
    return NextResponse.json(
      {
        error:
          "Google connection is not configured. Add OAuth credentials and the callback URL in the setup guide.",
      },
      { status: 503 },
    );
  }
}
