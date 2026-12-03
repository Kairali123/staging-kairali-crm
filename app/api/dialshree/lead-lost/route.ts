import { NextRequest, NextResponse } from "next/server";
import { getPool } from "@/lib/db";
import { getSessionUserResult } from "@/lib/authz";
import { resolveDialshreeAgent } from "@/lib/lead-journey";
import {
    RECEIVED_SHEET, CLASS_LABEL, REASON_NO_LOG, REASON_NOT_FINAL, MONTH_LONG,
    hasDialShreeAccess, classifyLog, norm, safeDateStr, isoDayIST, addDaysIso,
    aggregateTotals, reconcileDialShree, toPublicLead, type Mode,
} from "@/lib/dialshree-lead-lost";

const noStoreHeaders = {
    "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
    "Pragma": "no-cache",
    "Expires": "0",
};

// ─── Handlers ─────────────────────────────────────────────────────────────────

type HopperState = "PENDING" | "COMPLETED";

export async function GET(request: NextRequest) {
    return handle(request, new Map());
}

// POST takes the same query string as GET, plus a JSON body
// `{ hopperIds: string[], completedIds: string[] }` — Dialer Sent Lead IDs that
// uploaded dialer status files mark as Hopper Pending / Hopper Completed. Those
// unresolved leads are reported under those buckets instead of Retry Pending /
// Critical Lost. Nothing is stored. (POST because the lists can be long.)
export async function POST(request: NextRequest) {
    let body: any;
    try {
        body = await request.json();
    } catch {
        return NextResponse.json({ error: "Invalid JSON body" }, { status: 400, headers: noStoreHeaders });
    }
    const pending = body?.hopperIds ?? [];
    const completed = body?.completedIds ?? [];
    if (!Array.isArray(pending) || !Array.isArray(completed)) {
        return NextResponse.json({ error: "hopperIds and completedIds must be arrays" }, { status: 400, headers: noStoreHeaders });
    }
    const hopper = new Map<string, HopperState>();
    const clean = (x: unknown) => String(x ?? "").trim();
    pending.map(clean).filter(Boolean).forEach((id: string) => hopper.set(id, "PENDING"));
    completed.map(clean).filter(Boolean).forEach((id: string) => hopper.set(id, "COMPLETED"));
    return handle(request, hopper);
}

async function handle(request: NextRequest, hopper: Map<string, HopperState>) {
    try {
        const session = getSessionUserResult(request);
        if (session.state === "missing" || session.state === "invalid") {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: noStoreHeaders });
        }
        if (!hasDialShreeAccess(session.user)) {
            return NextResponse.json({ error: "Access denied: Insufficient permissions" }, { status: 403, headers: noStoreHeaders });
        }

        const { searchParams } = new URL(request.url);
        const view = searchParams.get("view") || "reconciliation";
        const enquiryId = searchParams.get("enquiryId");
        const mode: Mode = searchParams.get("mode") === "outcome" ? "outcome" : "an";

        const pool = await getPool();
        const connection = await pool.getConnection();

        try {
            // ── Mode A: Specific Lead Call Logs Inspector ────────────────────
            if (view === "lead_logs" && enquiryId) {
                const [rawLogs]: any = await connection.execute(`
                    SELECT
                        sl_no, lead_id, Name_of_Client, Mobile,
                        actual_time, send_lead_Date_Time, call_recording_duration,
                        Full_Disposition, HangUp_Reason, Call_Type, Followup,
                        Followup_Date, IVR_URL, latest_recording_url,
                        lead_category, Timestamp,
                        Remarks_History, Call_Notes, doer, agent_Id
                    FROM lead_fms
                    WHERE sheet_name = ? AND lead_id = ?
                    ORDER BY COALESCE(actual_time, Timestamp) ASC, sl_no ASC
                `, [RECEIVED_SHEET, enquiryId.trim()]);

                const logs = (rawLogs as any[]).map(r => ({
                    id: r.sl_no,
                    lead_id: r.lead_id,
                    initial_id: r.lead_id,
                    client_name: r.Name_of_Client || "",
                    mobile: r.Mobile || "",
                    call_start_time: safeDateStr(r.actual_time),
                    call_end_time: safeDateStr(r.send_lead_Date_Time || r.actual_time),
                    duration_sec: Number(r.call_recording_duration) || 0,
                    call_status: CLASS_LABEL[classifyLog(r)],
                    call_type: r.Call_Type || "",
                    call_end_reason: r.HangUp_Reason || "",
                    final_call_status: r.Full_Disposition || "",
                    outcome: r.Full_Disposition || "",
                    followup_status: r.Followup || "",
                    followup_required: r.Followup || "",
                    followup_time: safeDateStr(r.Followup_Date),
                    ivr_url: r.latest_recording_url || r.IVR_URL || "",
                    transcription_view_url: "",
                    doer: resolveDialshreeAgent(r.doer, r.agent_Id),
                    remarks: norm(r.Remarks_History) || norm(r.Call_Notes),
                    calculated_qualification_status: r.lead_category || "",
                    classification: CLASS_LABEL[classifyLog(r, mode)],
                    timestamp: safeDateStr(r.Timestamp),
                }));

                return NextResponse.json({ logs, mode }, { headers: noStoreHeaders });
            }

            // ── Mode B: Full Reconciliation ───────────────────────────────────
            // 1. Resolve the window (all in IST calendar days)
            const monthParam = searchParams.get("month");       // "2026-09"
            const dateFromParam = searchParams.get("dateFrom"); // "YYYY-MM-DD"
            const dateToParam = searchParams.get("dateTo");     // "YYYY-MM-DD"
            const isoRe = /^\d{4}-\d{2}-\d{2}$/;

            let startIso: string;
            let endExclusiveIso: string;
            let lastDayIso: string;
            let windowLabel: string;

            if (dateFromParam && dateToParam) {
                if (!isoRe.test(dateFromParam) || !isoRe.test(dateToParam)) {
                    return NextResponse.json({ error: "dateFrom/dateTo must be YYYY-MM-DD" }, { status: 400, headers: noStoreHeaders });
                }
                if (dateToParam < dateFromParam) {
                    return NextResponse.json({ error: "dateTo is before dateFrom" }, { status: 400, headers: noStoreHeaders });
                }
                startIso = dateFromParam;
                lastDayIso = dateToParam;
                endExclusiveIso = addDaysIso(dateToParam, 1);
                windowLabel = `${dateFromParam} to ${dateToParam}`;
            } else {
                const todayIso = isoDayIST(new Date());
                const ym = monthParam && /^\d{4}-\d{2}$/.test(monthParam) ? monthParam : todayIso.slice(0, 7);
                const [y, m] = ym.split("-").map(Number);
                startIso = `${ym}-01`;
                endExclusiveIso = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
                const lastOfMonth = addDaysIso(endExclusiveIso, -1);
                // Current month runs through today; any other month runs in full.
                lastDayIso = todayIso.slice(0, 7) === ym ? todayIso : lastOfMonth;
                windowLabel = `${MONTH_LONG[m - 1]} ${y}`;
            }

            const reconciled = {
                mode,
                windowLabel,
                lastDay: lastDayIso,
                ...(await reconcileDialShree(pool, startIso, endExclusiveIso, lastDayIso, mode)),
            };
            // Uploaded IDs that are a Dialer Sent Lead ID in this window, split by the
            // reconciliation verdict: only unresolved (lost / retry-pending) leads become
            // Hopper Pending / Hopper Completed; already-received leads are left as they are.
            const matchedUploadIds: string[] = [];   // unresolved leads
            const receivedUploadIds: string[] = [];  // already received
            if (hopper.size > 0) {
                const seen = new Set<string>();
                for (const r of reconciled.leads) {
                    const id = String(r.dialer_lead_id ?? "").trim();
                    if (!id || !hopper.has(id) || seen.has(id)) continue;
                    seen.add(id);
                    (r.verdict.status === "LOST" ? matchedUploadIds : receivedUploadIds).push(id);
                }
                reconciled.leads = reconciled.leads.map(r => {
                    const state = r.verdict.status === "LOST" ? hopper.get(String(r.dialer_lead_id ?? "").trim()) : undefined;
                    return state ? { ...r, hopperState: state } : r;
                });
            }

            // ── Client Filter & Pagination ───────────────────────────────────
            const filterDay = searchParams.get("day"); // "01-Sep-2026"
            const filterStatus = searchParams.get("status") || "all";
            const filterCompany = searchParams.get("company") || "all";
            const filterDisposition = searchParams.get("disposition") || "all";
            const search = (searchParams.get("search") || "").toLowerCase().trim();
            const page = Math.max(1, parseInt(searchParams.get("page") || "1"));
            // perPage=all returns every lead in one response, for the CSV export
            // (paging would re-run the whole month's reconciliation once per page).
            const wantAll = searchParams.get("perPage") === "all";
            const perPage = wantAll ? Number.MAX_SAFE_INTEGER : Math.min(200, Math.max(10, parseInt(searchParams.get("perPage") || "25")));

            // Scope filters (Day / Company / Data Source / Search) narrow both the
            // leads table AND the KPI totals / Daily Summary below, so the "Retry
            // Pending" count shown always matches what the Retry Pending tab lists.
            // Only the tab's own status filter (applied after) is excluded from the
            // scope — the KPI cards must keep showing every status's count even
            // while a single status tab is active.
            let scopedLeads = reconciled.leads;

            if (filterDay && filterDay !== "all") {
                scopedLeads = scopedLeads.filter(r => r.dayKey === filterDay);
            }
            if (filterCompany !== "all") {
                scopedLeads = scopedLeads.filter(r => r.company === filterCompany);
            }
            if (filterDisposition !== "all") {
                // Matches the lead's deciding call (the "Deciding Outcome" column); NO_CALL = no call logged yet.
                scopedLeads = scopedLeads.filter(r => filterDisposition === "NO_CALL"
                    ? !r.verdict.deciding
                    : norm(r.verdict.deciding?.outcome) === filterDisposition);
            }
            if (search) {
                scopedLeads = scopedLeads.filter(r => {
                    const text = `${r.name_of_client} ${r.mobile} ${r.email_id} ${r.id} ${r.sentTaskId} ${r.subjects} ${r.company} ${r.data_source} ${r.campaign_name}`.toLowerCase();
                    return text.includes(search);
                });
            }

            const scopeIsFiltered = scopedLeads !== reconciled.leads;
            const { totals: responseTotals, dailySummary: responseDailySummary } = scopeIsFiltered || hopper.size > 0
                ? aggregateTotals(scopedLeads, startIso, lastDayIso)
                : { totals: reconciled.totals, dailySummary: reconciled.dailySummary };

            let filteredLeads = scopedLeads;

            if (filterStatus === "FOUND") {
                filteredLeads = filteredLeads.filter(r => r.verdict.status === "FOUND");
            } else if (filterStatus === "LOST" || filterStatus === "RETRY_PENDING") {
                filteredLeads = filteredLeads.filter(r => r.verdict.status === "LOST" && !r.hopperState);
            } else if (filterStatus === "CRITICAL_LOST") {
                filteredLeads = filteredLeads.filter(r => r.verdict.status === "LOST" && !r.hopperState && r.isCriticalLost);
            } else if (filterStatus === "HOPPER_PENDING") {
                filteredLeads = filteredLeads.filter(r => r.verdict.status === "LOST" && r.hopperState === "PENDING");
            } else if (filterStatus === "HOPPER_COMPLETED") {
                filteredLeads = filteredLeads.filter(r => r.verdict.status === "LOST" && r.hopperState === "COMPLETED");
            } else if (filterStatus === "LOST_NO_LOG") {
                filteredLeads = filteredLeads.filter(r => r.verdict.reason === REASON_NO_LOG);
            } else if (filterStatus === "LOST_NOT_FINAL") {
                filteredLeads = filteredLeads.filter(r => r.verdict.reason === REASON_NOT_FINAL);
            }

            const total = filteredLeads.length;
            const totalPages = Math.max(1, Math.ceil(total / perPage));
            const paginated = filteredLeads.slice((page - 1) * perPage, page * perPage).map(toPublicLead);

            return NextResponse.json({
                mode: reconciled.mode,
                window: {
                    label: reconciled.windowLabel,
                    startDate: reconciled.startDate,
                    endDate: reconciled.endDate, // exclusive
                    lastDay: reconciled.lastDay, // inclusive, YYYY-MM-DD
                },
                totals: responseTotals,
                dailySummary: responseDailySummary,
                leads: paginated,
                pagination: { total, page, perPage, totalPages },
                companies: reconciled.companies,
                dispositions: reconciled.dispositions,
                methodAgreement: reconciled.methodAgreement,
                ...(hopper.size > 0 ? { matchedUploadIds, receivedUploadIds } : {}),
            }, { headers: noStoreHeaders });

        } finally {
            connection.release();
        }

    } catch (error: any) {
        console.error("[dialshree-lead-lost] Error:", error);
        return NextResponse.json(
            { error: "Failed to reconcile DialShree leads", detail: error?.message },
            { status: 500, headers: noStoreHeaders }
        );
    }
}