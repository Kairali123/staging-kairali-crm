// npx tsx --test scripts/dialshree-lead-lost-callback-max.test.ts
// DialShree Lead Lost: future callback -> Hopper Pending; status-module max attempt -> Received.
import test from "node:test";
import assert from "node:assert/strict";
import { reconcileDialShree, aggregateTotals, toPublicLead } from "../lib/dialshree-lead-lost";
import { parseStatusRules, statusKey } from "../lib/dialshree-status-module";
import { leadReason } from "../lib/dialshree-lead-reason";

const DAY = "2026-12-10";
const at = (h: number) => new Date(`${DAY}T${String(h).padStart(2, "0")}:00:00+05:30`);
const future = new Date(Date.now() + 2 * 86400000);
const past = new Date(Date.now() - 2 * 86400000);

let sl = 0;
const sent = (id: string) => ({
    sent_row_id: ++sl, enquiry_id: id, name_of_client: "T", mobile: "", email_id: "", subjects: "", company: "",
    data_source: "", campaign_name: "KTAHV SALES", generate_timestamp: at(9),
    response_result: JSON.stringify({ status: true, lead_id: "D-" + id }),
});
const log = (id: string, o: Record<string, unknown>) => ({
    sl_no: ++sl, lead_id: id, Name_of_Client: "T", Mobile: "", actual_time: at(10), send_lead_Date_Time: at(10),
    call_recording_duration: "10", Full_Disposition: "", Followup: "", IVR_URL: "", latest_recording_url: "",
    lead_category: "", Timestamp: at(10), call_Count: 1, callback_datetime: null, dailshreestatus: "", campaign_name: "KTAHV SALES", ...o,
});

const sentRows = ["FINAL", "MAX", "UNDER", "CB", "CBPAST", "BOTH", "HOPX", "NOLOG", "NORULE"].map(sent);
const rcvRows = [
    log("FINAL", { Full_Disposition: "Cold" }),
    log("MAX", { call_Count: 5, dailshreestatus: "b" }),                                  // 5 >= 5 -> Received
    log("UNDER", { call_Count: 4, dailshreestatus: "B" }),                                // 4 < 5 -> not max
    log("CB", { callback_datetime: future, dailshreestatus: "CB" }),                      // future callback
    log("CBPAST", { callback_datetime: past, dailshreestatus: "CB" }),                    // past callback -> no effect
    log("BOTH", { call_Count: 6, dailshreestatus: "B", callback_datetime: future }),      // max wins over callback
    log("HOPX", { call_Count: 9, dailshreestatus: "B" }),                                 // hopper "x" wins first
    log("NORULE", { call_Count: 99, dailshreestatus: "ZZ" }),                             // no rule for ZZ
    // an older call of MAX with a higher count does not matter: the latest call decides
    log("UNDER", { actual_time: at(8), Timestamp: at(8), call_Count: 50, dailshreestatus: "B" }),
];
const pool = {
    execute: async (sql: string) => {
        if (sql.includes("FROM dialshree_kairali_sent")) return [sentRows];
        if (sql.includes("FROM lead_fms")) return [rcvRows];
        if (sql.includes("dailshree_hopper_leads")) return [[{ lead_id: "D-HOPX", status: "x", created_at: at(11) }]];
        throw new Error("unexpected SQL");
    },
};
const rules = {
    loaded: true,
    maxByKey: parseStatusRules([
        ["Campaign", "Status", "Attempt Delay", "Attempt Maximum", "Transfer To (User)", "Sheet Id"],
        ["KTAHV SALES", "B", 14400, 5, "Zaki Ahmed", "SID"],
        [" ktahv sales ", "cb", 7200, 3, "Zaki Ahmed", "SID"],
        ["KTAHV SALES", "NA", 7200, 2, "", ""],            // no user/sheet: the transfer ignores it, so do we
    ]),
};

test("status-module rows parse like the Apps Script readStatusRules_", () => {
    assert.equal(rules.maxByKey.get(statusKey("KTAHV SALES", "B")), 5);
    assert.equal(rules.maxByKey.get(statusKey("ktahv sales", "CB")), 3);
    assert.equal(rules.maxByKey.has(statusKey("KTAHV SALES", "NA")), false);
    assert.equal(parseStatusRules([["x", "y"], ["a", "b"]]).size, 0, "missing headers -> no rules");
});

test("callback and max-attempt buckets", async () => {
    const r = await reconcileDialShree(pool, DAY, "2026-12-11", DAY, "an", rules);
    const get = (id: string) => r.leads.map(toPublicLead).find((l: any) => JSON.stringify(l).includes(`"D-${id}"`))!;

    assert.equal(get("FINAL").status, "FOUND");
    assert.equal(get("FINAL").receivedViaMaxAttempt, false);

    const max = get("MAX");
    assert.equal(max.status, "FOUND");
    assert.equal(max.receivedViaMaxAttempt, true);
    assert.match(max.reason, /5\/5 calls/);
    assert.equal(max.minutesToReceive ?? null, null, "max-attempt leads stay out of time-to-receive");
    assert.match(leadReason(max as any), /attempt limit/);

    assert.equal(get("UNDER").status, "LOST", "4 of 5: not yet (older call with count 50 does not decide)");
    assert.equal(get("UNDER").retryStage, "CRITICAL_LOST");

    const cb = get("CB");
    assert.equal(cb.status, "LOST");
    assert.equal(cb.retryStage, "HOPPER_PENDING", "future callback is Hopper Pending even when not in the hopper");
    assert.equal(cb.callbackPending, true);
    assert.match(leadReason(cb as any), /callback scheduled/);

    assert.equal(get("CBPAST").retryStage, "CRITICAL_LOST", "past callback changes nothing");
    assert.equal(get("BOTH").receivedViaMaxAttempt, true, "max attempt wins over a future callback");
    assert.equal(get("HOPX").receivedViaHopper, true, "hopper x keeps priority");
    assert.equal(get("HOPX").receivedViaMaxAttempt, false);
    assert.equal(get("NORULE").retryStage, "CRITICAL_LOST", "no matching rule -> unchanged");
    assert.equal(get("NOLOG").retryStage, "CRITICAL_LOST");

    const { totals } = aggregateTotals(r.leads, DAY, DAY);
    assert.deepEqual(
        { sent: totals.sent, found: totals.found, foundViaHopper: totals.foundViaHopper, foundViaMaxAttempt: totals.foundViaMaxAttempt,
          hopperPending: totals.hopperPending, callbackPending: totals.callbackPending, criticalLost: totals.criticalLost },
        { sent: 9, found: 4, foundViaHopper: 1, foundViaMaxAttempt: 2, hopperPending: 1, callbackPending: 1, criticalLost: 4 });
    assert.equal(totals.found + totals.hopperPending + totals.criticalLost, totals.sent, "every lead in exactly one bucket");
    assert.deepEqual(r.statusModule, { loaded: true, rules: 2, error: null });
});

test("status-module not loaded: report runs as before (no max-attempt, callback still applies)", async () => {
    const r = await reconcileDialShree(pool, DAY, "2026-12-11", DAY, "an", { loaded: false, maxByKey: new Map(), error: "x" });
    const { totals } = aggregateTotals(r.leads, DAY, DAY);
    assert.equal(totals.foundViaMaxAttempt, 0);
    assert.equal(totals.callbackPending, 2, "CB and BOTH both wait for their future callback");
});
