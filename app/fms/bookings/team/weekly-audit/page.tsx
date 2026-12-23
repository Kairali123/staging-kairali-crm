"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { AlertTriangle, ArrowLeft, CheckCircle2, Flag, Loader2, RefreshCw, ShieldAlert, XCircle } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { WeeklyAudit, ReviewMark } from "@/lib/weekly-booking-audit"

type Tab = "discrepancies" | "cancellations" | "approvals"

const inr = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN")
const money = (c: string, n: number) => `${c} ${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date())
const minusDays = (d: string, n: number) => {
  const x = new Date(`${d}T00:00:00Z`)
  x.setUTCDate(x.getUTCDate() - n)
  return x.toISOString().slice(0, 10)
}

function Kpi({ label, value, sub, tone = "slate" }: { label: string; value: string | number; sub?: string; tone?: string }) {
  const tones: Record<string, string> = {
    slate: "border-slate-200",
    red: "border-red-300 bg-red-50/40",
    amber: "border-amber-300 bg-amber-50/40",
    green: "border-emerald-300 bg-emerald-50/40",
  }
  return (
    <div className={`rounded-xl border bg-white p-3.5 ${tones[tone]}`}>
      <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-0.5 text-xl font-extrabold text-slate-900">{value}</p>
      {sub && <p className="text-[11px] text-slate-500">{sub}</p>}
    </div>
  )
}

function ReviewCell({
  bookingId,
  kind,
  review,
  onSaved,
}: {
  bookingId: string
  kind: "discrepancy" | "cancellation"
  review?: ReviewMark
  onSaved: (bookingId: string, kind: string, r: ReviewMark) => void
}) {
  const [busy, setBusy] = useState(false)
  const save = async (status: "Verified" | "Query") => {
    let note = ""
    if (status === "Query") {
      note = window.prompt("Query note (required):", review?.note || "")?.trim() || ""
      if (!note) return
    }
    setBusy(true)
    try {
      const res = await fetch("/api/ktahv-bookings/weekly-audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingId, kind, status, note }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.success) throw new Error(data.error || "Save failed")
      onSaved(bookingId, kind, data.review)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Save failed")
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="flex flex-col items-start gap-1">
      {review && (
        <span
          title={`${review.reviewedBy}${review.note ? " — " + review.note : ""}`}
          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${review.status === "Verified" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}
        >
          {review.status} · {review.reviewedBy}
        </span>
      )}
      <div className="flex gap-1">
        <Button size="sm" variant="outline" disabled={busy} className="h-7 px-2 text-[11px]" onClick={() => save("Verified")}>
          <CheckCircle2 className="mr-1 h-3 w-3 text-emerald-600" />
          Verified
        </Button>
        <Button size="sm" variant="outline" disabled={busy} className="h-7 px-2 text-[11px]" onClick={() => save("Query")}>
          <Flag className="mr-1 h-3 w-3 text-amber-600" />
          Query
        </Button>
      </div>
    </div>
  )
}

export default function WeeklyBookingAuditPage() {
  const [to, setTo] = useState(today())
  const [from, setFrom] = useState(minusDays(today(), 6))
  const [audit, setAudit] = useState<WeeklyAudit | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [tab, setTab] = useState<Tab>("discrepancies")
  const [search, setSearch] = useState("")

  const load = useCallback(async (f: string, t: string) => {
    setLoading(true)
    setError("")
    try {
      const res = await fetch(`/api/ktahv-bookings/weekly-audit?from=${f}&to=${t}`, { cache: "no-store" })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.success) throw new Error(data.error || "Unable to load weekly audit")
      setAudit(data.audit)
    } catch (e) {
      setAudit(null)
      setError(e instanceof Error ? e.message : "Unable to load weekly audit")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    const id = window.setTimeout(() => {
      void load(from, to)
    }, 0)
    return () => window.clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const setPreset = (days: number, end = today()) => {
    const start = minusDays(end, days - 1)
    setFrom(start)
    setTo(end)
    load(start, end)
  }

  const onSaved = (bookingId: string, kind: string, r: ReviewMark) =>
    setAudit((prev) =>
      prev
        ? {
            ...prev,
            discrepancies: prev.discrepancies.map((d) => (kind === "discrepancy" && d.bookingId === bookingId ? { ...d, review: r } : d)),
            cancellations: prev.cancellations.map((c) => (kind === "cancellation" && c.bookingId === bookingId ? { ...c, review: r } : c)),
          }
        : prev,
    )

  const q = search.trim().toLowerCase()
  const disc = useMemo(
    () =>
      (audit?.discrepancies || []).filter(
        (b) => !q || `${b.bookingId} ${b.guestName} ${b.bookingTakenBy}`.toLowerCase().includes(q),
      ),
    [audit, q],
  )
  const canc = useMemo(
    () =>
      (audit?.cancellations || []).filter(
        (b) => !q || `${b.bookingId} ${b.guestName} ${b.bookingTakenBy}`.toLowerCase().includes(q),
      ),
    [audit, q],
  )

  const tabBtn = (id: Tab, label: string, count?: number) => (
    <button
      key={id}
      onClick={() => setTab(id)}
      className={`rounded-lg px-4 py-2 text-sm font-semibold ${tab === id ? "bg-teal-700 text-white" : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"}`}
    >
      {label}
      {count !== undefined && <span className="ml-2 rounded-full bg-black/10 px-2 text-xs">{count}</span>}
    </button>
  )

  return (
    <div className="mx-auto w-full max-w-[1500px] space-y-4 p-3 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href="/fms/bookings/team" className="mb-1 inline-flex items-center gap-1 text-xs text-teal-700 hover:underline">
            <ArrowLeft className="h-3 w-3" /> Back to KTAHV Bookings
          </Link>
          <h1 className="text-2xl font-bold text-slate-900">Weekly Booking Audit</h1>
          <p className="text-sm text-slate-500">Invoice discrepancies, cancellation reasons and approval requests for the selected period.</p>
        </div>
        <div className="flex flex-wrap items-end gap-2 rounded-xl border border-slate-200 bg-white p-2.5">
          <label className="text-[10px] font-bold uppercase text-slate-500">
            From
            <Input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className="h-8 w-36 text-xs" />
          </label>
          <label className="text-[10px] font-bold uppercase text-slate-500">
            To
            <Input type="date" value={to} min={from} max={today()} onChange={(e) => setTo(e.target.value)} className="h-8 w-36 text-xs" />
          </label>
          <Button size="sm" onClick={() => load(from, to)} disabled={loading} className="h-8 bg-teal-700 hover:bg-teal-800">
            {loading ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="mr-1 h-3.5 w-3.5" />}
            Load
          </Button>
          <Button size="sm" variant="outline" className="h-8" onClick={() => setPreset(7)}>This week (7d)</Button>
          <Button size="sm" variant="outline" className="h-8" onClick={() => setPreset(7, minusDays(today(), 7))}>Last week</Button>
          <Link href="/settings/automation/email-triggers?report=ktahv-weekly-booking-audit">
            <Button size="sm" variant="outline" className="h-8 border-teal-300 text-teal-800 hover:bg-teal-50">Auto Weekly Email ↗</Button>
          </Link>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-700">
          <AlertTriangle className="h-4 w-4" /> {error}
        </div>
      )}

      {audit && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 xl:grid-cols-8">
            <Kpi label="Bookings placed" value={audit.kpis.placed} sub={inr(audit.kpis.placedValueInr)} />
            <Kpi label="Cancelled" value={audit.kpis.cancelled} sub={inr(audit.kpis.cancelledValueInr)} tone="red" />
            <Kpi label="Auto released" value={audit.kpis.autoReleased} />
            <Kpi label="Invoice flags" value={audit.kpis.discrepancyBookings} tone={audit.kpis.discrepancyBookings ? "amber" : "green"} />
            <Kpi label="Cancel to review" value={audit.kpis.cancellationsNeedingReview} tone={audit.kpis.cancellationsNeedingReview ? "amber" : "green"} />
            <Kpi label="Approval HTs" value={audit.kpis.approvalRequests} />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {tabBtn("discrepancies", "Invoice Discrepancies", audit.discrepancies.length)}
            {tabBtn("cancellations", "Cancellation Audit", audit.cancellations.length)}
            {tabBtn("approvals", "Approval Requests", audit.approvals.length)}
            {tab !== "approvals" && (
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search booking / guest / sales" className="ml-auto h-9 w-64 text-sm" />
            )}
          </div>

          {tab === "discrepancies" && (
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-[10px] uppercase text-slate-500">
                  <tr>
                    <th className="px-3 py-2 text-left">Booking</th>
                    <th className="px-3 py-2 text-left">Guest / Sales</th>
                    <th className="px-3 py-2 text-right">Invoice</th>
                    <th className="px-3 py-2 text-right">Disc / Recv</th>
                    <th className="px-3 py-2 text-left">Flags</th>
                    <th className="px-3 py-2 text-left">Review</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {disc.length === 0 && (
                    <tr><td colSpan={6} className="p-8 text-center text-slate-400">No invoice discrepancies in this period 🎉</td></tr>
                  )}
                  {disc.map((d) => (
                    <tr key={d.bookingId} className="align-top">
                      <td className="px-3 py-2 font-bold text-teal-800 whitespace-nowrap">{d.bookingId}<div className="font-normal text-slate-400">{d.bookingDate}</div></td>
                      <td className="px-3 py-2"><div className="font-semibold">{d.guestName}</div><div className="text-slate-500">{d.bookingTakenBy}</div></td>
                      <td className="px-3 py-2 text-right whitespace-nowrap font-semibold">{money(d.currency, d.invoiceAmount)}</td>
                      <td className="px-3 py-2 text-right whitespace-nowrap">{d.discountPercent}% / {Math.round(d.receivedPercent)}%</td>
                      <td className="px-3 py-2 space-y-1">
                        {d.flags.map((f) => (
                          <div key={f.code} className="rounded-md border border-amber-200 bg-amber-50 px-2 py-1">
                            <span className="font-bold text-amber-800"><ShieldAlert className="mr-1 inline h-3 w-3" />{f.label}</span>
                            <div className="text-slate-600">{f.detail}</div>
                          </div>
                        ))}
                      </td>
                      <td className="px-3 py-2"><ReviewCell bookingId={d.bookingId} kind="discrepancy" review={d.review} onSaved={onSaved} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === "cancellations" && (
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200 bg-white p-3">
                <p className="mb-2 text-xs font-bold uppercase text-slate-500">Reason breakdown</p>
                {audit.reasonBreakdown.length === 0 ? (
                  <p className="text-sm text-slate-400">No cancellations in this period.</p>
                ) : (
                  <div className="space-y-1.5">
                    {audit.reasonBreakdown.map((r) => (
                      <div key={r.reason} className="flex items-center gap-2 text-xs">
                        <div className="w-80 truncate font-medium text-slate-700" title={r.reason}>{r.reason}</div>
                        <div className="h-3 flex-1 rounded bg-slate-100">
                          <div className="h-3 rounded bg-red-400" style={{ width: `${Math.max(4, (r.count / audit.reasonBreakdown[0].count) * 100)}%` }} />
                        </div>
                        <div className="w-28 text-right text-slate-600">{r.count} · {inr(r.valueInr)}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-[10px] uppercase text-slate-500">
                    <tr>
                      <th className="px-3 py-2 text-left">Booking</th>
                      <th className="px-3 py-2 text-left">Guest / Sales</th>
                      <th className="px-3 py-2 text-right">Invoice</th>
                      <th className="px-3 py-2 text-left">Reason / Remarks</th>
                      <th className="px-3 py-2 text-left">Flags</th>
                      <th className="px-3 py-2 text-left">Review</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {canc.length === 0 && <tr><td colSpan={6} className="p-8 text-center text-slate-400">No cancellations found</td></tr>}
                    {canc.map((c) => (
                      <tr key={c.bookingId} className="align-top">
                        <td className="px-3 py-2 font-bold text-teal-800 whitespace-nowrap">{c.bookingId}<div className="font-normal text-slate-400">Cancelled {c.cancelledOn}</div></td>
                        <td className="px-3 py-2"><div className="font-semibold">{c.guestName}</div><div className="text-slate-500">{c.bookingTakenBy}</div></td>
                        <td className="px-3 py-2 text-right whitespace-nowrap font-semibold">{money(c.currency, c.invoiceAmount)}</td>
                        <td className="px-3 py-2 max-w-sm">
                          <div className="font-semibold text-slate-800">{c.reason || "—"} {c.autoReleased && <span className="ml-1 rounded bg-cyan-100 px-1.5 text-[10px] text-cyan-800">AUTO</span>}</div>
                          <div className="text-slate-500">{c.remarks}</div>
                        </td>
                        <td className="px-3 py-2 space-y-1">
                          {c.flags.length === 0 && <span className="text-emerald-600">OK</span>}
                          {c.flags.map((f) => (
                            <div key={f.code} className="rounded-md border border-red-200 bg-red-50 px-2 py-1">
                              <span className="font-bold text-red-700"><XCircle className="mr-1 inline h-3 w-3" />{f.label}</span>
                              <div className="text-slate-600">{f.detail}</div>
                            </div>
                          ))}
                        </td>
                        <td className="px-3 py-2"><ReviewCell bookingId={c.bookingId} kind="cancellation" review={c.review} onSaved={onSaved} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === "approvals" && (
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-[10px] uppercase text-slate-500">
                  <tr>
                    <th className="px-3 py-2 text-left">HT ID</th>
                    <th className="px-3 py-2 text-left">Booking</th>
                    <th className="px-3 py-2 text-left">Requested by</th>
                    <th className="px-3 py-2 text-left">Delegated to</th>
                    <th className="px-3 py-2 text-left">Level</th>
                    <th className="px-3 py-2 text-left">Sheet status</th>
                    <th className="px-3 py-2 text-left">Created</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {audit.approvals.length === 0 && <tr><td colSpan={7} className="p-8 text-center text-slate-400">No approval requests in this period</td></tr>}
                  {audit.approvals.map((a) => (
                    <tr key={a.htId || a.createdAt + a.bookingId}>
                      <td className="px-3 py-2 font-bold">{a.htId || "—"}</td>
                      <td className="px-3 py-2">{a.bookingId}</td>
                      <td className="px-3 py-2">{a.requestedBy}</td>
                      <td className="px-3 py-2">{a.delegatedTo}</td>
                      <td className="px-3 py-2">{a.level}</td>
                      <td className="px-3 py-2">{a.status}</td>
                      <td className="px-3 py-2 whitespace-nowrap">{new Date(a.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="text-[11px] text-slate-400">
            Generated {new Date(audit.generatedAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} · Period {audit.from} → {audit.to}. Flags are
            rule-based hints for review, not confirmed errors.
          </p>
        </>
      )}
      {!audit && loading && (
        <div className="flex justify-center p-16 text-slate-500"><Loader2 className="mr-2 h-5 w-5 animate-spin" /> Loading audit…</div>
      )}
    </div>
  )
}
