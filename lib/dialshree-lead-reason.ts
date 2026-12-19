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
    retryStage?: "HOPPER_PENDING" | "CRITICAL_LOST" | null;
    receivedViaHopper?: boolean;
    receivedViaMaxAttempt?: boolean;
    callbackPending?: boolean;
    callbackAt?: string;
    reason?: string;
    hopperStatus?: string | null;
    callCount: number;
    daysPending: number;
    deciding: { call_start_time: string; outcome: string } | null;
}

/** Plain-language reason for the lead's bucket; "" for a lead closed by a final call. */
export function leadReason(lead: LeadReasonInput): string {
    if (lead.status === "FOUND") {
        if (lead.receivedViaMaxAttempt) {
            return `No final call disposition, but the lead reached the status-module attempt limit (${(lead.reason || "").replace(/^Max attempts reached \(status-module\): /, "")}), so it moves to the user's sheet and is counted as RECEIVED.`;
        }
        return lead.receivedViaHopper
            ? "No final call disposition was received, but the latest dialer hopper file marks this lead as done (status \"x\"), so it is counted as RECEIVED."
            : "";
    }
    const d = lead.deciding;
    const why = !d
        ? "Lead was sent to DialShree, but no call log has been received for it yet."
        : `${lead.callCount} call log${lead.callCount === 1 ? "" : "s"} received, but the latest call (${fmtDateTime(d.call_start_time)}) ended with outcome "${d.outcome || "blank"}", which is not a final disposition.`;
    const where = lead.callbackPending
        ? `The dialer has a callback scheduled for ${fmtDateTime(lead.callbackAt)}, so it is waiting to be called: HOPPER PENDING.`
        : lead.retryStage === "CRITICAL_LOST"
        ? `It is not in the latest dialer hopper file, so it will not be called again: CRITICAL LOST (${lead.daysPending} day${lead.daysPending === 1 ? "" : "s"} since sent).`
        : `It is still in the dialer hopper (status "${lead.hopperStatus || "blank"}"), so it is waiting to be called: HOPPER PENDING.`;
    return `${why} ${where}`;
}
