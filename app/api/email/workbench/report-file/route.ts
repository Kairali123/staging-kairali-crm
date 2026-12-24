import { NextRequest, NextResponse } from "next/server";
import { actor, headers } from "@/lib/email-marketing/workbench/auth";
import { uploadedReportFile } from "@/lib/email-marketing/workbench/uploaded-reports";
export const runtime = "nodejs";
export async function GET(req: NextRequest) {
  if (!actor(req))
    return NextResponse.json(
      { error: "Permission denied" },
      { status: 403, headers },
    );
  const id = req.nextUrl.searchParams.get("id") || "";
  if (!/^[a-f0-9]{64}$/.test(id))
    return NextResponse.json(
      { error: "Invalid report" },
      { status: 400, headers },
    );
  try {
    const file = await uploadedReportFile(id);
    if (!file)
      return NextResponse.json(
        { error: "Report not found" },
        { status: 404, headers },
      );
    return new NextResponse(Buffer.from(file.content, "base64"), {
      headers: {
        ...headers,
        "Content-Type": file.mime,
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "sandbox; default-src 'none'",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Report storage unavailable" },
      { status: 503, headers },
    );
  }
}
