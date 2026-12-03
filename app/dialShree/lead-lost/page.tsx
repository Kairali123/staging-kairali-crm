"use client";

import { useState, useMemo, useEffect, useCallback, useRef } from "react";
import { fmtDateTime, leadReason } from "@/lib/dialshree-lead-reason";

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
    // Only meaningful when status === "LOST": which side of the 72-hour
    // threshold this unresolved lead falls on. A subset flag, not a
    // separate bucket — see Totals.criticalLost.
    retryStage?: "RETRY_PENDING" | "CRITICAL_LOST" | null;
    // True when an uploaded status file marks this unresolved lead as Hopper Pending
    // (it is then not counted as Retry Pending / Critical Lost).
    hopperPending?: boolean;
    hopperCompleted?: boolean;
    callCount: number;
    daysPending: number;
    deciding: DecidingLog | null;
}

interface DailySummaryRow {
    dayKey: string;
    sent: number;
    found: number;
    lost: number;
    noLog: number;
    notFinal: number;
    retryPending: number;
    criticalLost: number;
    hopperPending?: number;
    hopperCompleted?: number;
}

interface Totals {
    sent: number;
    found: number;
    lost: number;
    noLog: number;
    notFinal: number;
    retryPending: number;
    criticalLost: number;
    hopperPending?: number;
    hopperCompleted?: number;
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

interface UploadRow {
    leadId: string;
    status: string;
    fileName: string;
}

interface UploadRowResult extends UploadRow {
    result: "COMPLETED" | "HOPPER_PENDING" | "ALREADY_RECEIVED" | "NOT_MATCHED";
}

function verdictLabel(l: ReconciledLead): string {
    if (l.status === "FOUND") return "RECEIVED";
    if (l.hopperCompleted) return "HOPPER COMPLETED";
    if (l.hopperPending) return "HOPPER PENDING";
    return l.retryStage === "CRITICAL_LOST" ? "CRITICAL LOST" : "RETRY PENDING";
}

function verdictColors(l: ReconciledLead): { bg: string; fg: string; solid: string } {
    if (l.status === "FOUND") return { bg: "#dcfce7", fg: "#15803d", solid: "#059669" };
    if (l.hopperCompleted) return { bg: "#ccfbf1", fg: "#0f766e", solid: "#0d9488" };
    if (l.hopperPending) return { bg: "#e0f2fe", fg: "#0369a1", solid: "#0284c7" };
    return l.retryStage === "CRITICAL_LOST"
        ? { bg: "#fee2e2", fg: "#dc2626", solid: "#dc2626" }
        : { bg: "#fef3c7", fg: "#b45309", solid: "#d97706" };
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
                    {lead.status !== "FOUND" && !lead.hopperPending && !lead.hopperCompleted && (() => {
                        const critical = lead.retryStage === "CRITICAL_LOST";
                        return (
                            <div style={{
                                marginBottom: 14, padding: "10px 14px", borderRadius: 8, fontSize: 12.5, lineHeight: 1.5,
                                background: critical ? "#fef2f2" : "#fffbeb",
                                border: `1px solid ${critical ? "#fecaca" : "#fde68a"}`,
                                color: critical ? "#991b1b" : "#92400e",
                            }}>
                                <strong>Why {critical ? "Critical Lost" : "Retry Pending"}:</strong> {leadReason(lead)}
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
                                ({lead.hopperCompleted ? "HOPPER COMPLETED — marked completed in the uploaded status file" : lead.hopperPending ?"HOPPER PENDING — still in the dialer hopper per the uploaded status file" : lead.retryStage === "CRITICAL_LOST" ? "CRITICAL LOST — unresolved 72h+" : "RETRY PENDING"}).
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

    const [activeTab, setActiveTab] = useState<"summary" | "leads" | "retry" | "critical" | "hopper" | "hopperDone">("summary");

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
    const [totals, setTotals] = useState<Totals>({ sent: 0, found: 0, lost: 0, noLog: 0, notFinal: 0, retryPending: 0, criticalLost: 0 });
    const [dailySummary, setDailySummary] = useState<DailySummaryRow[]>([]);
    const [leads, setLeads] = useState<ReconciledLead[]>([]);
    const [exporting, setExporting] = useState(false);
    const [pagination, setPagination] = useState({ total: 0, page: 1, perPage: 25, totalPages: 1 });
    const [companies, setCompanies] = useState<string[]>([]);
    const [dispositions, setDispositions] = useState<string[]>([]);

    // ── Inspect Lead Modal ────────────────────────────────────────────────────
    const [inspectedLead, setInspectedLead] = useState<ReconciledLead | null>(null);

    // ── Status File Upload ────────────────────────────────────────────────────
    // One or more Excel/CSV files with "Lead ID" and "Status" columns. Every uploaded
    // Lead ID is sent to the API with each reload: status "x" (case-insensitive) as
    // completedIds, any other status as hopperIds. The API matches them against the
    // Dialer Sent Lead IDs of whichever date window is selected, reports those unresolved
    // leads as Hopper Completed / Hopper Pending instead of Retry Pending / Critical Lost,
    // and returns which IDs matched — so changing the date filter re-checks the files.
    // Rows are kept per Lead ID across all uploaded files; a later row replaces an earlier one.
    // Held in page state only — a page refresh clears it and the lost counts return.
    const [uploading, setUploading] = useState(false);
    const [uploadError, setUploadError] = useState<string | null>(null);
    const [uploadFiles, setUploadFiles] = useState<string[]>([]);
    // Content fingerprints of uploaded files, used to block uploading the same file twice.
    const [uploadFileKeys, setUploadFileKeys] = useState<string[]>([]);
    const [uploadRows, setUploadRows] = useState<UploadRow[]>([]);
    // From the API for the selected dates: uploaded IDs of unresolved (lost) leads, and of already-received leads.
    const [matchedUploadIds, setMatchedUploadIds] = useState<Set<string>>(new Set());
    const [receivedUploadIds, setReceivedUploadIds] = useState<Set<string>>(new Set());
    const fileInputRef = useRef<HTMLInputElement>(null);

    const completedIds = useMemo(
        () => uploadRows.filter(r => r.status.toLowerCase() === "x").map(r => r.leadId),
        [uploadRows]
    );
    const hopperIds = useMemo(
        () => uploadRows.filter(r => r.status.toLowerCase() !== "x").map(r => r.leadId),
        [uploadRows]
    );
    const hasHopperData = uploadRows.length > 0;
    const uploadResults: UploadRowResult[] = useMemo(() => uploadRows.map(r => ({
        ...r,
        result: matchedUploadIds.has(r.leadId)
            ? (r.status.toLowerCase() === "x" ? "COMPLETED" : "HOPPER_PENDING")
            : receivedUploadIds.has(r.leadId) ? "ALREADY_RECEIVED" : "NOT_MATCHED",
    })), [uploadRows, matchedUploadIds, receivedUploadIds]);
    // Only matched IDs are listed in the upload table; Not Matched ones are just counted.
    const matchedUploadResults = useMemo(
        () => uploadResults.filter(r => r.result !== "NOT_MATCHED"),
        [uploadResults]
    );
    const uploadCounts = useMemo(() => ({
        total: uploadResults.length,
        completed: uploadResults.filter(r => r.result === "COMPLETED").length,
        hopperPending: uploadResults.filter(r => r.result === "HOPPER_PENDING").length,
        alreadyReceived: uploadResults.filter(r => r.result === "ALREADY_RECEIVED").length,
        notMatched: uploadResults.filter(r => r.result === "NOT_MATCHED").length,
    }), [uploadResults]);

    // GET normally; POST with the uploaded IDs once any status file is loaded.
    const fetchLeads = useCallback((params: URLSearchParams) => {
        const url = `/api/dialshree/lead-lost?${params.toString()}`;
        return !hasHopperData
            ? fetch(url, { cache: "no-store" })
            : fetch(url, {
                method: "POST",
                cache: "no-store",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ hopperIds, completedIds }),
            });
    }, [hasHopperData, hopperIds, completedIds]);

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
            if (activeTab === "retry") {
                params.set("status", "RETRY_PENDING");
            } else if (activeTab === "critical") {
                params.set("status", "CRITICAL_LOST");
            } else if (activeTab === "hopper") {
                params.set("status", "HOPPER_PENDING");
            } else if (activeTab === "hopperDone") {
                params.set("status", "HOPPER_COMPLETED");
            }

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
            setMatchedUploadIds(new Set<string>(data.matchedUploadIds || []));
            setReceivedUploadIds(new Set<string>(data.receivedUploadIds || []));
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

    // Export CSV
    const handleExportCSV = async () => {
        if (!leads.length || exporting) return;
        setExporting(true);
        // `leads` is only the current page; fetch every lead for the active filters in one request.
        let allLeads: ReconciledLead[] = [];
        try {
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
            if (activeTab === "retry") params.set("status", "RETRY_PENDING");
            else if (activeTab === "critical") params.set("status", "CRITICAL_LOST");
            else if (activeTab === "hopper") params.set("status", "HOPPER_PENDING");
            else if (activeTab === "hopperDone") params.set("status", "HOPPER_COMPLETED");
            params.set("perPage", "all");
            const res = await fetchLeads(params);
            if (!res.ok) throw new Error(`Export failed (HTTP ${res.status})`);
            allLeads = (await res.json()).leads || [];
        } catch (e: any) {
            setError(e.message || "Failed to export");
            setExporting(false);
            return;
        }
        const headers = ["Lead ID", "Dialer Sent Lead ID", "Client Name", "Mobile", "Company", "Data Source", "Sent Date", "No. of Days", "Status", "Call Count", "Outcome", "Call Status", "Reason"];
        const rows = allLeads.map(l => [
            l.id,
            l.dialerLeadId,
            l.name_of_client,
            l.mobile,
            l.company,
            l.data_source,
            l.sent_date ? fmtDateTime(l.sent_date) : "",
            l.daysPending,
            verdictLabel(l),
            l.callCount,
            l.deciding ? l.deciding.outcome : "",
            l.deciding ? l.deciding.call_status : "",
            l.hopperCompleted ? "Marked completed in the dialer hopper (uploaded status file)"
                : l.hopperPending ? "Still in the dialer hopper (uploaded status file)" : leadReason(l)
        ]);
        const csvContent = [headers.join(","), ...rows.map(e => e.map(x => `"${String(x ?? "").replace(/"/g, '""')}"`).join(","))].join("\n");
        const url = URL.createObjectURL(new Blob(["﻿" + csvContent], { type: "text/csv;charset=utf-8;" }));
        const link = document.createElement("a");
        link.setAttribute("href", url);
        link.setAttribute("download", `dialshree_reconciliation_${windowInfo?.label || "export"}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setExporting(false);
    };

    const clearUploads = () => {
        setUploadRows([]);
        setUploadFiles([]);
        setUploadFileKeys([]);
        setMatchedUploadIds(new Set());
        setReceivedUploadIds(new Set());
        setUploadError(null);
        if (activeTab === "hopper" || activeTab === "hopperDone") setActiveTab("summary");
    };

    const handleStatusFiles = async (files: File[]) => {
        if (!files.length) return;
        setUploading(true);
        setUploadError(null);
        try {
            const XLSX = await import("xlsx");
            const norm = (s: string) => s.toLowerCase().replace(/[\s_-]+/g, "");

            // Skip files already uploaded (same contents, even if renamed) and repeats
            // within this selection. Without crypto.subtle (plain-http pages) fall back to
            // name + size + modified time.
            const fileKey = async (file: File, buf: ArrayBuffer) => {
                if (typeof crypto !== "undefined" && crypto.subtle) {
                    const hash = await crypto.subtle.digest("SHA-256", buf);
                    return Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, "0")).join("");
                }
                return `${file.name}|${file.size}|${file.lastModified}`;
            };
            const seenKeys = new Set(uploadFileKeys);
            const accepted: { file: File; buf: ArrayBuffer; key: string }[] = [];
            const skipped: string[] = [];
            for (const file of files) {
                const buf = await file.arrayBuffer();
                const key = await fileKey(file, buf);
                if (seenKeys.has(key)) { skipped.push(file.name); continue; }
                seenKeys.add(key);
                accepted.push({ file, buf, key });
            }
            if (!accepted.length) {
                throw new Error(`Already uploaded: ${skipped.join(", ")}`);
            }

            // Parse every new file first, so one bad file rejects the whole batch.
            const parsed: { fileName: string; leadId: string; status: string }[] = [];
            for (const { file, buf } of accepted) {
                const wb = XLSX.read(buf, { type: "array" });
                const sheet = wb.Sheets[wb.SheetNames[0]];
                if (!sheet) throw new Error(`${file.name}: the file has no sheets`);
                const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "" });
                if (!raw.length) throw new Error(`${file.name}: the file has no data rows`);
                const keys = Object.keys(raw[0]);
                const idKey = keys.find(k => norm(k) === "leadid");
                const statusKey = keys.find(k => norm(k) === "status");
                if (!idKey || !statusKey) throw new Error(`${file.name}: the file must have "Lead ID" and "Status" columns`);
                for (const r of raw) {
                    const leadId = String(r[idKey] ?? "").trim();
                    if (!leadId) continue;
                    parsed.push({ fileName: file.name, leadId, status: String(r[statusKey] ?? "").trim() });
                }
            }

            // Merge into the rows from earlier uploads, one row per Lead ID (later wins).
            // The new rows change fetchLeads, which reloads the data and the match.
            const byId = new Map(uploadRows.map(r => [r.leadId, r]));
            for (const p of parsed) {
                byId.delete(p.leadId); // re-insert so the latest row moves to the end
                byId.set(p.leadId, p);
            }
            setUploadRows(Array.from(byId.values()));
            setUploadFiles(prev => [...prev, ...accepted.map(a => a.file.name)]);
            setUploadFileKeys(prev => [...prev, ...accepted.map(a => a.key)]);
            if (skipped.length) setUploadError(`Skipped — already uploaded: ${skipped.join(", ")}`);
        } catch (e: any) {
            setUploadError(e.message || "Failed to read the file");
        } finally {
            setUploading(false);
            if (fileInputRef.current) fileInputRef.current.value = "";
        }
    };

    // Calculate rates
    const returnRate = totals.sent > 0 ? ((totals.found / totals.sent) * 100).toFixed(1) : "0.0";
    const retryPendingRate = totals.sent > 0 ? ((totals.retryPending / totals.sent) * 100).toFixed(1) : "0.0";
    const criticalLostRate = totals.retryPending > 0 ? ((totals.criticalLost / totals.retryPending) * 100).toFixed(1) : "0.0";

    return (
        <div style={{ minHeight: "100vh", background: "#f0f4ff", padding: "20px 24px 60px" }}>

            {/* ── Page Header ─────────────────────────────────────────────────── */}
            <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", gap: 14, marginBottom: 20 }}>
                <div>
                    <div style={{ fontSize: 22, fontWeight: 800, color: "#1e1b4b", display: "flex", alignItems: "center", gap: 10 }}>
                        <span>🔴 DialShree Sent vs Received Reconciliation</span>
                    </div>
                    <div style={{ fontSize: 13, color: "#64748b", marginTop: 4 }}>
                        Reconciliation window: <strong style={{ color: "#312e81" }}>{windowInfo?.label || "Loading..."}</strong> | Reports leads as <strong>RECEIVED</strong> or, while unresolved, <strong>RETRY PENDING</strong> — escalating to <strong>CRITICAL LOST</strong> once 72 hours have passed since sending.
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
                        onClick={handleExportCSV}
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
                        {exporting ? "⏳ Exporting…" : "📥 Export CSV"}
                    </button>

                    <input
                        ref={fileInputRef}
                        type="file"
                        accept=".xlsx,.xls,.csv"
                        multiple
                        style={{ display: "none" }}
                        onChange={e => handleStatusFiles(Array.from(e.target.files || []))}
                    />
                    <button
                        onClick={() => fileInputRef.current?.click()}
                        disabled={uploading}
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
                        {uploading ? "⏳ Reading…" : uploadFiles.length ? "📂 Upload More Files" : "📂 Upload Status Files"}
                    </button>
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
                </div>
                <KPICard
                    label="Retry Pending"
                    value={loading ? "…" : totals.retryPending}
                    icon="🔄"
                    bg="#fffbeb"
                    color="#d97706"
                    solidBg="linear-gradient(135deg, #f59e0b 0%, #d97706 100%)"
                    sub={`${retryPendingRate}% of Sent · not yet received`}
                    highlight={totals.retryPending > 0}
                />
                <KPICard
                    label="Critical Lost"
                    value={loading ? "…" : totals.criticalLost}
                    icon="⚠️"
                    bg="#fef2f2"
                    color="#dc2626"
                    solidBg="linear-gradient(135deg, #ef4444 0%, #dc2626 100%)"
                    sub={`${criticalLostRate}% of Retry Pending · unresolved 72h+`}
                    highlight={totals.criticalLost > 0}
                />
                {hasHopperData && (
                    <KPICard
                        label="Hopper Completed"
                        value={loading ? "…" : totals.hopperCompleted ?? 0}
                        icon="☑️"
                        bg="#f0fdfa"
                        color="#0f766e"
                        sub="Completed in dialer hopper · not counted as lost"
                    />
                )}
                {hasHopperData && (
                    <KPICard
                        label="Hopper Pending"
                        value={loading ? "…" : totals.hopperPending ?? 0}
                        icon="⏳"
                        bg="#f0f9ff"
                        color="#0369a1"
                        sub="Still in dialer hopper · not counted as lost"
                    />
                )}
            </div>

            {/* ── Uploaded Status File Result ─────────────────────────────────── */}
            {uploadError && (
                <div style={{ padding: "12px 16px", background: "#fef2f2", color: "#991b1b", borderRadius: 10, marginBottom: 16, border: "1px solid #fecaca", fontSize: 13 }}>
                    ❌ <strong>Upload Error:</strong> {uploadError}
                </div>
            )}
            {uploadFiles.length > 0 && (
                <div style={{ background: "#fff", borderRadius: 14, border: "1px solid #e5e7eb", padding: "14px 18px", marginBottom: 20, boxShadow: "0 1px 4px rgba(0,0,0,0.03)" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                        <div>
                            <div style={{ fontSize: 14, fontWeight: 800, color: "#1e1b4b" }}>📂 Status Files ({uploadFiles.length}): {uploadFiles.join(", ")}</div>
                            <div style={{ fontSize: 11.5, color: "#64748b", marginTop: 2 }}>
                                Lead IDs matched against Dialer Sent Lead IDs for {windowInfo?.label || "the selected dates"} — re-checked whenever the date filter changes. Status &quot;x&quot; = Completed, any other status = Hopper Pending.
                                Only leads that are Retry Pending / Critical Lost are counted as Completed or Hopper Pending, and are removed from those lost counts until the page is refreshed. Leads already received are not changed. One row per Lead ID — a later file overrides an earlier one.
                            </div>
                        </div>
                        <button
                            onClick={clearUploads}
                            style={{ height: 30, padding: "0 12px", borderRadius: 6, border: "1px solid #cbd5e1", background: "#fff", color: "#334155", fontSize: 12, fontWeight: 600, cursor: "pointer" }}
                        >
                            ✕ Clear All
                        </button>
                    </div>
                    <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginBottom: 12 }}>
                        <KPICard label="Matched Lead IDs" value={uploadCounts.total - uploadCounts.notMatched} icon="📄" bg="#eff6ff" color="#1d4ed8" sub={`of ${uploadCounts.total} unique Lead IDs in the files`} />
                        <KPICard label="Completed" value={uploadCounts.completed} icon="✅" bg="#f0fdf4" color="#15803d" sub={`${fmtPct(uploadCounts.completed, uploadCounts.total - uploadCounts.notMatched)} of matched`} />
                        <KPICard label="Hopper Pending" value={uploadCounts.hopperPending} icon="⏳" bg="#f0f9ff" color="#0369a1" sub={`${fmtPct(uploadCounts.hopperPending, uploadCounts.total - uploadCounts.notMatched)} of matched`} />
                        <KPICard label="Already Received" value={uploadCounts.alreadyReceived} icon="✅" bg="#f8fafc" color="#475569" sub="Lead already received · not changed" />                    </div>
                    <div style={{ maxHeight: 320, overflow: "auto", border: "1px solid #f1f5f9", borderRadius: 8 }}>
                        <table style={{ width: "100%", borderCollapse: "collapse" }}>
                            <thead style={{ position: "sticky", top: 0 }}>
                                <tr style={{ background: "#1e1b4b" }}>
                                    <Th>S.No</Th>
                                    <Th>Lead ID</Th>
                                    <Th>Status (File)</Th>
                                    <Th>File</Th>
                                    <Th>Result</Th>
                                </tr>
                            </thead>
                            <tbody>
                                {matchedUploadResults.map((r, idx) => (
                                    <tr key={r.leadId} style={{ background: idx % 2 === 0 ? "#fff" : "#fafbfe" }}>
                                        <Td style={{ fontWeight: 600, color: "#94a3b8" }}>{idx + 1}</Td>
                                        <Td style={{ fontFamily: "monospace", fontSize: 11, color: "#4338ca" }}>{r.leadId}</Td>
                                        <Td>{r.status || <span style={{ color: "#94a3b8" }}>—</span>}</Td>
                                        <Td style={{ fontSize: 11, color: "#64748b" }}>{r.fileName}</Td>
                                        <Td>
                                            <span style={{
                                                padding: "3px 9px",
                                                borderRadius: 12,
                                                fontSize: 11,
                                                fontWeight: 800,
                                                background: r.result === "COMPLETED" ? "#dcfce7" : r.result === "HOPPER_PENDING" ? "#e0f2fe" : "#f1f5f9",
                                                color: r.result === "COMPLETED" ? "#15803d" : r.result === "HOPPER_PENDING" ? "#0369a1" : "#64748b"
                                            }}>
                                                {r.result === "COMPLETED" ? "COMPLETED" : r.result === "HOPPER_PENDING" ? "HOPPER PENDING" : r.result === "ALREADY_RECEIVED" ? "ALREADY RECEIVED" : "NOT MATCHED"}
                                            </span>
                                        </Td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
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
                    onClick={() => setActiveTab("retry")}
                    style={{
                        padding: "10px 18px",
                        borderRadius: "8px 8px 0 0",
                        border: "none",
                        fontSize: 13,
                        fontWeight: 700,
                        cursor: "pointer",
                        background: activeTab === "retry" ? "#fff" : "transparent",
                        color: activeTab === "retry" ? "#d97706" : "#64748b",
                        borderBottom: activeTab === "retry" ? "3px solid #d97706" : "none"
                    }}
                >
                    🔄 Retry Pending ({totals.retryPending})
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
                {hasHopperData && (
                    <button
                        onClick={() => setActiveTab("hopperDone")}
                        style={{
                            padding: "10px 18px",
                            borderRadius: "8px 8px 0 0",
                            border: "none",
                            fontSize: 13,
                            fontWeight: 700,
                            cursor: "pointer",
                            background: activeTab === "hopperDone" ? "#fff" : "transparent",
                            color: activeTab === "hopperDone" ? "#0f766e" : "#64748b",
                            borderBottom: activeTab === "hopperDone" ? "3px solid #0f766e" : "none"
                        }}
                    >
                        ☑️ Hopper Completed ({totals.hopperCompleted ?? 0})
                    </button>
                )}
                {hasHopperData && (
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
                            color: activeTab === "hopper" ? "#0369a1" : "#64748b",
                            borderBottom: activeTab === "hopper" ? "3px solid #0369a1" : "none"
                        }}
                    >
                        ⏳ Hopper Pending ({totals.hopperPending ?? 0})
                    </button>
                )}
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
                                Daily reconciliation breakdown of Sent leads, Received, and unresolved leads (Retry Pending, with Critical Lost as the 72h+ subset).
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
                                    <Th style={{ textAlign: "right" }}>Retry Pending</Th>
                                    <Th style={{ textAlign: "right" }}>Critical Lost (72 H+)</Th>
                                    {hasHopperData && <Th style={{ textAlign: "right" }}>Hopper Completed</Th>}
                                    {hasHopperData && <Th style={{ textAlign: "right" }}>Hopper Pending</Th>}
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
                                        {/* Retry Pending (count only) */}
                                        <Td style={{ textAlign: "right", fontWeight: 700, color: d.retryPending > 0 ? "#d97706" : "#64748b" }}>{d.retryPending}</Td>
                                        {/* Critical Lost */}
                                        <Td style={{ textAlign: "right", fontWeight: 700, color: d.criticalLost > 0 ? "#dc2626" : "#64748b" }}>{d.criticalLost}</Td>
                                        {hasHopperData && <Td style={{ textAlign: "right", fontWeight: 700, color: (d.hopperCompleted ?? 0) > 0 ? "#0f766e" : "#64748b" }}>{d.hopperCompleted ?? 0}</Td>}
                                        {hasHopperData && <Td style={{ textAlign: "right", fontWeight: 700, color: (d.hopperPending ?? 0) > 0 ? "#0369a1" : "#64748b" }}>{d.hopperPending ?? 0}</Td>}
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
                                    {/* Retry Pending Total */}
                                    <Td style={{ textAlign: "right", fontWeight: 800, fontSize: 13, color: totals.retryPending > 0 ? "#d97706" : "#0f172a" }}>{totals.retryPending}</Td>
                                    {/* Critical Lost Total */}
                                    <Td style={{ textAlign: "right", fontWeight: 800, fontSize: 13, color: totals.criticalLost > 0 ? "#dc2626" : "#64748b" }}>{totals.criticalLost}</Td>
                                    {hasHopperData && <Td style={{ textAlign: "right", fontWeight: 800, fontSize: 13, color: (totals.hopperCompleted ?? 0) > 0 ? "#0f766e" : "#64748b" }}>{totals.hopperCompleted ?? 0}</Td>}
                                    {hasHopperData && <Td style={{ textAlign: "right", fontWeight: 800, fontSize: 13, color: (totals.hopperPending ?? 0) > 0 ? "#0369a1" : "#64748b" }}>{totals.hopperPending ?? 0}</Td>}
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
                        background: activeTab === "retry" || activeTab === "critical" ? "linear-gradient(90deg, #fef2f2 0%, #fff 100%)" : "linear-gradient(90deg, #f8fafc 0%, #fff 100%)",
                        borderBottom: "1px solid #e2e8f0",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center"
                    }}>
                        <div>
                            <div style={{ fontSize: 14, fontWeight: 800, color: "#1e1b4b" }}>
                                {activeTab === "retry" ? "🔄 Retry Pending Tracker" : activeTab === "critical" ? "⚠️ Critical Lost Tracker" : activeTab === "hopper" ? "⏳ Hopper Pending Tracker" : activeTab === "hopperDone" ? "☑️ Hopper Completed Tracker" : "📋 Sent Leads Reconciliation"}
                            </div>
                            <div style={{ fontSize: 11.5, color: "#64748b", marginTop: 2 }}>
                                {activeTab === "hopperDone"
                                    ? "Unresolved sent leads that the uploaded status files mark as completed (status \"x\") — not counted as lost."
                                    : activeTab === "hopper"
                                    ?"Unresolved sent leads that the uploaded status files show are still in the dialer hopper — not counted as lost."
                                    : activeTab === "retry"
                                    ? "Sent leads not yet received or finalized, still within the retry window."
                                    : activeTab === "critical"
                                        ? "Unresolved leads that have crossed 72 hours since being sent — a subset of Retry Pending."
                                        : "Complete record of sent leads, showing final received status, call count, and deciding log outcome."}
                            </div>
                        </div>
                        <div style={{
                            fontSize: 12,
                            fontWeight: 700,
                            padding: "4px 12px",
                            borderRadius: 16,
                            background: activeTab === "retry" || activeTab === "critical" ? "#fee2e2" : "#e0e7ff",
                            color: activeTab === "retry" || activeTab === "critical" ? "#dc2626" : "#4338ca"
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
                                    <tr style={{ background: activeTab === "retry" || activeTab === "critical" ? "#7f1d1d" : "#1e1b4b" }}>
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
