// DialShree Lead Lost reconciliation — shared by /api/dialshree/lead-lost and the
// "DialShree Lead Lost Alert" email trigger, so the page and the email always agree.
// Sent = dialshree_kairali_sent, Received = lead_fms (sheet_name = 'DailShree Received Sheet'),
// matched on lead_id.
import { formatIsoIST } from "@/lib/lead-date";
import { loadStatusRules, statusKey, type StatusRules } from "@/lib/dialshree-status-module";

export const RECEIVED_SHEET = "DailShree Received Sheet";

/** Kept for API-shape parity with the KServe tracker; DialShree has one method. */
export type Mode = "outcome" | "an";

const KSERVE_TZ = "Asia/Kolkata";

export const HOPPER_TABLE = "dailshree_hopper_leads";

export function isSuperAdmin(user: any): boolean {
    const roleStr = String(user?.role || "").trim().toLowerCase();
    return roleStr === "super_admin" || roleStr === "super admin";
}

export function hasDialShreeAccess(user: any): boolean {
    if (!user) return false;
    // Super admin always; everyone else (admin and "all" included) needs the explicit view permission.
    const roleStr = String(user?.role || "").trim().toLowerCase();
    if (roleStr === "super_admin" || roleStr === "super admin") return true;
    return Array.isArray(user?.permissions) && user.permissions.includes("dialshree_lead_lost.view");
}

/** Sent = response_result is the dialer's JSON reply with "status": true. */
function isDelivered(responseResult: any): boolean {
    const raw = norm(responseResult);
    if (!raw.startsWith("{")) return false;
    try {
        return JSON.parse(raw).status === true;
    } catch {
        return false;
    }
}

/** DialShree's own lead id from its JSON reply (top level or under "data"); "" if absent. */
function dialerLeadId(responseResult: any): string {
    try {
        const j = JSON.parse(norm(responseResult));
        return norm(j?.lead_id ?? j?.leadId ?? j?.data?.lead_id ?? j?.data?.leadId);
    } catch {
        return "";
    }
}

function mapCompany(websiteName: string, dataSource: string, campaignName: string): string {
    const s = `${websiteName || ""} ${dataSource || ""} ${campaignName || ""}`.toUpperCase();
    if (s.includes("VILLARAAG") || s.includes("VILLA RAAG")) return "VILLARAAG";
    if (s.includes("KTAHV") || s.includes("HEALING VILLAGE") || s.includes("AHV")) return "KTAHV";
    if (s.includes("KAPPL") || s.includes("PRODUCTS") || s.includes("KAP") || s.includes("AYURVEDIC PRODUCTS")) return "KAPPL";
    if (s.includes("CRR")) return "CRR";
    return "KAC";
}

// ─── Types ────────────────────────────────────────────────────────────────────

type LogClass = "COMPLETED" | "PENDING";

export const CLASS_LABEL: Record<LogClass, "Completed" | "Pending"> = {
    COMPLETED: "Completed",
    PENDING: "Pending",
};

/** Final outcomes (Full_Disposition) that mean the call is Completed, in lower case.
 *  Every other outcome, including a blank one, is Pending. */
const COMPLETED_OUTCOMES = new Set([
    "cold", "converted", "converted in magento", "conveted in magento", "doctor consultation required",
    "langauge barrier", "language barrier", "not interested", "sample", "test",
    "transfer to bhuvaneshwari", "transfer to dr. taniya singh", "transfer to harpal singh", "transfer to hr",
    "transfer to kac", "transfer to kacd", "transfer to manoj nair fom", "transfer to mohit mehra",
    "transfer to mr", "transfer to non user", "transfer to other user", "transfer to pawan kamra",
    "transfer to payal", "transfer to puneet endlay", "transfer to pushpanshu kumar", "transfer to rishabh gupta",
    "transfer to sadik rehman", "transfer to sana albi", "transfer to vidisha bahukhandi", "transfer to zaki ahmed",
]);

export const REASON_NO_LOG = "No log received";
export const REASON_NOT_FINAL = "Logs received, none final";
export const REASON_HOPPER_DONE = "Marked done (x) in the dialer hopper";
export const REASON_MAX_ATTEMPT = "Max attempts reached (status-module)";
export const REASON_CALLBACK = "Callback scheduled";



interface LogItem {
    rowId: number;
    lead_id: string;
    initial_id: string;
    rcvTaskId: string;
    taskIdMatch: boolean;
    tsMs: number;
    callStartMs: number;
    callEndMs: number;
    call_start_time: string;
    call_end_time: string;
    duration_sec: any;
    call_status: string;
    outcome: string;
    followup_status: string;
    followup_required: string;
    calc_status: string;
    ivr_url: string;
    transcription_view_url: string;
    received_date: string;
    cls: LogClass;
    classification: string;
    callCount: number | null;   // dialer call_Count on this row
    callbackMs: number;         // callback_datetime (0 = none)
    callbackAt: string;
    dialerStatus: string;       // dailshreestatus
    campaign: string;           // campaign_name
}

interface Verdict {
    status: "FOUND" | "LOST";
    reason: string;
    deciding: LogItem | null;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

export const norm = (v: any): string => (v === null || v === undefined ? "" : String(v).trim());

export function safeDateStr(val: any): string {
    if (!val) return "";
    return formatIsoIST(val, "");
}

function toMs(v: any): number {
    if (!v) return 0;
    const t = new Date(v).getTime();
    return isNaN(t) ? 0 : t;
}

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const MONTH_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const istDayFormatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: KSERVE_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
});

/** "YYYY-MM-DD" of an instant, in IST. */
export function isoDayIST(d: Date): string {
    return istDayFormatter.format(d);
}

/** "2026-09-01" -> "01-Sep-2026" (fixed month names, independent of ICU locale data). */
function dayKeyFromIso(iso: string): string {
    const [y, m, d] = iso.split("-");
    return `${d}-${MONTH_SHORT[Number(m) - 1]}-${y}`;
}

export function addDaysIso(iso: string, n: number): string {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

function listDays(fromIso: string, toIsoInclusive: string): string[] {
    const out: string[] = [];
    for (let d = fromIso; d <= toIsoInclusive; d = addDaysIso(d, 1)) out.push(d);
    return out;
}

// ─── Classification (exact rules of classifyKServeLog_ / classifyFromCalcStatus_) ─

/** Completed / Pending from Full_Disposition only. */
export function classifyLog(r: any, _mode?: Mode): LogClass {
    return COMPLETED_OUTCOMES.has(norm(r.Full_Disposition).replace(/\s+/g, " ").toLowerCase()) ? "COMPLETED" : "PENDING";
}

/** classifyKServeLead_: matches Google Sheets reconciliation & backfill rule. */
function classifyLead(logs: LogItem[]): Verdict {
    if (logs.length === 0) {
        return { status: "LOST", reason: REASON_NO_LOG, deciding: null };
    }

    // The latest call (logs are sorted by call start) decides: Completed = Received.
    // A Pending latest call leaves the lead unresolved; the hopper upload then decides
    // Received (status "x"), Hopper Pending (other status) or Critical Lost (not in the hopper).
    const last = logs[logs.length - 1];
    return last.cls === "COMPLETED"
        ? { status: "FOUND", reason: "", deciding: last }
        : { status: "LOST", reason: REASON_NOT_FINAL, deciding: last };
}

/** Aggregates totals + a per-day summary from a given lead subset. Used both for
 *  the whole-window totals and, when Company/Data Source/Day/Search filters are
 *  active, recomputed on just the filtered scope — so the KPI cards, tab labels
 *  and Daily Summary table always agree with the leads actually listed. */
export function aggregateTotals(leadsSubset: any[], startIso: string, lastDayIso: string) {
    const blank = () => ({ sent: 0, found: 0, foundViaHopper: 0, foundViaMaxAttempt: 0, lost: 0, noLog: 0, notFinal: 0, hopperPending: 0, callbackPending: 0, criticalLost: 0 });
    const dailyMap: Record<string, any> = {};
    listDays(startIso, lastDayIso).forEach(iso => { dailyMap[iso] = { iso, dayKey: dayKeyFromIso(iso), ...blank() }; });
    const totals = blank();

    // Sent = Received + Hopper Pending + Critical Lost (every sent lead is in exactly one bucket).
    leadsSubset.forEach(r => {
        if (!dailyMap[r.dayIso]) dailyMap[r.dayIso] = { iso: r.dayIso, dayKey: r.dayKey, ...blank() };
        const day = dailyMap[r.dayIso];
        const v: Verdict = r.verdict;
        day.sent++; totals.sent++;
        if (v.status === "FOUND") {
            day.found++; totals.found++;
            if (r.receivedViaHopper) { day.foundViaHopper++; totals.foundViaHopper++; }
            if (r.receivedViaMaxAttempt) { day.foundViaMaxAttempt++; totals.foundViaMaxAttempt++; }
            return;
        }
        day.lost++; totals.lost++;
        if (v.reason === REASON_NO_LOG) { day.noLog++; totals.noLog++; }
        else { day.notFinal++; totals.notFinal++; }
        if (r.isCriticalLost) { day.criticalLost++; totals.criticalLost++; }
        else { day.hopperPending++; totals.hopperPending++; }
        if (r.callbackPending) { day.callbackPending++; totals.callbackPending++; }   // subset of Hopper Pending
    });

    const dailySummary = Object.values(dailyMap).sort((a: any, b: any) =>
        a.iso < b.iso ? -1 : a.iso > b.iso ? 1 : 0);

    return { totals, dailySummary };
}

/** Latest dialer hopper upload: DialShree lead_id -> hopper status. A missing table reads as empty. */
async function loadHopper(pool: any): Promise<{ statusById: Map<string, string>; rows: number; uploadedAt: string | null }> {
    try {
        const [rows]: any = await pool.execute(`SELECT lead_id, status, created_at FROM ${HOPPER_TABLE}`);
        const statusById = new Map<string, string>();
        let latest = 0;
        for (const r of rows as any[]) {
            const id = norm(r.lead_id);
            if (id) statusById.set(id, norm(r.status));
            latest = Math.max(latest, toMs(r.created_at));
        }
        return { statusById, rows: statusById.size, uploadedAt: latest ? safeDateStr(new Date(latest)) : null };
    } catch (e: any) {
        console.warn("[dialshree-lead-lost] hopper table not readable:", e?.message);
        return { statusById: new Map(), rows: 0, uploadedAt: null };
    }
}

/** Hopper status "x" means the dialer has finished the lead. */
export const isHopperDone = (status: string) => status.trim().toLowerCase() === "x";

// ─── Reconciliation ───────────────────────────────────────────────────────────

/** Reconciles every lead sent in [startIso, endExclusiveIso) (IST calendar days) against
 *  the received call logs. Computed fresh on every call (no cache). */
export async function reconcileDialShree(pool: any, startIso: string, endExclusiveIso: string, lastDayIso: string, mode: Mode = "an", statusRules?: StatusRules) {
    const startDate = `${startIso} 00:00:00`;
    const endDate = `${endExclusiveIso} 00:00:00`; // exclusive

    // a. Sent rows: in window, code_status = success, oldest first
    // Sent and received are independent: fetch them in parallel on the pool.
    // Received uses the indexed Timestamp column (a 2-day buffer covers calls whose
    // actual_time is a little earlier than their Timestamp); the exact per-send
    // time check still happens below. Rows with a NULL Timestamp are picked up
    // by the second branch.
    const [[sentRowsAll], [rcvRows], hopper, rules]: any = await Promise.all([pool.execute(`
        SELECT
            s.id AS sent_row_id,
            s.lead_id AS enquiry_id,
            s.name_of_client,
            s.mobile,
            s.email_id,
            s.subjects,
            s.website_name AS company,
            s.data_source,
            s.campaign_name,
            s.timestamp_sent_not_sent AS generate_timestamp,
            s.response_result
        FROM dialshree_kairali_sent s
        WHERE s.timestamp_sent_not_sent >= ?
          AND s.timestamp_sent_not_sent < ?
          AND s.lead_id IS NOT NULL AND s.lead_id <> ''
          AND s.response_result REGEXP '"status"[[:space:]]*:[[:space:]]*true'
        ORDER BY generate_timestamp ASC, s.id ASC
    `, [startDate, endDate]),
    pool.execute(`
        SELECT
            sl_no, lead_id, Name_of_Client, Mobile,
            actual_time, send_lead_Date_Time, call_recording_duration,
            Full_Disposition, Followup, IVR_URL, latest_recording_url,
            lead_category, Timestamp,
            call_Count, callback_datetime, dailshreestatus, campaign_name
        FROM lead_fms
        WHERE sheet_name = ? AND Timestamp >= DATE_SUB(?, INTERVAL 2 DAY)
        UNION ALL
        SELECT
            sl_no, lead_id, Name_of_Client, Mobile,
            actual_time, send_lead_Date_Time, call_recording_duration,
            Full_Disposition, Followup, IVR_URL, latest_recording_url,
            lead_category, Timestamp,
            call_Count, callback_datetime, dailshreestatus, campaign_name
        FROM lead_fms
        WHERE sheet_name = ? AND Timestamp IS NULL AND actual_time >= ?
    `, [RECEIVED_SHEET, startDate, RECEIVED_SHEET, startDate]),
    loadHopper(pool),
    statusRules ? Promise.resolve(statusRules) : loadStatusRules()]);
    const statusModule: StatusRules = rules;

    // Only rows whose response_result JSON has status:true count as Sent.
    const sentRows = (sentRowsAll as any[]).filter(r =>
        isDelivered(r.response_result));

    // b. Index by enquiry id (MATCH_MODE = ENQUIRY_ID). Lists stay in ascending send order.
    const byEnquiryId = new Map<string, any[]>();
    const allLeads: any[] = [];
    const companiesSet = new Set<string>();

    (sentRows as any[]).forEach(r => {
        const enq = norm(r.enquiry_id);
        const sentDate = new Date(r.generate_timestamp);
        const sentMs = sentDate.getTime();
        const dayIso = isoDayIST(sentDate);

        const comp = mapCompany(norm(r.company), norm(r.data_source), norm(r.campaign_name));
        const ds = norm(r.data_source);
        if (comp) companiesSet.add(comp);

        const item = {
            sent_row_id: Number(r.sent_row_id) || 0,
            id: enq,
            sentTaskId: "",
            name_of_client: r.name_of_client || "",
            mobile: r.mobile || "",
            email_id: r.email_id || "",
            subjects: r.subjects || "",
            company: comp,
            data_source: ds,
            campaign_name: r.campaign_name || "",
            dialer_lead_id: dialerLeadId(r.response_result),
            sent_date: safeDateStr(r.generate_timestamp),
            sentMs,
            dayIso,
            dayKey: dayKeyFromIso(dayIso),
            logs: [] as LogItem[],
            verdict: null as Verdict | null,
            daysPending: 0,
            minutesToReceive: null as number | null,
            isCriticalLost: false,
            receivedViaHopper: false,
            hopperStatus: null as string | null,
        };

        allLeads.push(item);
        if (enq) {
            if (!byEnquiryId.has(enq)) byEnquiryId.set(enq, []);
            byEnquiryId.get(enq)!.push(item);
        }
    });

    // d. Attribute every log to the latest send whose time is <= the log time
    const agreement = { total: 0, agree: 0 };

    (rcvRows as any[]).forEach(r => {
        const initialId = norm(r.lead_id);
        if (!initialId) return;
        const candidates = byEnquiryId.get(initialId);
        if (!candidates || candidates.length === 0) return;

        const tsMs = toMs(r.actual_time || r.Timestamp);
        // The latest send at or before the call. A call whose time is before every send (e.g. a shifted
        // actual_time) still belongs to this lead id: it goes to the first send instead of being dropped.
        let best: any = candidates[0];
        for (let i = candidates.length - 1; i >= 0; i--) {
            if (candidates[i].sentMs <= tsMs) {
                best = candidates[i];
                break;
            }
        }

        const cls = classifyLog(r, mode);

        agreement.total++;
        agreement.agree++;

        best.logs.push({
            rowId: Number(r.sl_no) || 0,
            lead_id: r.lead_id || "",
            initial_id: r.lead_id || "",
            rcvTaskId: "",
            taskIdMatch: false,
            tsMs,
            callStartMs: toMs(r.actual_time),
            callEndMs: toMs(r.send_lead_Date_Time || r.actual_time),
            call_start_time: safeDateStr(r.actual_time),
            call_end_time: safeDateStr(r.send_lead_Date_Time || r.actual_time),
            duration_sec: Number(r.call_recording_duration) || 0,
            call_status: CLASS_LABEL[cls],
            outcome: r.Full_Disposition || "",
            followup_status: r.Followup || "",
            followup_required: r.Followup || "",
            calc_status: r.lead_category || "",
            ivr_url: r.latest_recording_url || r.IVR_URL || "",
            transcription_view_url: "",
            received_date: safeDateStr(r.actual_time || r.Timestamp),
            cls,
            classification: CLASS_LABEL[cls],
            callCount: r.call_Count === null || r.call_Count === undefined || r.call_Count === "" ? null : Number(r.call_Count),
            callbackMs: toMs(r.callback_datetime),
            callbackAt: safeDateStr(r.callback_datetime),
            dialerStatus: norm(r.dailshreestatus),
            campaign: norm(r.campaign_name),
        } as LogItem);
    });

    const nowMs = Date.now();

    // f. Per-lead verdict
    allLeads.forEach(r => {
        // Ascending by Call Start; logs with no start fall back to the log timestamp.
        r.logs.sort((a: LogItem, b: LogItem) =>
            ((a.callStartMs || a.tsMs) - (b.callStartMs || b.tsMs)) || (a.rowId - b.rowId));

        let verdict = classifyLead(r.logs);
        const hopperStatus = r.dialer_lead_id ? hopper.statusById.get(r.dialer_lead_id) : undefined;
        r.hopperStatus = hopperStatus ?? null;

        if (verdict.status === "LOST") {
            const last: LogItem | null = verdict.deciding;
            // status-module rule for the latest call: Campaign + dialer status, call_Count >= Attempt Maximum
            const maxAttempts = last && last.dialerStatus ? statusModule.maxByKey.get(statusKey(last.campaign, last.dialerStatus)) : undefined;
            if (hopperStatus !== undefined && isHopperDone(hopperStatus)) {
                // No final call disposition, but the dialer marks it done (status "x"): counted as Received.
                verdict = { status: "FOUND", reason: REASON_HOPPER_DONE, deciding: verdict.deciding };
                r.receivedViaHopper = true;
            } else if (last && maxAttempts !== undefined && last.callCount !== null && last.callCount >= maxAttempts) {
                // The max-attempt transfer (sendToNextStep) takes this lead over: counted as Received.
                verdict = { status: "FOUND", reason: `${REASON_MAX_ATTEMPT}: ${last.callCount}/${maxAttempts} calls, status ${last.dialerStatus}`, deciding: last };
                r.receivedViaMaxAttempt = true;
            } else if (last && last.callbackMs > nowMs) {
                // The dialer will call back at a future time: waiting, not lost.
                verdict = { status: "LOST", reason: `${REASON_CALLBACK} for ${last.callbackAt}`, deciding: last };
                r.callbackPending = true;
                r.isCriticalLost = false;
            } else {
                // Still in the hopper (will be called) = Hopper Pending; anything else = Critical Lost.
                r.isCriticalLost = hopperStatus === undefined;
            }
        }
        r.verdict = verdict;

        // Time to receive: leads closed by a final call only, send -> deciding log's Call End (else log timestamp)
        if (verdict.status === "FOUND" && !r.receivedViaHopper && !r.receivedViaMaxAttempt && verdict.deciding) {
            const endMs = verdict.deciding.callEndMs || verdict.deciding.tsMs;
            if (endMs && endMs >= r.sentMs) {
                r.minutesToReceive = Math.round((endMs - r.sentMs) / 60000);
                r.daysPending = Math.floor((endMs - r.sentMs) / 86400000);
            }
        } else {
            r.daysPending = Math.max(0, Math.floor((nowMs - r.sentMs) / 86400000));
        }
    });

    const { totals, dailySummary } = aggregateTotals(allLeads, startIso, lastDayIso);

    return {
        startDate,
        endDate,
        totals,
        dailySummary,
        leads: allLeads,
        companies: Array.from(companiesSet).sort(),
        dispositions: Array.from(new Set(allLeads.map(r => r.verdict?.deciding?.outcome).filter(Boolean) as string[])).sort((a, b) => a.localeCompare(b)),
        methodAgreement: agreement,
        hopper: { rows: hopper.rows, uploadedAt: hopper.uploadedAt },
        statusModule: { loaded: statusModule.loaded, rules: statusModule.maxByKey.size, error: statusModule.error ?? null },
    };
}

/** The lead shape the page and the email work with (what the API returns per lead). */
export function toPublicLead(r: any) {
    const v: Verdict = r.verdict;
    const d = v.deciding;
    return {
        id: r.id,
        sentTaskId: r.sentTaskId,
        name_of_client: r.name_of_client,
        mobile: r.mobile,
        email_id: r.email_id,
        subjects: r.subjects,
        company: r.company,
        data_source: r.data_source,
        campaign_name: r.campaign_name,
        dialerLeadId: r.dialer_lead_id as string,
        sent_date: r.sent_date,
        dayKey: r.dayKey,
        status: v.status,
        reason: v.reason,
        // Unresolved leads: still in the dialer hopper (will be called) or Critical Lost.
        retryStage: (v.status === "LOST" ? (r.isCriticalLost ? "CRITICAL_LOST" : "HOPPER_PENDING") : null) as "CRITICAL_LOST" | "HOPPER_PENDING" | null,
        receivedViaHopper: Boolean(r.receivedViaHopper),
        receivedViaMaxAttempt: Boolean(r.receivedViaMaxAttempt),
        callbackPending: Boolean(r.callbackPending),
        callbackAt: d && r.callbackPending ? d.callbackAt : "",
        hopperStatus: r.hopperStatus as string | null,
        callCount: r.logs.length,
        receivedCount: r.logs.length,
        receivedStatuses: r.logs.length === 0
            ? "No Log"
            : Array.from(new Set(r.logs.map((l: LogItem) => l.classification))).join(", "),
        receivedDate: d ? d.received_date : "",
        minutesToReceive: r.minutesToReceive,
        daysPending: r.daysPending,
        deciding: d ? {
            call_start_time: d.call_start_time,
            call_end_time: d.call_end_time,
            duration_sec: d.duration_sec,
            call_status: d.call_status,
            outcome: d.outcome,
            followup_status: d.followup_status,
            classification: d.classification,
            calculated_qualification_status: d.calc_status,
            ivr_url: d.ivr_url,
            transcription_view_url: d.transcription_view_url,
        } : null,
    };
}

export type PublicLead = ReturnType<typeof toPublicLead>;
