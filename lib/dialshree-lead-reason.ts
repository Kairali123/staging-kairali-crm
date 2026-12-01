// Shared by the DialShree Lead Lost page (client), its CSV export and the email alert (server).
// Keep this file free of server-only imports so the client page can use it.

const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-11-10T16:47:30" -> "10-Nov-2026 16:47:30" (same DD-Mon-YYYY style as the Sent Date). */
export function fmtDateTime(v?: string | null): string {
    if (!v) return "—";
    const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/);
    if (!m) return String(v);
    return `${m[3]}-${MONTHS_SHORT[Number(m[2]) - 1]}-${m[1]} ${m[4]}:${m[5]}:${m[6] ?? "00"}`;
}

export interface LeadReasonInput {
    status: "FOUND" | "LOST";
    retryStage?: "RETRY_PENDING" | "CRITICAL_LOST" | null;
    callCount: number;
    daysPending: number;
    deciding: { call_start_time: string; outcome: string } | null;
}

/** Plain-language reason a lead is Retry Pending / Critical Lost; "" for Received. */
export function leadReason(lead: LeadReasonInput): string {
    if (lead.status === "FOUND") return "";
    const d = lead.deciding;
    const why = !d
        ? "Lead was sent to DialShree, but no call log has been received for it yet."
        : `${lead.callCount} call log${lead.callCount === 1 ? "" : "s"} received, but the latest call (${fmtDateTime(d.call_start_time)}) ended with outcome "${d.outcome || "blank"}", which is not a final disposition — and no later call with a final outcome has happened.`;
    const age = lead.retryStage === "CRITICAL_LOST"
        ? `72+ hours have passed since it was sent (${lead.daysPending} day${lead.daysPending === 1 ? "" : "s"}), so it is marked CRITICAL LOST.`
        : "Less than 72 hours since it was sent, so it is still RETRY PENDING.";
    return `${why} ${age}`;
}
