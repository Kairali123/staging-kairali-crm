import { NextRequest, NextResponse } from "next/server";
import { getSessionUserResult } from "@/lib/authz";
import { hasDialShreeAccess, isoDayIST } from "@/lib/dialshree-lead-lost";
import { loadDialShreeLostAlertData, buildDialShreeLostAlertEmail } from "@/lib/email-triggers/templates/dialshree-lead-lost-alert";

/** HTML preview of the DialShree Lead Lost Alert email for the Email Triggering Config page. */
export async function GET(request: NextRequest) {
    const session = getSessionUserResult(request);
    if (session.state === "missing" || session.state === "invalid") return new NextResponse("Unauthorized", { status: 401 });
    if (!hasDialShreeAccess(session.user)) return new NextResponse("Access denied", { status: 403 });

    const dateParam = request.nextUrl.searchParams.get("date") || "";
    const date = /^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? dateParam : isoDayIST(new Date());
    try {
        const data = await loadDialShreeLostAlertData(date);
        const appUrl = process.env.NEXT_PUBLIC_APP_URL || request.nextUrl.origin;
        return new NextResponse(buildDialShreeLostAlertEmail(data, appUrl), {
            headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
        });
    } catch (error: any) {
        console.error("[dialshree-lead-lost-alert-preview] Error:", error);
        return new NextResponse(`Error generating preview: ${error?.message}`, { status: 500 });
    }
}
