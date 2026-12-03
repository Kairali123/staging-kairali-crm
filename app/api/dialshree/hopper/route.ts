import { NextRequest, NextResponse } from "next/server";
import { getPool } from "@/lib/db";
import { getSessionUserResult } from "@/lib/authz";
import { HOPPER_TABLE, isSuperAdmin } from "@/lib/dialshree-lead-lost";
import { HOPPER_COLUMNS, HOPPER_MAX_ROWS } from "@/lib/dialshree-hopper";

export const runtime = "nodejs";
export const maxDuration = 60;
const noStore = { "Cache-Control": "no-store" };

const INT_COLS = new Set(["order_no", "count", "age_days"]);
const DATE_COLS = new Set(["entry_date", "last_call_time"]);
const MAX_LEN: Record<string, number> = { source: 255, vendor_lead_code: 255, phone: 100, phone_code: 100, priority: 100, source_id: 100 };

function cell(col: string, v: unknown): string | number | null {
    const s = String(v ?? "").trim();
    if (!s) return null;
    if (INT_COLS.has(col)) { const n = Number(s.replace(/,/g, "")); return Number.isFinite(n) ? Math.trunc(n) : null; }
    if (DATE_COLS.has(col)) return /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(s) ? s : null;
    return s.slice(0, MAX_LEN[col] ?? 150);
}

/** Replaces the whole hopper table with the uploaded file (super admin only).
 *  Body: { rows: unknown[][] } — one array per row, in HOPPER_COLUMNS order. */
export async function POST(request: NextRequest) {
    const session = getSessionUserResult(request);
    if (session.state !== "valid" || !isSuperAdmin(session.user)) {
        return NextResponse.json({ error: "Only super admins can upload the hopper file" }, { status: 403, headers: noStore });
    }
    let body: any;
    try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid JSON body" }, { status: 400, headers: noStore }); }
    const raw = body?.rows;
    if (!Array.isArray(raw) || !raw.length) return NextResponse.json({ error: "The file has no rows" }, { status: 400, headers: noStore });
    if (raw.length > HOPPER_MAX_ROWS) return NextResponse.json({ error: `Too many rows (max ${HOPPER_MAX_ROWS})` }, { status: 400, headers: noStore });

    // One row per Lead ID (the table's unique key); a later row replaces an earlier one.
    const byId = new Map<string, (string | number | null)[]>();
    for (const r of raw) {
        if (!Array.isArray(r)) continue;
        const values = HOPPER_COLUMNS.map(([col], i) => cell(col, r[i]));
        const id = values[2];
        if (id) byId.set(String(id), values);
    }
    if (!byId.size) return NextResponse.json({ error: "No rows with a Lead ID" }, { status: 400, headers: noStore });

    const cols = HOPPER_COLUMNS.map(([c]) => `\`${c}\``).join(", ");
    const rows = [...byId.values()];
    const conn = await (await getPool()).getConnection();
    try {
        // Delete + insert in one transaction: on any error the previous upload stays as it was.
        await conn.beginTransaction();
        await conn.query(`DELETE FROM ${HOPPER_TABLE}`);
        for (let i = 0; i < rows.length; i += 500) {
            await conn.query(`INSERT INTO ${HOPPER_TABLE} (${cols}) VALUES ?`, [rows.slice(i, i + 500)]);
        }
        await conn.commit();
    } catch (e: any) {
        await conn.rollback().catch(() => {});
        console.error("[dialshree-hopper] upload failed:", e);
        return NextResponse.json({ error: "Saving the hopper file failed; the previous upload is unchanged." }, { status: 500, headers: noStore });
    } finally {
        conn.release();
    }
    const pending = rows.filter(r => String(r[7] ?? "").toLowerCase() !== "x").length;
    return NextResponse.json({ saved: rows.length, skipped: raw.length - rows.length, pending, done: rows.length - pending }, { headers: noStore });
}
