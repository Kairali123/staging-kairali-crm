// DialShree "status-module" rules (Campaign + Status -> Attempt Maximum), read from the same Google Sheet tab
// the Apps Script `sendToNextStep` uses to move max-attempt leads to the user's Main sheet. One source of truth:
// when ops edit the tab, the transfer and the Lead Lost report change together.
import { google } from "googleapis";

// DialShree-Kairali-Received sheet; override with DIALSHREE_STATUS_MODULE_SHEET_ID if it ever moves.
const DEFAULT_SHEET_ID = "1Lit2DRGvg8lTXKROuEHLF9Rt3PUhpSDFM1_U9RPRgRE";
const RANGE = "'status-module'!A1:F";
const CACHE_MS = 5 * 60 * 1000;

export interface StatusRules {
    /** "CAMPAIGN|STATUS" -> Attempt Maximum */
    maxByKey: Map<string, number>;
    loaded: boolean;
    error?: string;
}

/** Same key as the Apps Script statusKey_: trimmed, upper case. */
export function statusKey(campaign: unknown, status: unknown): string {
    return `${String(campaign ?? "").trim().toUpperCase()}|${String(status ?? "").trim().toUpperCase()}`;
}

/** Rows (header first) -> rules. Same validity test as the Apps Script readStatusRules_: a rule needs
 *  Campaign, Status, Attempt Maximum > 0, Transfer To (User) and Sheet Id, i.e. only rules the
 *  transfer actually acts on. Columns are found by header name. */
export function parseStatusRules(rows: unknown[][]): Map<string, number> {
    const out = new Map<string, number>();
    if (!rows.length) return out;
    const h = rows[0].map(c => String(c ?? "").trim().toLowerCase());
    const col = (name: string) => h.indexOf(name);
    const iC = col("campaign"), iS = col("status"), iM = col("attempt maximum"), iU = col("transfer to (user)"), iId = col("sheet id");
    if ([iC, iS, iM, iU, iId].some(i => i < 0)) return out;
    for (const r of rows.slice(1)) {
        const cell = (i: number) => String(r[i] ?? "").trim();
        const max = Number(cell(iM));
        if (!cell(iC) || !cell(iS) || !(max > 0) || !cell(iU) || !cell(iId)) continue;
        out.set(statusKey(cell(iC), cell(iS)), max);
    }
    return out;
}

let cache: { at: number; value: StatusRules } | null = null;

/** Never throws: a sheet that cannot be read gives { loaded: false } and the report runs without the rule. */
export async function loadStatusRules(): Promise<StatusRules> {
    if (cache && Date.now() - cache.at < CACHE_MS) return cache.value;
    let value: StatusRules;
    try {
        if (!process.env.GOOGLE_SERVICE_ACCOUNT_JSON) throw new Error("GOOGLE_SERVICE_ACCOUNT_JSON not set");
        const auth = new google.auth.GoogleAuth({
            credentials: JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON),
            scopes: ["https://www.googleapis.com/auth/spreadsheets.readonly"],
        });
        const sheets = google.sheets({ version: "v4", auth });
        const res = await sheets.spreadsheets.values.get({
            spreadsheetId: process.env.DIALSHREE_STATUS_MODULE_SHEET_ID || DEFAULT_SHEET_ID,
            range: RANGE,
            valueRenderOption: "UNFORMATTED_VALUE",
        }, { timeout: 12000 });
        value = { maxByKey: parseStatusRules((res.data.values ?? []) as unknown[][]), loaded: true };
    } catch (e: any) {
        console.warn("[dialshree-status-module] not loaded:", e?.message);
        value = { maxByKey: new Map(), loaded: false, error: String(e?.message || e) };
    }
    cache = { at: Date.now(), value };
    return value;
}
