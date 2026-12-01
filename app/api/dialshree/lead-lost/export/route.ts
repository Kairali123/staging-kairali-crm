import { NextRequest, NextResponse } from "next/server";
import { getSessionUserResult } from "@/lib/authz";
import { hasDialShreeAccess, isoDayIST } from "@/lib/dialshree-lead-lost";
import { loadDialShreeLostAlertData, buildDialShreeLostExcel, dialShreeLostExcelFilename, verifyExportSignature } from "@/lib/email-triggers/templates/dialshree-lead-lost-alert";

export const dynamic = "force-dynamic";

/** Excel of current Critical Lost leads. Opened from the alert email's signed 7-day link,
 *  or by a signed-in user with DialShree access. Public in middleware; the check is here. */
export async function GET(req: NextRequest) {
    const q = req.nextUrl.searchParams;
    const signed = verifyExportSignature(q.get("exp"), q.get("sig"));
    if (!signed) {
        const session = getSessionUserResult(req);
        if (session.state !== "valid" || !hasDialShreeAccess(session.user)) {
            return new NextResponse("This download link is invalid or has expired. Open the DialShree Lead Lost page in the CRM to download the latest report.", { status: 403, headers: { "Content-Type": "text/plain; charset=utf-8" } });
        }
    }
    try {
        const data = await loadDialShreeLostAlertData(isoDayIST(new Date()));
        const buffer = await buildDialShreeLostExcel(data);
        return new NextResponse(new Uint8Array(buffer), {
            headers: {
                "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                "Content-Disposition": `attachment; filename="${dialShreeLostExcelFilename(data)}"`,
                "Cache-Control": "no-store",
            },
        });
    } catch (error) {
        console.error("[dialshree-lead-lost-export] Error:", error);
        return new NextResponse("Failed to generate Excel export", { status: 500 });
    }
}
