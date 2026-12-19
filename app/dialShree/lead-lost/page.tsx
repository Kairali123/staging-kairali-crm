"use client";

import { useState, useMemo, useEffect, useCallback, useRef } from "react";
import { fmtDateTime, leadReason } from "@/lib/dialshree-lead-reason";
import { HOPPER_COLUMNS, HOPPER_MAX_ROWS, mapHeaders } from "@/lib/dialshree-hopper";

// ─── Types ────────────────────────────────────────────────────────────────────

interface DecidingLog {
    call_start_time: string;
    call_end_time: string;
    duration_sec: number;
    call_status: string;
    outcome: string;
    followup_status: string;
    classification: string;
    ivr_url: string;
    transcription_view_url: string;
}

interface ReconciledLead {
    id: string;
    dialerLeadId?: string;
    sentTaskId: string;
    name_of_client: string;
    mobile: string;
    email_id: string;
    subjects: string;
    company: string;
    data_source: string;
    campaign_name: string;
    sent_date: string;
    dayKey: string;
    status: "FOUND" | "LOST";
    reason: string;
    // Unresolved leads only: still in the dialer hopper (will be called) or Critical Lost.
    retryStage?: "HOPPER_PENDING" | "CRITICAL_LOST" | null;
    // Received because the hopper file marks it done (status "x"), not by a final call.
    receivedViaHopper?: boolean;
    // Received because the status-module attempt limit was reached (max-attempt transfer).
    receivedViaMaxAttempt?: boolean;
    // Hopper Pending because a future callback is scheduled.
    callbackPending?: boolean;
    callbackAt?: string;
    hopperStatus?: string | null;
    callCount: number;
    daysPending: number;
    deciding: DecidingLog | null;
}

interface ExportLog {
    log_id: number;
    log_time: string;
    call_start_time: string;
    call_end_time: string;
    duration_sec: number;
    outcome: string;
    classification: string;
    followup: string;
    lead_category: string;
    recording_url: string;
}

interface DailySummaryRow {
    dayKey: string;
    sent: number;
    found: number;
    lost: number;
    noLog: number;
    notFinal: number;
    hopperPending: number;
    criticalLost: number;
    foundViaHopper?: number;
    foundViaMaxAttempt?: number;
    callbackPending?: number;
}

interface Totals {
    sent: number;
    found: number;
    lost: number;
    noLog: number;
    notFinal: number;
    hopperPending: number;
    criticalLost: number;
    foundViaHopper?: number;
    foundViaMaxAttempt?: number;
    callbackPending?: number;
}

interface CallLogItem {
    id: number;
    lead_id: string;
    initial_id: string;
    client_name: string;
    mobile: string;
    call_start_time: string;
    call_end_time: string;
    duration_sec: number;
    call_status: string;
    call_type: string;
    call_end_reason: string;
    final_call_status: string;
    outcome: string;
    followup_status: string;
    followup_required: string;
    followup_time: string;
    ivr_url: string;
    transcription_view_url: string;
    remarks?: string;
    doer?: string;
    classification: "Completed" | "Pending";
    timestamp: string;
}

function verdictLabel(l: ReconciledLead): string {
    if (l.status === "FOUND") return "RECEIVED";
    return l.retryStage === "CRITICAL_LOST" ? "CRITICAL LOST" : "HOPPER PENDING";
}

function verdictColors(l: ReconciledLead): { bg: string; fg: string; solid: string } {
    if (l.status === "FOUND") return { bg: "#dcfce7", fg: "#15803d", solid: "#059669" };
    return l.retryStage === "CRITICAL_LOST"
        ? { bg: "#fee2e2", fg: "#dc2626", solid: "#dc2626" }
        : { bg: "#fef3c7", fg: "#b45309", solid: "#d97706" };
}

/** A hopper file cell as the upload API expects it (dates as "YYYY-MM-DD HH:MM:SS"). */
function hopperCell(v: unknown): string {
    if (v instanceof Date && !isNaN(v.getTime())) {
        const p = (n: number) => String(n).padStart(2, "0");
        return `${v.getFullYear()}-${p(v.getMonth() + 1)}-${p(v.getDate())} ${p(v.getHours())}:${p(v.getMinutes())}:${p(v.getSeconds())}`;
    }
    const s = String(v ?? "").trim();
    const m = s.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/);
    return m ? `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}:${m[6] ?? "00"}` : s;
}

// ─── Months Generator ─────────────────────────────────────────────────────────

function getAvailableMonths() {
    const list: { label: string; value: string }[] = [];
    const now = new Date();
    for (let i = 0; i < 12; i++) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, "0");
        const label = d.toLocaleDateString("en-US", { month: "long", year: "numeric" });
        list.push({ label, value: `${y}-${m}` });
    }
    return list;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fmtPct(num: number, den: number): string {
    if (!den || den === 0 || !num || num === 0) return "0%";
    const pct = (num / den) * 100;
    return pct % 1 === 0 ? `${pct}%` : `${pct.toFixed(1)}%`;
}

function Th({ children, style, colSpan, rowSpan }: { children: React.ReactNode; style?: React.CSSProperties; colSpan?: number; rowSpan?: number }) {
    return (
        <th
            colSpan={colSpan}
            rowSpan={rowSpan}
            style={{
                padding: "10px 12px",
                fontSize: 10.5,
                fontWeight: 700,
                color: "rgba(255,255,255,.9)",
                textTransform: "uppercase",
                letterSpacing: ".6px",
                whiteSpace: "nowrap",
                textAlign: "left",
                borderRight: "1px solid rgba(255,255,255,.08)",
                ...style
            }}
        >
            {children}
        </th>
    );
}

function Td({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) {
    return (
        <td style={{
            padding: "9px 12px",
            fontSize: 12,
            color: "#374151",
            borderRight: "1px solid #f1f5f9",
            whiteSpace: "nowrap",
            verticalAlign: "middle",
            ...style
        }}>
            {children}
        </td>
    );
}

function KPICard({ label, value, icon, bg, color, sub, highlight, solidBg }: {
    label: string; value: number | string; icon: string; bg: string; color: string; sub?: string; highlight?: boolean; solidBg?: string;
}) {
    const cardBg = highlight ? (solidBg || color) : bg;
    return (
        <div style={{
            background: cardBg,
            border: `1.5px solid ${highlight ? "rgba(0,0,0,0.06)" : color + "33"}`,
            borderRadius: 14,
            padding: "16px 20px",
            display: "flex",
            flexDirection: "column",
            gap: 4,
            flex: 1,
            minWidth: 160,
            boxShadow: highlight ? `0 4px 18px ${color}40` : "0 2px 8px rgba(0,0,0,0.03)"
        }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <div style={{ fontSize: 10.5, fontWeight: 700, color: highlight ? "rgba(255,255,255,.9)" : color, textTransform: "uppercase", letterSpacing: ".8px" }}>
                    {label}
                </div>
                <span style={{ fontSize: 20 }}>{icon}</span>
            </div>
            <div style={{ fontSize: 32, fontWeight: 800, color: highlight ? "#fff" : "#111827", lineHeight: 1.1, marginTop: 4 }}>
                {value}
            </div>
            {sub && (
                <div style={{ fontSize: 11, color: highlight ? "rgba(255,255,255,.9)" : color, fontWeight: 600, marginTop: 4 }}>
                    {sub}
                </div>
            )}
        </div>
    );
}

function Pagination({ total, page, perPage, onPage, onPerPage }: {
    total: number; page: number; perPage: number; onPage: (p: number) => void; onPerPage: (n: number) => void;
}) {
    const totalPages = Math.max(1, Math.ceil(total / perPage));
    const from = total === 0 ? 0 : (page - 1) * perPage + 1;
    const to = Math.min(page * perPage, total);
    const [goInput, setGoInput] = useState("");
    const handleGo = () => {
        const n = parseInt(goInput);
        if (!isNaN(n) && n >= 1 && n <= totalPages) {
            onPage(n);
            setGoInput("");
        }
    };

    const pages: (number | "…")[] = [];
    if (totalPages <= 7) {
        for (let i = 1; i <= totalPages; i++) pages.push(i);
    } else {
        pages.push(1);
        if (page > 3) pages.push("…");
        for (let i = Math.max(2, page - 1); i <= Math.min(totalPages - 1, page + 1); i++) pages.push(i);
        if (page < totalPages - 2) pages.push("…");
        pages.push(totalPages);
    }

    const btn = (label: React.ReactNode, onClick: () => void, disabled: boolean, active = false, key?: string) => (
        <button
            key={key}
            onClick={onClick}
            disabled={disabled}
            style={{
                height: 30,
                minWidth: 30,
                padding: "0 8px",
                border: active ? "none" : "1px solid #e2e8f0",
                borderRadius: 6,
                fontSize: 12,
                fontWeight: active ? 700 : 500,
                cursor: disabled ? "not-allowed" : "pointer",
                background: active ? "#4f46e5" : disabled ? "#f8fafc" : "#fff",
                color: active ? "#fff" : disabled ? "#cbd5e1" : "#374151"
            }}
        >
            {label}
        </button>
    );

    return (
        <div style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 10,
            padding: "10px 16px",
            borderTop: "1px solid #f1f5f9",
            background: "#fafbfe"
        }}>
            <div style={{ fontSize: 12, color: "#64748b" }}>
                Showing <strong style={{ color: "#1e2a4a" }}>{from}–{to}</strong> of <strong style={{ color: "#1e2a4a" }}>{total}</strong> leads
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                {btn("«", () => onPage(1), page === 1, false, "first")}
                {btn("‹", () => onPage(page - 1), page === 1, false, "prev")}
                {pages.map((p, i) => p === "…" ? (
                    <span key={`e${i}`} style={{ fontSize: 12, color: "#94a3b8", padding: "0 4px" }}>…</span>
                ) : (
                    btn(p, () => onPage(p as number), false, p === page, `p${p}`)
                ))}
                {btn("›", () => onPage(page + 1), page === totalPages, false, "next")}
                {btn("»", () => onPage(totalPages), page === totalPages, false, "last")}
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: "#64748b" }}>
                <span>Rows:</span>
                <select
                    value={perPage}
                    onChange={e => { onPerPage(Number(e.target.value)); onPage(1); }}
                    style={{ height: 28, padding: "0 6px", border: "1px solid #e2e8f0", borderRadius: 6, fontSize: 12, background: "#fff" }}
                >
                    {[10, 25, 50, 100].map(n => <option key={n} value={n}>{n}</option>)}
                </select>
                <input
                    type="number"
                    value={goInput}
                    onChange={e => setGoInput(e.target.value)}
                    onKeyDown={e => e.key === "Enter" && handleGo()}
                    placeholder="Go"
                    style={{ height: 28, width: 48, padding: "0 6px", border: "1px solid #e2e8f0", borderRadius: 6, fontSize: 12, textAlign: "center" }}
                />
                <button
                    onClick={handleGo}
                    style={{ height: 28, padding: "0 10px", borderRadius: 6, border: "none", background: "#4f46e5", color: "#fff", fontSize: 12, fontWeight: 700, cursor: "pointer" }}
                >
                    Go
                </button>
            </div>
        </div>
    );
}

// ─── Call Logs Modal ──────────────────────────────────────────────────────────

function CallLogsModal({
    lead,
    onClose
}: {
    lead: ReconciledLead;
    onClose: () => void;
}) {
    const [logs, setLogs] = useState<CallLogItem[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let active = true;
        setLoading(true);
        fetch(`/api/dialshree/lead-lost?view=lead_logs&enquiryId=${encodeURIComponent(lead.id)}&mode=an`)
            .then(r => r.json())
            .then(data => {
                if (active) {
                    setLogs(data.logs || []);
                    setLoading(false);
                }
            })
            .catch(err => {
                if (active) {
                    setError(err.message);
                    setLoading(false);
                }
            });
        return () => { active = false; };
    }, [lead]);

    return (
        <div style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.65)",
            zIndex: 1000,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 20
        }} onClick={onClose}>
            <div
                onClick={e => e.stopPropagation()}
                style={{
                    background: "#fff",
                    borderRadius: 16,
                    width: 1050,
                    maxWidth: "96vw",
                    maxHeight: "90vh",
                    display: "flex",
                    flexDirection: "column",
                    boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.25)",
                    overflow: "hidden"
                }}
            >
                {/* Header */}
                <div style={{
                    padding: "18px 24px",
                    background: "linear-gradient(135deg, #1e1b4b 0%, #312e81 100%)",
                    color: "#fff",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center"
                }}>
                    <div>
                        <div style={{ fontSize: 16, fontWeight: 800, display: "flex", alignItems: "center", gap: 8 }}>
                            <span>📞 Call Logs History</span>
                            <span style={{
                                fontSize: 11,
                                padding: "2px 8px",
                                borderRadius: 12,
                                background: verdictColors(lead).solid,
                                color: "#fff"
                            }}>
                                {verdictLabel(lead)}
                            </span>
                        </div>
                        <div style={{ fontSize: 12, color: "#cbd5e1", marginTop: 4 }}>
                            Lead ID: <strong style={{ color: "#fff" }}>{lead.id}</strong> | Client: {lead.name_of_client || "Unknown"} ({lead.mobile})
                        </div>
                    </div>
                    <button
                        onClick={onClose}
                        style={{
                            background: "rgba(255,255,255,0.15)",
                            border: "none",
                            color: "#fff",
                            fontSize: 18,
                            width: 32,
                            height: 32,
                            borderRadius: 8,
                            cursor: "pointer"
                        }}
                    >
                        ✕
                    </button>
                </div>

                {/* Body */}
                <div style={{ padding: "16px 20px", overflowY: "auto", flex: 1 }}>
                    {(lead.status !== "FOUND" || lead.receivedViaHopper || lead.receivedViaMaxAttempt) && (() => {
                        const critical = lead.retryStage === "CRITICAL_LOST";
                        const label = lead.status === "FOUND" ? "Received" : critical ? "Critical Lost" : "Hopper Pending";
                        return (
                            <div style={{
                                marginBottom: 14, padding: "10px 14px", borderRadius: 8, fontSize: 12.5, lineHeight: 1.5,
                                background: critical ? "#fef2f2" : "#fffbeb",
                                border: `1px solid ${critical ? "#fecaca" : "#fde68a"}`,
                                color: critical ? "#991b1b" : "#92400e",
                            }}>
                                <strong>Why {label}:</strong> {leadReason(lead)}
                            </div>
                        );
                    })()}
                    {loading && (
                        <div style={{ padding: 40, textAlign: "center", color: "#64748b" }}>
                            <div style={{
                                width: 32,
                                height: 32,
                                border: "3px solid #e2e8f0",
                                borderTopColor: "#4f46e5",
                                borderRadius: "50%",
                                animation: "spin 0.8s linear infinite",
                                margin: "0 auto 10px"
                            }} />
                            Loading received call logs...
                        </div>
                    )}

                    {error && (
                        <div style={{ padding: 20, background: "#fef2f2", color: "#991b1b", borderRadius: 8, textAlign: "center" }}>
                            ❌ Failed to load logs: {error}
                        </div>
                    )}

                    {!loading && !error && logs.length === 0 && (
                        <div style={{ padding: 48, textAlign: "center", color: "#64748b" }}>
                            <div style={{ fontSize: 36, marginBottom: 8 }}>📭</div>
                            <div style={{ fontSize: 14, fontWeight: 700, color: "#1e293b" }}>No received call logs found</div>
                            <div style={{ fontSize: 12, color: "#94a3b8", marginTop: 4 }}>
                                This lead was successfully sent to DialShree but no call records have been logged back yet
                                ({verdictLabel(lead)}).
                            </div>
                        </div>
                    )}

                    {!loading && !error && logs.length > 0 && (
                        <div style={{ overflowX: "auto" }}>
                            <table style={{ width: "100%", borderCollapse: "collapse" }}>
                                <thead>
                                    <tr style={{ background: "#1e293b" }}>
                                        <Th>S.No</Th>
                                        <Th>Call Start</Th>
                                        <Th>Duration</Th>
                                        <Th>Call Status</Th>
                                        <Th>Call Type</Th>
                                        <Th>Call End Reason</Th>
                                        <Th>Outcome</Th>
                                        <Th>Deciding Log?</Th>
                                        <Th>Doer</Th>
                                        <Th>Remarks</Th>
                                        <Th>Recording / Transcript</Th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {logs.map((log, idx) => {
                                        const isDeciding = !!lead.deciding && lead.deciding.call_start_time === log.call_start_time && lead.deciding.outcome === log.outcome;
                                        return (
                                            <tr
                                                key={log.id || idx}
                                                style={{
                                                    background: isDeciding ? "#f0fdf4" : idx % 2 === 0 ? "#fff" : "#f8fafc",
                                                    borderLeft: isDeciding ? "4px solid #16a34a" : "none"
                                                }}
                                            >
                                                <Td style={{ fontWeight: 600, color: "#94a3b8" }}>{idx + 1}</Td>
                                                <Td style={{ fontWeight: 600 }}>{fmtDateTime(log.call_start_time || log.timestamp)}</Td>
                                                <Td>{log.duration_sec ? `${log.duration_sec}s` : "0s"}</Td>
                                                <Td>
                                                    <span style={{
                                                        padding: "2px 8px",
                                                        borderRadius: 12,
                                                        fontSize: 11,
                                                        fontWeight: 600,
                                                        background: log.call_status.toLowerCase() === "completed" ? "#dcfce7" : "#f1f5f9",
                                                        color: log.call_status.toLowerCase() === "completed" ? "#166534" : "#475569"
                                                    }}>
                                                        {log.call_status || "—"}
                                                    </span>
                                                </Td>
                                                <Td>{log.call_type || "—"}</Td>
                                                <Td>{log.call_end_reason || "—"}</Td>
                                                <Td style={{ fontWeight: 600 }}>{log.outcome || "—"}</Td>
                                                <Td>
                                                    {isDeciding ? (
                                                        <span style={{
                                                            display: "inline-flex",
                                                            alignItems: "center",
                                                            gap: 4,
                                                            padding: "3px 9px",
                                                            borderRadius: 12,
                                                            fontSize: 11,
                                                            fontWeight: 800,
                                                            background: "#16a34a",
                                                            color: "#fff"
                                                        }}>
                                                            ⭐ DECIDING
                                                        </span>
                                                    ) : (
                                                        <span style={{ color: "#94a3b8" }}>—</span>
                                                    )}
                                                </Td>
                                                <Td style={{ fontWeight: 600 }}>{log.doer || <span style={{ color: "#94a3b8" }}>—</span>}</Td>
                                                <Td style={{ whiteSpace: "normal", minWidth: 220, maxWidth: 360, fontSize: 11.5 }}>
                                                    {log.remarks ? log.remarks : <span style={{ color: "#94a3b8" }}>—</span>}
                                                </Td>
                                                <Td>
                                                    <div style={{ display: "flex", gap: 6 }}>
                                                        {log.ivr_url && (
                                                            <a
                                                                href={log.ivr_url}
                                                                target="_blank"
                                                                rel="noopener noreferrer"
                                                                style={{
                                                                    fontSize: 11,
                                                                    color: "#2563eb",
                                                                    textDecoration: "none",
                                                                    padding: "2px 6px",
                                                                    background: "#eff6ff",
                                                                    borderRadius: 4,
                                                                    border: "1px solid #bfdbfe"
                                                                }}
                                                            >
                                                                🎵 Audio
                                                            </a>
                                                        )}
                                                        {log.transcription_view_url && (
                                                            <a
                                                                href={log.transcription_view_url}
                                                                target="_blank"
                                                                rel="noopener noreferrer"
                                                                style={{
                                                                    fontSize: 11,
                                                                    color: "#4f46e5",
                                                                    textDecoration: "none",
                                                                    padding: "2px 6px",
                                                                    background: "#eef2ff",
                                                                    borderRadius: 4,
                                                                    border: "1px solid #c7d2fe"
                                                                }}
                                                            >
                                                                📄 Transcript
                                                            </a>
                                                        )}
                                                        {!log.ivr_url && !log.transcription_view_url && (
                                                            <span style={{ color: "#94a3b8" }}>—</span>
                                                        )}
                                                    </div>
                                                </Td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>

                {/* Footer */}
                <div style={{
                    padding: "12px 24px",
                    background: "#f8fafc",
                    borderTop: "1px solid #e2e8f0",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center"
                }}>
                    <div style={{ fontSize: 11.5, color: "#64748b" }}>
                        Total Logs: <strong>{logs.length}</strong> | Deciding Log dictates the lead's final status.
                    </div>
                    <button
                        onClick={onClose}
                        style={{
                            padding: "6px 16px",
                            borderRadius: 6,
                            border: "1px solid #cbd5e1",
                            background: "#fff",
                            color: "#334155",
                            fontSize: 12,
                            fontWeight: 600,
                            cursor: "pointer"
                        }}
                    >
                        Close
                    </button>
                </div>
            </div>
        </div>
    );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function DialShreeLeadLostPage() {
    // ── Scope & Filters ───────────────────────────────────────────────────────
    const availableMonths = useMemo(() => getAvailableMonths(), []);
    const [selectedMonth, setSelectedMonth] = useState(availableMonths[0]?.value || "2026-09");
    const [dateMode, setDateMode] = useState<"month" | "custom">("month");
    const [customStart, setCustomStart] = useState("");
    const [customEnd, setCustomEnd] = useState("");

    const [activeTab, setActiveTab] = useState<"summary" | "leads" | "hopper" | "critical">("summary");

    const [selectedDay, setSelectedDay] = useState<string>("all");
    const [company, setCompany] = useState("all");
    const [disposition, setDisposition] = useState("all");
    const [search, setSearch] = useState("");
    const [debouncedSearch, setDebouncedSearch] = useState("");

    // ── Pagination ────────────────────────────────────────────────────────────
    const [page, setPage] = useState(1);
    const [perPage, setPerPage] = useState(25);

    // ── Data & Status ─────────────────────────────────────────────────────────
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const [windowInfo, setWindowInfo] = useState<{ label: string; startDate: string; endDate: string } | null>(null);
    const [totals, setTotals] = useState<Totals>({ sent: 0, found: 0, lost: 0, noLog: 0, notFinal: 0, hopperPending: 0, criticalLost: 0 });
    const [dailySummary, setDailySummary] = useState<DailySummaryRow[]>([]);
    const [leads, setLeads] = useState<ReconciledLead[]>([]);
    const [exporting, setExporting] = useState(false);
    const [pagination, setPagination] = useState({ total: 0, page: 1, perPage: 25, totalPages: 1 });
    const [companies, setCompanies] = useState<string[]>([]);
    const [dispositions, setDispositions] = useState<string[]>([]);

    // ── Inspect Lead Modal ────────────────────────────────────────────────────
    const [inspectedLead, setInspectedLead] = useState<ReconciledLead | null>(null);

    // ── Hopper File Upload (super admin) ──────────────────────────────────────
    // The dialer hopper file replaces the dailshree_hopper_leads table for everyone. A lead with
    // no final disposition is Hopper Pending while it is in that table (status other than "x"),
    // Received when its status is "x", and Critical Lost when it is not in the table.
    const [uploading, setUploading] = useState(false);
    const [uploadError, setUploadError] = useState<string | null>(null);
    const [uploadNote, setUploadNote] = useState<string | null>(null);
    const [hopperInfo, setHopperInfo] = useState<{ rows: number; uploadedAt: string | null } | null>(null);
    const [canUploadHopper, setCanUploadHopper] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const fetchLeads = useCallback((params: URLSearchParams) => fetch(`/api/dialshree/lead-lost?${params.toString()}`, { cache: "no-store" }), []);

    // Debounce search
    useEffect(() => {
        const h = setTimeout(() => setDebouncedSearch(search), 300);
        return () => clearTimeout(h);
    }, [search]);

    // Reset pagination on filter change. `skipFetchRef` stops the data effect below from firing
    // a second request for the old page number before the reset lands (nothing is cached server-side).
    const filterKey = [selectedMonth, dateMode, customStart, customEnd, selectedDay, company, disposition, debouncedSearch, activeTab].join("|");
    const lastFilterKeyRef = useRef(filterKey);
    const skipFetchRef = useRef(false);
    useEffect(() => {
        if (lastFilterKeyRef.current !== filterKey) {
            lastFilterKeyRef.current = filterKey;
            if (page !== 1) {
                skipFetchRef.current = true;
                setPage(1);
            }
        }
    }, [filterKey, page]);

    // Fetch Reconciliation Data
    const fetchData = useCallback(async (isRefresh = false) => {
        setLoading(true);
        setError(null);
        try {
            const params = new URLSearchParams();
            params.set("mode", "an");
            if (dateMode === "month") {
                params.set("month", selectedMonth);
            } else if (customStart && customEnd) {
                params.set("dateFrom", customStart);
                params.set("dateTo", customEnd);
            }

            if (isRefresh) params.set("refresh", "1");
            if (company !== "all") params.set("company", company);
            if (disposition !== "all") params.set("disposition", disposition);
            if (selectedDay !== "all") params.set("day", selectedDay);
            if (debouncedSearch) params.set("search", debouncedSearch);

            params.set("page", String(page));
            params.set("perPage", String(perPage));

            // Status tab filter
            if (activeTab === "hopper") params.set("status", "HOPPER_PENDING");
            else if (activeTab === "critical") params.set("status", "CRITICAL_LOST");

            const res = await fetchLeads(params);
            if (!res.ok) throw new Error(`HTTP error ${res.status}`);
            const data = await res.json();

            setWindowInfo(data.window);
            setTotals(data.totals);
            setDailySummary(data.dailySummary || []);
            setLeads(data.leads || []);
            setPagination(data.pagination);
            setCompanies(data.companies || []);
            setDispositions(data.dispositions || []);
            setHopperInfo(data.hopper || null);
            setCanUploadHopper(Boolean(data.canUploadHopper));
        } catch (e: any) {
            setError(e.message || "Failed to load reconciliation data");
        } finally {
            setLoading(false);
        }
    }, [dateMode, selectedMonth, customStart, customEnd, company, disposition, selectedDay, debouncedSearch, page, perPage, activeTab, fetchLeads]);

    useEffect(() => {
        if (skipFetchRef.current) {
            skipFetchRef.current = false;
            return;
        }
        fetchData();
    }, [fetchData]);

    // Clear filters
    const handleClearFilters = () => {
        setCompany("all");
        setDisposition("all");
        setSelectedDay("all");
        setSearch("");
        setDebouncedSearch("");
    };

    const hasActiveFilters = company !== "all" || disposition !== "all" || selectedDay !== "all" || search !== "";

    // Export Excel: 4 tabs (Sent Lead Summary, Lead-wise Call Logs, Last Disposition Summary,
    // Disposition-wise Log Summary) for the active filters. Logs are oldest first, so the last one
    // is the lead's latest call (ties broken by log ID, as in the reconciliation).
    const handleExportExcel = async () => {
        if (!leads.length || exporting) return;
        setExporting(true);
        try {
            // `leads` is only the current page; fetch every lead (with its logs) for the active filters.
            const params = new URLSearchParams();
            params.set("mode", "an");
            if (dateMode === "month") {
                params.set("month", selectedMonth);
            } else if (customStart && customEnd) {
                params.set("dateFrom", customStart);
                params.set("dateTo", customEnd);
            }
            if (company !== "all") params.set("company", company);
            if (disposition !== "all") params.set("disposition", disposition);
            if (selectedDay !== "all") params.set("day", selectedDay);
            if (debouncedSearch) params.set("search", debouncedSearch);
            if (activeTab === "hopper") params.set("status", "HOPPER_PENDING");
            else if (activeTab === "critical") params.set("status", "CRITICAL_LOST");
            params.set("perPage", "all");
            params.set("includeLogs", "1");
            const res = await fetchLeads(params);
            if (!res.ok) throw new Error(`Export failed (HTTP ${res.status})`);
            const allLeads: (ReconciledLead & { logs: ExportLog[] })[] = (await res.json()).leads || [];

            const NO_LOG = "No Log Received";
            const dispo = (o: string) => o.trim() || "(Blank)";
            const dt = (v: string) => (v ? fmtDateTime(v) : "");

            const summary = allLeads.map(l => {
                const last = l.logs[l.logs.length - 1];
                return [l.id, l.dialerLeadId || "", l.name_of_client, l.mobile, l.company, l.campaign_name, l.data_source,
                    dt(l.sent_date), l.logs.length, last ? dt(last.log_time) : "", last ? dispo(last.outcome) : NO_LOG,
                    verdictLabel(l), leadReason(l), l.daysPending];
            });
            const logRows = allLeads.flatMap(l => l.logs.map(g => [l.id, l.mobile, dt(l.sent_date), g.log_id, dt(g.log_time),
                dt(g.call_end_time), g.duration_sec, dispo(g.outcome), g.classification, g.followup, g.lead_category, g.recording_url]));

            // Tab 3: each lead counted once under its latest disposition.
            const byLast = new Map<string, { leads: number; logs: number }>();
            allLeads.forEach(l => {
                const key = l.logs.length ? dispo(l.logs[l.logs.length - 1].outcome) : NO_LOG;
                const row = byLast.get(key) || { leads: 0, logs: 0 };
                row.leads++; row.logs += l.logs.length;
                byLast.set(key, row);
            });
            // Tab 4: every log counted under its own disposition; unique leads per disposition.
            const byDispo = new Map<string, { logs: number; leads: Set<ReconciledLead> }>();
            allLeads.forEach(l => l.logs.forEach(g => {
                const key = dispo(g.outcome);
                const row = byDispo.get(key) || { logs: 0, leads: new Set<ReconciledLead>() };
                row.logs++; row.leads.add(l);
                byDispo.set(key, row);
            }));
            const lastRows = [...byLast].filter(([k]) => k !== NO_LOG).sort((a, b) => b[1].leads - a[1].leads).map(([k, v]) => [k, v.leads, v.logs]);
            if (byLast.has(NO_LOG)) lastRows.push([NO_LOG, byLast.get(NO_LOG)!.leads, 0]);
            const dispoRows = [...byDispo].sort((a, b) => b[1].logs - a[1].logs).map(([k, v]) => [k, v.logs, v.leads.size]);
            const total = (rows: any[][], cols: number[]) => ["Total", ...cols.map(c => rows.reduce((n, r) => n + r[c], 0))];

            const XLSX = await import("xlsx");
            const wb = XLSX.utils.book_new();
            const add = (name: string, header: string[], rows: any[][], widths: number[]) => {
                const ws = XLSX.utils.aoa_to_sheet([header, ...rows]);
                ws["!cols"] = widths.map(wch => ({ wch }));
                XLSX.utils.book_append_sheet(wb, ws, name);
            };
            add("Sent Lead Summary", ["Enquiry ID", "Dialer Lead ID", "Client Name", "Mobile", "Company", "Campaign", "Data Source", "Sent Date",
                "Total Logs Received", "Last Log Date", "Last Disposition", "Status", "Reason", "No. of Days"], summary,
                [14, 14, 22, 14, 14, 20, 16, 20, 10, 20, 26, 16, 40, 8]);
            add("Lead-wise Call Logs", ["Enquiry ID", "Mobile", "Sent Date", "Log ID", "Log Date", "Call End", "Duration (sec)",
                "Disposition", "Call Status", "Followup", "Lead Category", "Recording URL"], logRows,
                [14, 14, 20, 10, 20, 20, 10, 26, 12, 16, 16, 40]);
            add("Last Disposition Summary", ["Last Disposition", "Number of Leads", "Total Logs for These Leads"],
                [...lastRows, total(lastRows, [1, 2])], [30, 16, 24]);
            add("Disposition-wise Log Summary", ["Disposition", "Total Logs Received", "Unique Leads"],
                [...dispoRows, total(dispoRows, [1])], [30, 18, 14]);
            XLSX.writeFile(wb, `dialshree_lead_logs_${windowInfo?.label || "export"}.xlsx`);
        } catch (e: any) {
            setError(e.message || "Failed to export");
        }
        setExporting(false);
    };

    // Reads every selected hopper file (one per campaign, same format), merges them and replaces
    // the saved hopper table with the combined list in one save, then reloads.
    const handleHopperFiles = async (files: File[]) => {
        if (!files.length) return;
        const names = files.map(f => f.name).join(", ");
        if (!window.confirm(`Replace the saved hopper list with ${files.length} file${files.length === 1 ? "" : "s"} (${names})? This changes Hopper Pending / Critical Lost for everyone.`)) {
            if (fileInputRef.current) fileInputRef.current.value = "";
            return;
        }
        setUploading(true);
        setUploadError(null);
        setUploadNote(null);
        try {
            const XLSX = await import("xlsx");
            const rows: string[][] = [];
            const perFile: string[] = [];
            const missing = new Set<string>(HOPPER_COLUMNS.map(([c]) => c));
            // Parse every file first, so one bad file stops the whole upload before anything is saved.
            for (const file of files) {
                const wb = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: true });
                const sheet = wb.Sheets[wb.SheetNames[0]];
                if (!sheet) throw new Error(`${file.name}: the file has no sheets`);
                const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "" });
                if (!raw.length) throw new Error(`${file.name}: the file has no data rows`);
                let map: (string | undefined)[];
                try { map = mapHeaders(Object.keys(raw[0])); } catch (e: any) { throw new Error(`${file.name}: ${e.message}`); }
                HOPPER_COLUMNS.forEach(([c], i) => { if (map[i]) missing.delete(c); });
                for (const r of raw) rows.push(map.map(h => (h ? hopperCell(r[h]) : "")));
                perFile.push(`${file.name}: ${raw.length}`);
            }
            if (rows.length > HOPPER_MAX_ROWS) throw new Error(`The files have ${rows.length} rows together; the limit is ${HOPPER_MAX_ROWS}`);
            const body = JSON.stringify({ rows });
            // ponytail: one request; Vercel caps request bodies at ~4.5 MB (about 25k rows). Chunk if hopper files grow past that.
            if (body.length > 4_300_000) throw new Error(`The files are too large to save in one go (${rows.length} rows); upload fewer files or remove unused columns`);
            const res = await fetch("/api/dialshree/hopper", { method: "POST", headers: { "Content-Type": "application/json" }, body });
            const out = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(out.error || `Upload failed (HTTP ${res.status})`);
            setUploadNote(`Saved ${out.saved} hopper leads from ${files.length} file${files.length === 1 ? "" : "s"} (${perFile.join(", ")} rows): ${out.pending} still to be called, ${out.done} marked x${out.skipped ? `; ${out.skipped} duplicate or blank Lead ID rows skipped (a Lead ID in more than one file keeps its last row)` : ""}.${missing.size ? ` Columns not found in any file: ${[...missing].join(", ")}.` : ""}`);
            await fetchData(true);
        } catch (e: any) {
            setUploadError(e.message || "Failed to upload the hopper files");
        } finally {
            setUploading(false);
            if (fileInputRef.current) fileInputRef.current.value = "";
        }
    };

    // Calculate rates
    const returnRate = totals.sent > 0 ? ((totals.found / totals.sent) * 100).toFixed(1) : "0.0";
    const hopperPendingRate = totals.sent > 0 ? ((totals.hopperPending / totals.sent) * 100).toFixed(1) : "0.0";
    const criticalLostRate = totals.sent > 0 ? ((totals.criticalLost / totals.sent) * 100).toFixed(1) : "0.0";

    return (
        <div style={{ minHeight: "100vh", background: "#f0f4ff", padding: "20px 24px 60px" }}>

            {/* ── Page Header ─────────────────────────────────────────────────── */}
            <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", gap: 14, marginBottom: 20 }}>
                <div>
                    <div style={{ fontSize: 22, fontWeight: 800, color: "#1e1b4b", display: "flex", alignItems: "center", gap: 10 }}>
                        <span>🔴 DialShree Sent vs Received Reconciliation</span>
                    </div>
                    <div style={{ fontSize: 13, color: "#64748b", marginTop: 4 }}>
                        Reconciliation window: <strong style={{ color: "#312e81" }}>{windowInfo?.label || "Loading..."}</strong> | Sent = <strong>RECEIVED</strong> + <strong>HOPPER PENDING</strong> (still in the dialer hopper, will be called) + <strong>CRITICAL LOST</strong> (not in the hopper).
                    </div>
                    <div style={{ fontSize: 12, color: "#64748b", marginTop: 2 }}>
                        Hopper list: {hopperInfo?.rows ? <><strong>{hopperInfo.rows}</strong> leads, uploaded {hopperInfo.uploadedAt ? fmtDateTime(hopperInfo.uploadedAt) : "—"}</> : <strong style={{ color: "#dc2626" }}>not uploaded yet: every unresolved lead counts as Critical Lost</strong>}
                    </div>
                </div>

                {/* Scope selector & actions */}
                <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                    <div style={{ display: "flex", background: "#fff", border: "1.5px solid #e2e8f0", borderRadius: 8, padding: 2 }}>
                        <button
                            onClick={() => setDateMode("month")}
                            style={{
                                padding: "6px 12px",
                                borderRadius: 6,
                                border: "none",
                                fontSize: 12,
                                fontWeight: 700,
                                cursor: "pointer",
                                background: dateMode === "month" ? "#4f46e5" : "transparent",
                                color: dateMode === "month" ? "#fff" : "#475569"
                            }}
                        >
                            Month
                        </button>
                        <button
                            onClick={() => setDateMode("custom")}
                            style={{
                                padding: "6px 12px",
                                borderRadius: 6,
                                border: "none",
                                fontSize: 12,
                                fontWeight: 700,
                                cursor: "pointer",
                                background: dateMode === "custom" ? "#4f46e5" : "transparent",
                                color: dateMode === "custom" ? "#fff" : "#475569"
                            }}
                        >
                            Custom Range
                        </button>
                    </div>

                    {dateMode === "month" ? (
                        <select
                            value={selectedMonth}
                            onChange={e => setSelectedMonth(e.target.value)}
                            style={{
                                height: 36,
                                padding: "0 12px",
                                border: "1.5px solid #c7d2fe",
                                borderRadius: 8,
                                fontSize: 13,
                                fontWeight: 600,
                                background: "#fff",
                                color: "#1e1b4b",
                                outline: "none",
                                cursor: "pointer"
                            }}
                        >
                            {availableMonths.map(m => (
                                <option key={m.value} value={m.value}>{m.label}</option>
                            ))}
                        </select>
                    ) : (
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                            <input
                                type="date"
                                value={customStart}
                                onChange={e => setCustomStart(e.target.value)}
                                style={{ height: 36, padding: "0 8px", border: "1.5px solid #c7d2fe", borderRadius: 8, fontSize: 12 }}
                            />
                            <span style={{ fontSize: 12, color: "#64748b" }}>to</span>
                            <input
                                type="date"
                                value={customEnd}
                                onChange={e => setCustomEnd(e.target.value)}
                                style={{ height: 36, padding: "0 8px", border: "1.5px solid #c7d2fe", borderRadius: 8, fontSize: 12 }}
                            />
                        </div>
                    )}

                    <button
                        onClick={() => fetchData(true)}
                        disabled={loading}
                        style={{
                            height: 36,
                            padding: "0 14px",
                            border: "1.5px solid #e2e8f0",
                            borderRadius: 8,
                            fontSize: 12.5,
                            fontWeight: 600,
                            cursor: loading ? "wait" : "pointer",
                            background: "#fff",
                            color: "#374151"
                        }}
                    >
                        {loading ? "⏳ Syncing…" : "🔄 Refresh"}
                    </button>

                    <button
                        onClick={handleExportExcel}
                        disabled={loading || exporting || leads.length === 0}
                        style={{
                            height: 36,
                            padding: "0 14px",
                            border: "none",
                            borderRadius: 8,
                            fontSize: 12.5,
                            fontWeight: 700,
                            cursor: loading ? "not-allowed" : "pointer",
                            background: "#059669",
                            color: "#fff"
                        }}
                    >
                        {exporting ? "⏳ Exporting…" : "📥 Export Excel"}
                    </button>

                    {canUploadHopper && <>
                    <input
                        ref={fileInputRef}
                        type="file"
                        accept=".xlsx,.xls,.csv"
                        multiple
                        style={{ display: "none" }}
                        onChange={e => handleHopperFiles(Array.from(e.target.files || []))}
                    />
                    <button
                        onClick={() => fileInputRef.current?.click()}
                        disabled={uploading}
                        title="Select all campaign hopper files together; they replace the saved hopper list for everyone"
                        style={{
                            height: 36,
                            padding: "0 14px",
                            border: "none",
                            borderRadius: 8,
                            fontSize: 12.5,
                            fontWeight: 700,
                            cursor: uploading ? "wait" : "pointer",
                            background: "#4f46e5",
                            color: "#fff"
                        }}
                    >
                        {uploading ? "⏳ Uploading…" : "📂 Upload Hopper Files"}
                    </button>
                    </>}
                </div>
            </div>

            {/* ── Reconciliation KPI Cards ───────────────────────────────────── */}
            <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginBottom: 20 }}>
                <KPICard
                    label="Sent"
                    value={loading ? "…" : totals.sent}
                    icon="📤"
                    bg="#eff6ff"
                    color="#1d4ed8"
                    sub="Total records sent to DialShree"
                />
                <div style={{
                    background: "#f0fdf4",
                    border: "1.5px solid #15803d33",
                    borderRadius: 14,
                    padding: "16px 20px",
                    display: "flex",
                    flexDirection: "column",
                    flex: 1.4,
                    minWidth: 260,
                    boxShadow: "0 2px 8px rgba(0,0,0,0.03)"
                }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                        <div style={{ fontSize: 10.5, fontWeight: 700, color: "#15803d", textTransform: "uppercase", letterSpacing: ".8px" }}>
                            Received
                        </div>
                        <span style={{ fontSize: 20 }}>✅</span>
                    </div>
                    <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginTop: 4 }}>
                        <div style={{ fontSize: 32, fontWeight: 800, color: "#111827", lineHeight: 1.1 }}>
                            {loading ? "…" : totals.found}
                        </div>
                        <div style={{ fontSize: 11, color: "#15803d", fontWeight: 600 }}>
                            {returnRate}% of Sent
                        </div>
                    </div>
                    {!loading && (totals.foundViaMaxAttempt ?? 0) > 0 && (
                        <div style={{ fontSize: 10.5, color: "#15803d", marginTop: 2 }}>
                            incl. {totals.foundViaMaxAttempt} max-attempt
                        </div>
                    )}
                </div>
                <KPICard
                    label="Hopper Pending"
                    value={loading ? "…" : totals.hopperPending}
                    icon="⏳"
                    bg="#fffbeb"
                    color="#d97706"
                    solidBg="linear-gradient(135deg, #f59e0b 0%, #d97706 100%)"
                    sub={`${hopperPendingRate}% of Sent · in the dialer hopper, will be called${(totals.callbackPending ?? 0) > 0 ? ` · incl. ${totals.callbackPending} future callback` : ""}`}
                    highlight={totals.hopperPending > 0}
                />
                <KPICard
                    label="Critical Lost"
                    value={loading ? "…" : totals.criticalLost}
                    icon="⚠️"
                    bg="#fef2f2"
                    color="#dc2626"
                    solidBg="linear-gradient(135deg, #ef4444 0%, #dc2626 100%)"
                    sub={`${criticalLostRate}% of Sent · no final outcome, not in the hopper`}
                    highlight={totals.criticalLost > 0}
                />
            </div>

            {/* ── Hopper Upload Result ──────────────────────────────────────── */}
            {uploadError && (
                <div style={{ padding: "12px 16px", background: "#fef2f2", color: "#991b1b", borderRadius: 10, marginBottom: 16, border: "1px solid #fecaca", fontSize: 13 }}>
                    ❌ <strong>Upload Error:</strong> {uploadError}
                </div>
            )}
            {uploadNote && (
                <div style={{ padding: "12px 16px", background: "#f0fdf4", color: "#166534", borderRadius: 10, marginBottom: 16, border: "1px solid #bbf7d0", fontSize: 13 }}>
                    ✅ {uploadNote}
                </div>
            )}

            {/* ── View Mode Tabs ─────────────────────────────────────────────── */}
            <div style={{
                display: "flex",
                gap: 4,
                borderBottom: "2px solid #e2e8f0",
                marginBottom: 16,
                paddingBottom: 2
            }}>
                <button
                    onClick={() => setActiveTab("summary")}
                    style={{
                        padding: "10px 18px",
                        borderRadius: "8px 8px 0 0",
                        border: "none",
                        fontSize: 13,
                        fontWeight: 700,
                        cursor: "pointer",
                        background: activeTab === "summary" ? "#fff" : "transparent",
                        color: activeTab === "summary" ? "#1e1b4b" : "#64748b",
                        borderBottom: activeTab === "summary" ? "3px solid #4f46e5" : "none",
                        boxShadow: activeTab === "summary" ? "0 -2px 6px rgba(0,0,0,0.02)" : "none"
                    }}
                >
                    📊 Daily Summary (DialShree)
                </button>
                <button
                    onClick={() => setActiveTab("leads")}
                    style={{
                        padding: "10px 18px",
                        borderRadius: "8px 8px 0 0",
                        border: "none",
                        fontSize: 13,
                        fontWeight: 700,
                        cursor: "pointer",
                        background: activeTab === "leads" ? "#fff" : "transparent",
                        color: activeTab === "leads" ? "#1e1b4b" : "#64748b",
                        borderBottom: activeTab === "leads" ? "3px solid #4f46e5" : "none"
                    }}
                >
                    📋 Sent Leads Reconciliation (DialShree)
                </button>
                <button
                    onClick={() => setActiveTab("hopper")}
                    style={{
                        padding: "10px 18px",
                        borderRadius: "8px 8px 0 0",
                        border: "none",
                        fontSize: 13,
                        fontWeight: 700,
                        cursor: "pointer",
                        background: activeTab === "hopper" ? "#fff" : "transparent",
                        color: activeTab === "hopper" ? "#d97706" : "#64748b",
                        borderBottom: activeTab === "hopper" ? "3px solid #d97706" : "none"
                    }}
                >
                    ⏳ Hopper Pending ({totals.hopperPending})
                </button>
                <button
                    onClick={() => setActiveTab("critical")}
                    style={{
                        padding: "10px 18px",
                        borderRadius: "8px 8px 0 0",
                        border: "none",
                        fontSize: 13,
                        fontWeight: 700,
                        cursor: "pointer",
                        background: activeTab === "critical" ? "#fff" : "transparent",
                        color: activeTab === "critical" ? "#dc2626" : "#64748b",
                        borderBottom: activeTab === "critical" ? "3px solid #dc2626" : "none"
                    }}
                >
                    ⚠️ Critical Lost ({totals.criticalLost})
                </button>
            </div>

            {/* ── Sub-Filters & Search Bar ───────────────────────────────────── */}
            <div style={{
                background: "#fff",
                borderRadius: 14,
                border: "1px solid #e5e7eb",
                padding: "14px 18px",
                marginBottom: 16,
                boxShadow: "0 1px 4px rgba(0,0,0,0.03)"
            }}>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center", justifyContent: "space-between" }}>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", flex: 1 }}>
                        {/* Search Input */}
                        <div style={{ position: "relative", minWidth: 260, flex: "1 1 260px" }}>
                            <input
                                type="text"
                                value={search}
                                onChange={e => setSearch(e.target.value)}
                                placeholder="Search client name, phone, email, lead ID…"
                                style={{
                                    width: "100%",
                                    height: 36,
                                    paddingLeft: 34,
                                    paddingRight: 10,
                                    border: "1.5px solid #e2e8f0",
                                    borderRadius: 8,
                                    fontSize: 12.5,
                                    outline: "none"
                                }}
                            />
                            <span style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "#94a3b8" }}>🔍</span>
                        </div>

                        {/* Company Filter */}
                        <select
                            value={company}
                            onChange={e => setCompany(e.target.value)}
                            style={{ height: 36, padding: "0 10px", border: "1.5px solid #e2e8f0", borderRadius: 8, fontSize: 12.5, background: "#fff" }}
                        >
                            <option value="all">All Companies</option>
                            {companies.map(c => <option key={c} value={c}>{c}</option>)}
                        </select>

                        {/* Data Source Filter */}
                        <select
                            value={disposition}
                            onChange={e => setDisposition(e.target.value)}
                            style={{ height: 36, padding: "0 10px", border: "1.5px solid #e2e8f0", borderRadius: 8, fontSize: 12.5, background: "#fff" }}
                        >
                            <option value="all">All Dispositions</option>
                            <option value="NO_CALL">No Call Logged</option>
                            {dispositions.map(s => <option key={s} value={s}>{s}</option>)}
                        </select>

                        {/* Day filter indicator if set */}
                        {selectedDay !== "all" && (
                            <span style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 6,
                                padding: "4px 10px",
                                borderRadius: 16,
                                background: "#ede9fe",
                                color: "#5b21b6",
                                fontSize: 12,
                                fontWeight: 600
                            }}>
                                Filtered Day: {selectedDay}
                                <button
                                    onClick={() => setSelectedDay("all")}
                                    style={{ border: "none", background: "transparent", color: "#5b21b6", cursor: "pointer", fontWeight: 700 }}
                                >
                                    ✕
                                </button>
                            </span>
                        )}

                    </div>

                    {hasActiveFilters && (
                        <button
                            onClick={handleClearFilters}
                            style={{
                                height: 32,
                                padding: "0 12px",
                                borderRadius: 6,
                                border: "1px solid #fecaca",
                                background: "#fef2f2",
                                color: "#b91c1c",
                                fontSize: 11.5,
                                fontWeight: 700,
                                cursor: "pointer"
                            }}
                        >
                            ✕ Clear Filters
                        </button>
                    )}
                </div>
            </div>

            {/* ── Error Banner ─────────────────────────────────────────────────── */}
            {error && (
                <div style={{ padding: "16px 20px", background: "#fef2f2", color: "#991b1b", borderRadius: 10, marginBottom: 16, border: "1px solid #fecaca" }}>
                    ❌ <strong>Reconciliation Error:</strong> {error}
                    <button onClick={() => fetchData(true)} style={{ marginLeft: 12, padding: "4px 10px", borderRadius: 6, border: "none", background: "#dc2626", color: "#fff", cursor: "pointer" }}>Retry</button>
                </div>
            )}

            {/* ── Loading Spinner ──────────────────────────────────────────────── */}
            {loading && !error && (
                <div style={{ background: "#fff", borderRadius: 14, padding: "60px 20px", textAlign: "center", color: "#64748b", boxShadow: "0 1px 6px rgba(0,0,0,0.04)" }}>
                    <div style={{
                        width: 40,
                        height: 40,
                        border: "4px solid #e2e8f0",
                        borderTopColor: "#4f46e5",
                        borderRadius: "50%",
                        animation: "spin 0.8s linear infinite",
                        margin: "0 auto 14px"
                    }} />
                    <div style={{ fontSize: 14, fontWeight: 700, color: "#1e1b4b" }}>Reconciling DialShree leads and call logs…</div>
                    <div style={{ fontSize: 12, color: "#94a3b8", marginTop: 4 }}>Matching Sent lead IDs with Received call logs for {windowInfo?.label || "the period"}</div>
                </div>
            )}

            {/* ── TAB 1: DAILY SUMMARY (KServe) ────────────────────────────────── */}
            {!loading && !error && activeTab === "summary" && (
                <div style={{ background: "#fff", borderRadius: 14, border: "1px solid #e5e7eb", overflow: "hidden", boxShadow: "0 1px 8px rgba(0,0,0,0.04)" }}>
                    <div style={{ padding: "14px 20px", background: "linear-gradient(90deg, #f8fafc 0%, #fff 100%)", borderBottom: "1px solid #e2e8f0", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <div>
                            <div style={{ fontSize: 14, fontWeight: 800, color: "#1e1b4b" }}>📊 Daily Summary — {windowInfo?.label}</div>
                            <div style={{ fontSize: 11.5, color: "#64748b", marginTop: 2 }}>
                                Daily breakdown: Sent = Received + Hopper Pending + Critical Lost.
                            </div>
                        </div>
                        <div style={{ fontSize: 12, color: "#64748b" }}>
                            Total Days: <strong>{dailySummary.length}</strong>
                        </div>
                    </div>

                    <div style={{ overflowX: "auto" }}>
                        <table style={{ width: "100%", borderCollapse: "collapse" }}>
                            <thead>
                                <tr style={{ background: "#1e1b4b" }}>
                                    <Th>Date</Th>
                                    <Th style={{ textAlign: "right" }}>Total Sent</Th>
                                    <Th style={{ textAlign: "right" }}>Received</Th>
                                    <Th style={{ textAlign: "right" }}>Hopper Pending</Th>
                                    <Th style={{ textAlign: "right" }}>Critical Lost</Th>
                                    <Th style={{ textAlign: "center" }}>Action</Th>
                                </tr>
                            </thead>
                            <tbody>
                                {dailySummary.map((d, idx) => (
                                    <tr
                                        key={d.dayKey}
                                        style={{
                                            background: selectedDay === d.dayKey ? "#eef2ff" : idx % 2 === 0 ? "#fff" : "#fafbfe"
                                        }}
                                    >
                                        <Td style={{ fontWeight: 700, color: "#1e293b" }}>{d.dayKey}</Td>
                                        <Td style={{ textAlign: "right", fontWeight: 700, color: "#1d4ed8" }}>{d.sent}</Td>
                                        <Td style={{ textAlign: "right", fontWeight: 700, color: "#15803d" }}>{d.found}</Td>
                                        {/* Hopper Pending */}
                                        <Td style={{ textAlign: "right", fontWeight: 700, color: d.hopperPending > 0 ? "#d97706" : "#64748b" }}>{d.hopperPending}</Td>
                                        {/* Critical Lost */}
                                        <Td style={{ textAlign: "right", fontWeight: 700, color: d.criticalLost > 0 ? "#dc2626" : "#64748b" }}>{d.criticalLost}</Td>
                                        <Td style={{ textAlign: "center" }}>
                                            <button
                                                onClick={() => {
                                                    setSelectedDay(d.dayKey);
                                                    setActiveTab("leads");
                                                }}
                                                style={{
                                                    fontSize: 11.5,
                                                    padding: "3px 10px",
                                                    borderRadius: 6,
                                                    border: "1px solid #c7d2fe",
                                                    background: "#eef2ff",
                                                    color: "#4f46e5",
                                                    fontWeight: 700,
                                                    cursor: "pointer"
                                                }}
                                            >
                                                View Leads →
                                            </button>
                                        </Td>
                                    </tr>
                                ))}
                            </tbody>
                            <tfoot>
                                <tr style={{ background: "#f1f5f9", borderTop: "2px solid #cbd5e1" }}>
                                    <Td style={{ fontWeight: 800, fontSize: 13, color: "#0f172a" }}>TOTAL</Td>
                                    <Td style={{ textAlign: "right", fontWeight: 800, fontSize: 13, color: "#1d4ed8" }}>{totals.sent}</Td>
                                    <Td style={{ textAlign: "right", fontWeight: 800, fontSize: 13, color: "#15803d" }}>{totals.found}</Td>
                                    {/* Hopper Pending Total */}
                                    <Td style={{ textAlign: "right", fontWeight: 800, fontSize: 13, color: totals.hopperPending > 0 ? "#d97706" : "#0f172a" }}>{totals.hopperPending}</Td>
                                    {/* Critical Lost Total */}
                                    <Td style={{ textAlign: "right", fontWeight: 800, fontSize: 13, color: totals.criticalLost > 0 ? "#dc2626" : "#64748b" }}>{totals.criticalLost}</Td>
                                    <Td style={{ textAlign: "center" }}>—</Td>
                                </tr>
                            </tfoot>
                        </table>
                    </div>
                </div>
            )}

            {/* ── TAB 2, 3, 4: RECONCILED LEADS TABLE (KServeLeads) ─────────────── */}
            {!loading && !error && activeTab !== "summary" && (
                <div style={{ background: "#fff", borderRadius: 14, border: "1px solid #e5e7eb", overflow: "hidden", boxShadow: "0 1px 8px rgba(0,0,0,0.04)" }}>
                    <div style={{
                        padding: "14px 20px",
                        background: activeTab === "hopper" || activeTab === "critical" ? "linear-gradient(90deg, #fef2f2 0%, #fff 100%)" : "linear-gradient(90deg, #f8fafc 0%, #fff 100%)",
                        borderBottom: "1px solid #e2e8f0",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center"
                    }}>
                        <div>
                            <div style={{ fontSize: 14, fontWeight: 800, color: "#1e1b4b" }}>
                                {activeTab === "hopper" ? "⏳ Hopper Pending Tracker" : activeTab === "critical" ? "⚠️ Critical Lost Tracker" : "📋 Sent Leads Reconciliation"}
                            </div>
                            <div style={{ fontSize: 11.5, color: "#64748b", marginTop: 2 }}>
                                {activeTab === "hopper"
                                    ? "Sent leads with no final disposition that are still in the dialer hopper (status other than \"x\"), so they will be called."
                                    : activeTab === "critical"
                                        ? "Sent leads with no final disposition that are not in the latest dialer hopper upload, so they will not be called again."
                                        : "Complete record of sent leads, showing final received status, call count, and deciding log outcome."}
                            </div>
                        </div>
                        <div style={{
                            fontSize: 12,
                            fontWeight: 700,
                            padding: "4px 12px",
                            borderRadius: 16,
                            background: activeTab === "hopper" || activeTab === "critical" ? "#fee2e2" : "#e0e7ff",
                            color: activeTab === "hopper" || activeTab === "critical" ? "#dc2626" : "#4338ca"
                        }}>
                            {pagination.total} leads found
                        </div>
                    </div>

                    {leads.length === 0 ? (
                        <div style={{ padding: 48, textAlign: "center", color: "#64748b" }}>
                            <div style={{ fontSize: 32, marginBottom: 8 }}>🔍</div>
                            <div style={{ fontSize: 14, fontWeight: 700, color: "#1e293b" }}>No leads match the selected criteria</div>
                            <div style={{ fontSize: 12, color: "#94a3b8", marginTop: 4 }}>Try clearing active filters or choosing a different date range.</div>
                        </div>
                    ) : (
                        <div style={{ overflowX: "auto" }}>
                            <table style={{ width: "100%", borderCollapse: "collapse" }}>
                                <thead>
                                    <tr style={{ background: activeTab === "hopper" || activeTab === "critical" ? "#7f1d1d" : "#1e1b4b" }}>
                                        <Th>S.No</Th>
                                        <Th>Sent Date</Th>
                                        <Th>Lead ID</Th>
                                        <Th>Dialer Sent Lead ID</Th>
                                        <Th>Client &amp; Phone</Th>
                                        <Th>Company &amp; Source</Th>
                                        <Th>Verdict</Th>
                                        <Th>Call Count</Th>
                                        <Th>Deciding Outcome</Th>
                                        <Th>Deciding Status</Th>
                                        <Th style={{ textAlign: "center" }}>Call History</Th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {leads.map((r, idx) => {
                                        const globalIdx = (page - 1) * perPage + idx + 1;
                                        return (
                                            <tr
                                                key={r.id + idx}
                                                style={{
                                                    background: idx % 2 === 0 ? "#fff" : "#fafbfe"
                                                }}
                                            >
                                                <Td style={{ fontWeight: 600, color: "#94a3b8" }}>{globalIdx}</Td>
                                                <Td style={{ fontWeight: 600 }}>{r.dayKey}</Td>
                                                <Td style={{ fontFamily: "monospace", fontSize: 11, color: "#2563eb" }}>{r.id}</Td>
                                                <Td style={{ fontFamily: "monospace", fontSize: 11, color: "#4338ca" }}>{r.dialerLeadId || <span style={{ color: "#94a3b8" }}>—</span>}</Td>
                                                <Td>
                                                    <div style={{ fontWeight: 700, color: "#111827" }}>{r.name_of_client || "—"}</div>
                                                    <div style={{ fontSize: 11, color: "#64748b" }}>{r.mobile || r.email_id || "—"}</div>
                                                </Td>
                                                <Td>
                                                    <div style={{ fontWeight: 600, color: "#374151" }}>{r.company || "—"}</div>
                                                    <div style={{ fontSize: 11, color: "#64748b" }}>{r.data_source || "—"}</div>
                                                </Td>
                                                <Td>
                                                    <span style={{
                                                        padding: "3px 9px",
                                                        borderRadius: 12,
                                                        fontSize: 11,
                                                        fontWeight: 800,
                                                        background: verdictColors(r).bg,
                                                        color: verdictColors(r).fg
                                                    }}>
                                                        {verdictLabel(r)}
                                                    </span>
                                                </Td>
                                                <Td style={{ textAlign: "center", fontWeight: 700, color: r.callCount > 0 ? "#1e293b" : "#94a3b8" }}>
                                                    {r.callCount}
                                                </Td>
                                                <Td style={{ fontWeight: 600, color: "#374151" }}>
                                                    {r.deciding ? r.deciding.outcome : <span style={{ color: "#94a3b8" }}>—</span>}
                                                </Td>
                                                <Td>
                                                    {r.deciding ? (
                                                        <span style={{
                                                            fontSize: 11,
                                                            padding: "2px 6px",
                                                            borderRadius: 4,
                                                            background: "#f1f5f9",
                                                            color: "#475569"
                                                        }}>
                                                            {r.deciding.call_status}
                                                        </span>
                                                    ) : (
                                                        <span style={{ color: "#94a3b8" }}>—</span>
                                                    )}
                                                </Td>
                                                <Td style={{ textAlign: "center" }}>
                                                    <button
                                                        onClick={() => setInspectedLead(r)}
                                                        style={{
                                                            padding: "4px 10px",
                                                            borderRadius: 6,
                                                            border: "1px solid #c7d2fe",
                                                            background: r.callCount > 0 ? "#eef2ff" : "#f8fafc",
                                                            color: r.callCount > 0 ? "#4f46e5" : "#94a3b8",
                                                            fontSize: 11.5,
                                                            fontWeight: 700,
                                                            cursor: "pointer"
                                                        }}
                                                    >
                                                        {r.callCount > 0 ? `View ${r.callCount} Log${r.callCount === 1 ? "" : "s"}` : "No Logs"}
                                                    </button>
                                                </Td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    )}

                    {/* Pagination Bar */}
                    <Pagination
                        total={pagination.total}
                        page={pagination.page}
                        perPage={pagination.perPage}
                        onPage={p => setPage(p)}
                        onPerPage={n => setPerPage(n)}
                    />
                </div>
            )}

            {/* ── Call Logs Inspector Modal ────────────────────────────────────── */}
            {inspectedLead && (
                <CallLogsModal
                    lead={inspectedLead}
                    onClose={() => setInspectedLead(null)}
                />
            )}
        </div>
    );
}
