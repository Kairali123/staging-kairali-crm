// Dialer hopper file -> dailshree_hopper_leads columns. Client-safe (used by the page and the upload API).

/** Table columns in upload order, with the file headers each one accepts (compared lower case, letters and digits only). */
export const HOPPER_COLUMNS = [
    ["order_no", ["order", "orderno", "no", "sno"]],
    ["priority", ["priority"]],
    ["lead_id", ["leadid"]],
    ["list_id", ["listid"]],
    ["phone", ["phone", "phonenumber", "mobile"]],
    ["phone_code", ["phonecode"]],
    ["state", ["state"]],
    ["status", ["status"]],
    ["count", ["count", "calledcount", "callcount"]],
    ["source", ["source"]],
    ["vendor_lead_code", ["vendorleadcode", "vendorcode"]],
    ["source_id", ["sourceid"]],
    ["age_days", ["agedays", "age"]],
    ["entry_date", ["entrydate"]],
    ["last_call_time", ["lastcalltime", "lastlocalcalltime"]],
    ["rank", ["rank"]],
] as const;
export type HopperColumn = (typeof HOPPER_COLUMNS)[number][0];
export const HOPPER_MAX_ROWS = 50000;

export const headerKey = (h: string) => h.toLowerCase().replace(/[^a-z0-9]/g, "");

/** For each table column, the matching file header (or undefined). Throws when Lead ID or Status is missing. */
export function mapHeaders(headers: string[]): (string | undefined)[] {
    const map = HOPPER_COLUMNS.map(([, aliases]) => headers.find(h => (aliases as readonly string[]).includes(headerKey(h))));
    if (!map[2] || !map[7]) throw new Error('The file must have "Lead ID" and "Status" columns');
    return map;
}
