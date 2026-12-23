"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import {
  AlertTriangle,
  ArrowLeft,
  BadgePercent,
  CheckCircle2,
  Clock,
  Copy,
  FileWarning,
  Flag,
  Loader2,
  MessageCircle,
  Printer,
  RefreshCw,
  Search,
  ShieldAlert,
  TrendingDown,
  User,
  Users,
  X,
  XCircle,
} from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import WeeklyAuditCharts from "@/components/fms/bookings/weekly-audit-charts"
import type {
  CancellationRow,
  DiscrepancyRow,
  EmployeeAuditSummary,
  ReviewMark,
  WeeklyAudit,
} from "@/lib/weekly-booking-audit"

type Tab = "discrepancies" | "cancellations" | "employees" | "approvals"
type ReviewFilter = "all" | "pending" | "Verified" | "Query"
type CancelTypeFilter = "all" | "pms_cancelled" | "auto_released"
type EmpModalFilter = "all" | "cancelled" | "high_discount" | "discrepancy"

const FLAG_STYLE_MAP: Record<string, { box: string; title: string; dot: string; shortLabel: string }> = {
  // Invoice Discrepancy flags
  TARIFF_MATH: {
    box: "border-rose-300 bg-rose-50",
    title: "text-rose-800",
    dot: "bg-rose-500",
    shortLabel: "Tariff math mismatch",
  },
  PI_PAYMENT_MISMATCH: {
    box: "border-orange-300 bg-orange-50",
    title: "text-orange-800",
    dot: "bg-orange-500",
    shortLabel: "PI vs collection differ",
  },
  FX_SUSPECT: {
    box: "border-purple-300 bg-purple-50",
    title: "text-purple-800",
    dot: "bg-purple-500",
    shortLabel: "FX / INR-stored suspect",
  },
  DISCOUNT_NO_APPROVAL: {
    box: "border-amber-300 bg-amber-50",
    title: "text-amber-900",
    dot: "bg-amber-500",
    shortLabel: "Discount ≥ 20% unapproved",
  },
  NO_PI: {
    box: "border-slate-300 bg-slate-100",
    title: "text-slate-800",
    dot: "bg-slate-500",
    shortLabel: "No PI generated",
  },
  // Cancellation flags
  ADVANCE_RECEIVED: {
    box: "border-fuchsia-300 bg-fuchsia-50",
    title: "text-fuchsia-800",
    dot: "bg-fuchsia-500",
    shortLabel: "Advance received",
  },
  NO_REASON: {
    box: "border-red-300 bg-red-50",
    title: "text-red-800",
    dot: "bg-red-500",
    shortLabel: "Reason missing",
  },
  REVIEW_REASON: {
    box: "border-indigo-300 bg-indigo-50",
    title: "text-indigo-800",
    dot: "bg-indigo-500",
    shortLabel: "Test / duplicate reason",
  },
  NO_REMARKS: {
    box: "border-sky-300 bg-sky-50",
    title: "text-sky-800",
    dot: "bg-sky-500",
    shortLabel: "Remarks missing",
  },
}

const DEFAULT_FLAG_STYLE = {
  box: "border-amber-200 bg-amber-50",
  title: "text-amber-800",
  dot: "bg-amber-500",
  shortLabel: "Flag",
}

const getFlagStyle = (code: string) => FLAG_STYLE_MAP[code] || DEFAULT_FLAG_STYLE

const DISCREPANCY_FLAG_LEGEND = ["TARIFF_MATH", "PI_PAYMENT_MISMATCH", "FX_SUSPECT", "DISCOUNT_NO_APPROVAL", "NO_PI"]
const CANCEL_FLAG_LEGEND = ["ADVANCE_RECEIVED", "NO_REASON", "REVIEW_REASON", "NO_REMARKS"]

const inr = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN")
const money = (c: string, n: number) => `${c} ${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date())
const minusDays = (d: string, n: number) => {
  const x = new Date(`${d}T00:00:00Z`)
  x.setUTCDate(x.getUTCDate() - n)
  return x.toISOString().slice(0, 10)
}

function getIsoWeekNumber(ymd: string): number {
  const d = new Date(`${ymd}T00:00:00Z`)
  if (isNaN(d.getTime())) return 1
  const dayNum = d.getUTCDay() || 7
  d.setUTCDate(d.getUTCDate() + 4 - dayNum)
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1))
  return Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7)
}

function formatMonthLabel(ym: string): string {
  const [y, m] = ym.split("-").map(Number)
  if (!y || !m) return ym
  const d = new Date(Date.UTC(y, m - 1, 1))
  return d.toLocaleDateString("en-IN", { month: "short", year: "numeric", timeZone: "UTC" })
}

function getRecentMonths(count: number, todayYmd: string): Array<{ value: string; label: string }> {
  const [y, m] = todayYmd.split("-").map(Number)
  const out: Array<{ value: string; label: string }> = []
  for (let i = 0; i < count; i++) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1))
    const ym = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`
    out.push({ value: ym, label: formatMonthLabel(ym) })
  }
  return out
}

function getMonthWeeks(monthYm: string, todayYmd: string) {
  const [y, m] = monthYm.split("-").map(Number)
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate()
  const monthShort = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-IN", {
    month: "short",
    timeZone: "UTC",
  })
  const pad = (n: number) => String(n).padStart(2, "0")
  const monthStart = `${y}-${pad(m)}-01`
  const rawMonthEnd = `${y}-${pad(m)}-${pad(lastDay)}`
  const monthEnd = rawMonthEnd > todayYmd ? todayYmd : rawMonthEnd

  const slices: Array<{ key: "w1" | "w2" | "w3" | "w4"; num: number; d1: number; d2: number }> = [
    { key: "w1", num: 1, d1: 1, d2: 7 },
    { key: "w2", num: 2, d1: 8, d2: 14 },
    { key: "w3", num: 3, d1: 15, d2: 21 },
    { key: "w4", num: 4, d1: 22, d2: lastDay },
  ]

  const weeks = slices.map((s) => {
    const start = `${y}-${pad(m)}-${pad(s.d1)}`
    const rawEnd = `${y}-${pad(m)}-${pad(s.d2)}`
    const end = rawEnd > todayYmd ? todayYmd : rawEnd
    const wkNo = getIsoWeekNumber(start)
    return {
      key: s.key,
      label: `Week ${s.num} (${pad(s.d1)}–${pad(s.d2)} ${monthShort} · W${wkNo})`,
      from: start,
      to: end,
      disabled: start > todayYmd,
    }
  })

  return {
    fullMonth: {
      key: "full_month" as const,
      label: `Full Month (${formatMonthLabel(monthYm)})`,
      from: monthStart,
      to: monthEnd,
      disabled: monthStart > todayYmd,
    },
    weeks,
  }
}

function formatIstDateTime(iso?: string | null): string {
  if (!iso) return ""
  const dt = new Date(iso)
  if (isNaN(dt.getTime())) return String(iso)
  return (
    dt.toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }) + " IST"
  )
}

function buildWhatsAppUrl(phone: string, text: string): string {
  const encoded = encodeURIComponent(text)
  const cleanPhone = String(phone || "").replace(/\D/g, "")
  if (cleanPhone.length >= 10) {
    return `https://wa.me/${cleanPhone}?text=${encoded}`
  }
  return `https://api.whatsapp.com/send?text=${encoded}`
}

function buildDiscrepancyWhatsAppText(d: DiscrepancyRow, from: string, to: string): string {
  const flagsText = d.flags.map((f, i) => `${i + 1}. ${f.label}: ${f.detail}`).join("\n")
  const reviewLine = d.review
    ? `Audit Status: ${d.review.status} by ${d.review.reviewedBy} (${formatIstDateTime(d.review.reviewedAt)})${d.review.note ? `\nAudit Note: ${d.review.note}` : ""}`
    : "Audit Status: Pending Review"
  return [
    `⚠️ *KTAHV Weekly Booking Audit — Invoice Alert*`,
    `Period: ${from} to ${to}`,
    `Sales Person: *${d.bookingTakenBy}*`,
    `Booking ID: *${d.bookingId}*`,
    `Guest: ${d.guestName}`,
    `Booking Date: ${d.bookingDate} | Stay: ${d.arrivalDate} → ${d.departureDate}`,
    `Invoice: ${money(d.currency, d.invoiceAmount)} | Discount: ${d.discountPercent}% | Recv: ${Math.round(d.receivedPercent)}%`,
    ``,
    `*Discrepancy Flags:*`,
    flagsText,
    ``,
    reviewLine,
  ].join("\n")
}

function buildCancellationWhatsAppText(c: CancellationRow, from: string, to: string): string {
  const typeLabel = c.autoReleased ? "Auto Released (Non-Payment)" : "PMS Cancelled"
  const flagsText = c.flags.length
    ? c.flags.map((f, i) => `${i + 1}. ${f.label}: ${f.detail}`).join("\n")
    : "No extra audit flags"
  const reviewLine = c.review
    ? `Audit Status: ${c.review.status} by ${c.review.reviewedBy} (${formatIstDateTime(c.review.reviewedAt)})${c.review.note ? `\nAudit Note: ${c.review.note}` : ""}`
    : "Audit Status: Pending Review"
  return [
    `🚨 *KTAHV Weekly Booking Audit — Cancellation Alert*`,
    `Period: ${from} to ${to}`,
    `Type: *${typeLabel}*`,
    `Sales Person: *${c.bookingTakenBy}*`,
    `Booking ID: *${c.bookingId}*`,
    `Guest: ${c.guestName}`,
    `Cancelled On: ${c.cancelledOn} | Invoice: ${money(c.currency, c.invoiceAmount)}`,
    `Reason: ${c.reason || "Not Recorded"}`,
    c.remarks ? `Remarks: ${c.remarks}` : "",
    ``,
    `*Audit Flags:*`,
    flagsText,
    ``,
    reviewLine,
  ]
    .filter(Boolean)
    .join("\n")
}

function buildEmployeeSummaryWhatsAppText(e: EmployeeAuditSummary, from: string, to: string): string {
  const topBookings = e.bookings
    .filter((b) => b.cancelled || b.hasDiscrepancy || b.discountPercent >= 20)
    .slice(0, 6)
    .map(
      (b, idx) =>
        `${idx + 1}. ${b.bookingId} (${b.guestName}) — ${
          b.cancelled
            ? b.cancellationType === "auto_released"
              ? "Auto Released"
              : "PMS Cancelled"
            : b.hasDiscrepancy
            ? b.flagLabels.join(", ")
            : `Disc ${b.discountPercent}%`
        }`,
    )
    .join("\n")

  return [
    `📊 *KTAHV Weekly Booking Audit — Employee Summary*`,
    `Period: ${from} to ${to}`,
    `Sales Person: *${e.employeeName}*`,
    `Bookings Placed: ${e.placedCount} (${inr(e.placedValueInr)})`,
    `Cancellations: ${e.cancelledCount} (${e.cancelRatePct}%) — PMS: ${e.pmsCancelledCount}, Auto Released: ${e.autoReleasedCount}`,
    `Discounts: ${e.discountedCount} bookings | Avg ${e.avgDiscountPct}% | Max ${e.maxDiscountPct}% | High ≥20%: ${e.highDiscountCount}`,
    `Invoice Flags: ${e.discrepancyCount} (${e.discrepancyRatePct}%)`,
    topBookings ? `\n*Key Bookings to Review:*\n${topBookings}` : "",
  ]
    .filter(Boolean)
    .join("\n")
}

function KpiCard({
  label,
  value,
  pctText,
  sub,
  tone = "teal",
  icon,
  onClick,
}: {
  label: string
  value: string | number
  pctText?: string
  sub?: string
  tone?: "teal" | "blue" | "red" | "amber" | "violet" | "emerald"
  icon?: React.ReactNode
  onClick?: () => void
}) {
  const styles: Record<string, { card: string; badge: string; val: string }> = {
    teal: {
      card: "border-teal-200 bg-gradient-to-br from-teal-50 via-white to-emerald-50/40",
      badge: "bg-teal-100 text-teal-800 border-teal-200",
      val: "text-teal-900",
    },
    blue: {
      card: "border-sky-200 bg-gradient-to-br from-sky-50 via-white to-indigo-50/40",
      badge: "bg-sky-100 text-sky-800 border-sky-200",
      val: "text-sky-900",
    },
    red: {
      card: "border-rose-200 bg-gradient-to-br from-rose-50 via-white to-red-50/50",
      badge: "bg-rose-100 text-rose-800 border-rose-200",
      val: "text-rose-800",
    },
    amber: {
      card: "border-amber-200 bg-gradient-to-br from-amber-50 via-white to-orange-50/40",
      badge: "bg-amber-100 text-amber-800 border-amber-200",
      val: "text-amber-900",
    },
    violet: {
      card: "border-violet-200 bg-gradient-to-br from-violet-50 via-white to-purple-50/40",
      badge: "bg-violet-100 text-violet-800 border-violet-200",
      val: "text-violet-900",
    },
    emerald: {
      card: "border-emerald-200 bg-gradient-to-br from-emerald-50 via-white to-green-50/40",
      badge: "bg-emerald-100 text-emerald-800 border-emerald-200",
      val: "text-emerald-900",
    },
  }
  const s = styles[tone]
  return (
    <div
      onClick={onClick}
      className={`rounded-2xl border p-4 shadow-xs transition-all ${s.card} ${
        onClick ? "cursor-pointer hover:shadow-md hover:-translate-y-0.5" : ""
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600">{label}</span>
        {icon && <span className="shrink-0 opacity-80">{icon}</span>}
      </div>
      <div className="mt-1.5 flex items-baseline justify-between gap-2">
        <p className={`text-2xl sm:text-3xl font-extrabold tracking-tight ${s.val}`}>{value}</p>
        {pctText && (
          <span className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${s.badge}`}>
            {pctText}
          </span>
        )}
      </div>
      {sub && <p className="mt-1.5 text-[11px] font-medium text-slate-600 truncate">{sub}</p>}
    </div>
  )
}

export default function WeeklyBookingAuditPage() {
  const todayStr = useMemo(() => today(), [])
  const currentWeekNo = useMemo(() => getIsoWeekNumber(todayStr), [todayStr])
  const lastWeekNo = useMemo(() => getIsoWeekNumber(minusDays(todayStr, 7)), [todayStr])
  const [to, setTo] = useState(todayStr)
  const [from, setFrom] = useState(minusDays(todayStr, 6))
  const [selectedMonth, setSelectedMonth] = useState<string>(() => todayStr.slice(0, 7))
  const [selectedPeriod, setSelectedPeriod] = useState<string>("this_week")
  const monthOptions = useMemo(() => getRecentMonths(12, todayStr), [todayStr])
  const monthWeeks = useMemo(() => getMonthWeeks(selectedMonth, todayStr), [selectedMonth, todayStr])
  const [audit, setAudit] = useState<WeeklyAudit | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [tab, setTab] = useState<Tab>("discrepancies")
  const [search, setSearch] = useState("")
  const [reviewFilter, setReviewFilter] = useState<ReviewFilter>("all")
  const [salesFilter, setSalesFilter] = useState<string>("all")
  const [cancelTypeFilter, setCancelTypeFilter] = useState<CancelTypeFilter>("all")

  // Employee drill-down popup
  const [selectedEmployee, setSelectedEmployee] = useState<EmployeeAuditSummary | null>(null)
  const [empModalFilter, setEmpModalFilter] = useState<EmpModalFilter>("all")

  // Review & Note dialog (for both Verified & Query)
  const [reviewDialog, setReviewDialog] = useState<{
    bookingId: string
    guestName: string
    salesPerson: string
    kind: "discrepancy" | "cancellation"
    status: "Verified" | "Query"
    note: string
  } | null>(null)
  const [savingReview, setSavingReview] = useState(false)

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

  const setPreset = (days: number, end = todayStr, periodKey = "this_week") => {
    const start = minusDays(end, days - 1)
    setFrom(start)
    setTo(end)
    setSelectedPeriod(periodKey)
    setSelectedMonth(end.slice(0, 7))
    load(start, end)
  }

  const handleMonthSelect = (ym: string) => {
    setSelectedMonth(ym)
    const mw = getMonthWeeks(ym, todayStr)
    setSelectedPeriod("full_month")
    setFrom(mw.fullMonth.from)
    setTo(mw.fullMonth.to)
    load(mw.fullMonth.from, mw.fullMonth.to)
  }

  const handleWeekSelect = (val: string) => {
    setSelectedPeriod(val)
    if (val === "full_month") {
      setFrom(monthWeeks.fullMonth.from)
      setTo(monthWeeks.fullMonth.to)
      load(monthWeeks.fullMonth.from, monthWeeks.fullMonth.to)
      return
    }
    const found = monthWeeks.weeks.find((w) => w.key === val)
    if (found && !found.disabled) {
      setFrom(found.from)
      setTo(found.to)
      load(found.from, found.to)
    }
  }

  const onSaved = (bookingId: string, kind: "discrepancy" | "cancellation", r: ReviewMark) => {
    setAudit((prev) => {
      if (!prev) return prev
      return {
        ...prev,
        discrepancies: prev.discrepancies.map((d) =>
          kind === "discrepancy" && d.bookingId === bookingId ? { ...d, review: r } : d,
        ),
        cancellations: prev.cancellations.map((c) =>
          kind === "cancellation" && c.bookingId === bookingId ? { ...c, review: r } : c,
        ),
        employeeSummary: prev.employeeSummary.map((emp) => {
          const updatedBookings = emp.bookings.map((b) => {
            if (b.bookingId !== bookingId) return b
            if ((kind === "cancellation" && b.cancelled) || (kind === "discrepancy" && !b.cancelled && b.hasDiscrepancy)) {
              return { ...b, review: r }
            }
            return b
          })
          const verifiedCount = updatedBookings.filter((b) => b.review?.status === "Verified").length
          const queryCount = updatedBookings.filter((b) => b.review?.status === "Query").length
          return { ...emp, bookings: updatedBookings, verifiedCount, queryCount }
        }),
      }
    })
    setSelectedEmployee((prev) => {
      if (!prev) return prev
      const updatedBookings = prev.bookings.map((b) =>
        b.bookingId === bookingId ? { ...b, review: r } : b,
      )
      return { ...prev, bookings: updatedBookings }
    })
  }

  const submitReviewDialog = async () => {
    if (!reviewDialog) return
    const note = reviewDialog.note.trim()
    if (reviewDialog.status === "Query" && !note) {
      toast.error("Please enter a query note before saving")
      return
    }
    setSavingReview(true)
    try {
      const res = await fetch("/api/ktahv-bookings/weekly-audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookingId: reviewDialog.bookingId,
          kind: reviewDialog.kind,
          status: reviewDialog.status,
          note,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.success) throw new Error(data.error || "Save failed")
      onSaved(reviewDialog.bookingId, reviewDialog.kind, data.review)
      toast.success(`${reviewDialog.bookingId} marked ${reviewDialog.status}`)
      setReviewDialog(null)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Save failed")
    } finally {
      setSavingReview(false)
    }
  }

  const openWhatsApp = (phone: string, text: string) => {
    const url = buildWhatsAppUrl(phone, text)
    window.open(url, "_blank", "noopener,noreferrer")
  }

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      toast.success("Alert message copied to clipboard")
    } catch {
      toast.error("Unable to copy message")
    }
  }

  const salesOptions = useMemo(() => {
    const set = new Set<string>()
    audit?.employeeSummary.forEach((e) => set.add(e.employeeName))
    return [...set].sort((a, b) => a.localeCompare(b))
  }, [audit])

  const q = search.trim().toLowerCase()

  const matchesReviewFilter = (r?: ReviewMark) => {
    if (reviewFilter === "all") return true
    if (reviewFilter === "pending") return !r
    return r?.status === reviewFilter
  }

  const disc = useMemo(
    () =>
      (audit?.discrepancies || []).filter((b) => {
        if (!matchesReviewFilter(b.review)) return false
        if (salesFilter !== "all" && b.bookingTakenBy !== salesFilter) return false
        if (!q) return true
        const tsText = b.review?.reviewedAt ? formatIstDateTime(b.review.reviewedAt) : ""
        const flagsText = b.flags.map((f) => `${f.label} ${f.detail}`).join(" ")
        const haystack = `${b.bookingId} ${b.guestName} ${b.bookingTakenBy} ${b.review?.status || "pending"} ${b.review?.reviewedBy || ""} ${b.review?.note || ""} ${tsText} ${flagsText}`.toLowerCase()
        return haystack.includes(q)
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [audit, q, reviewFilter, salesFilter],
  )

  const canc = useMemo(
    () =>
      (audit?.cancellations || []).filter((b) => {
        if (!matchesReviewFilter(b.review)) return false
        if (salesFilter !== "all" && b.bookingTakenBy !== salesFilter) return false
        if (cancelTypeFilter !== "all" && b.cancellationType !== cancelTypeFilter) return false
        if (!q) return true
        const tsText = b.review?.reviewedAt ? formatIstDateTime(b.review.reviewedAt) : ""
        const flagsText = b.flags.map((f) => `${f.label} ${f.detail}`).join(" ")
        const typeText = b.autoReleased ? "auto released" : "pms cancelled"
        const haystack = `${b.bookingId} ${b.guestName} ${b.bookingTakenBy} ${b.reason} ${b.remarks} ${typeText} ${b.review?.status || "pending"} ${b.review?.reviewedBy || ""} ${b.review?.note || ""} ${tsText} ${flagsText}`.toLowerCase()
        return haystack.includes(q)
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [audit, q, reviewFilter, salesFilter, cancelTypeFilter],
  )

  const filteredEmployees = useMemo(
    () =>
      (audit?.employeeSummary || []).filter((e) => {
        if (salesFilter !== "all" && e.employeeName !== salesFilter) return false
        if (!q) return true
        const bookingMatch = e.bookings.some((b) => {
          const ts = b.review?.reviewedAt ? formatIstDateTime(b.review.reviewedAt) : ""
          return `${b.bookingId} ${b.guestName} ${b.review?.status || ""} ${b.review?.note || ""} ${ts}`.toLowerCase().includes(q)
        })
        return e.employeeName.toLowerCase().includes(q) || bookingMatch
      }),
    [audit, q, salesFilter],
  )

  const topCanceller = useMemo(() => {
    const list = audit?.employeeSummary || []
    return list.reduce<EmployeeAuditSummary | null>(
      (best, cur) => (cur.cancelledCount > (best?.cancelledCount ?? 0) ? cur : best),
      null,
    )
  }, [audit])

  const topDiscounter = useMemo(() => {
    const list = audit?.employeeSummary || []
    return list.reduce<EmployeeAuditSummary | null>(
      (best, cur) =>
        cur.discountedCount > 0 && cur.avgDiscountPct > (best?.avgDiscountPct ?? 0) ? cur : best,
      null,
    )
  }, [audit])

  const topDiscrepancyEmp = useMemo(() => {
    const list = audit?.employeeSummary || []
    return list.reduce<EmployeeAuditSummary | null>(
      (best, cur) => (cur.discrepancyCount > (best?.discrepancyCount ?? 0) ? cur : best),
      null,
    )
  }, [audit])

  const tabBtn = (id: Tab, label: string, count?: number) => (
    <button
      key={id}
      type="button"
      onClick={() => setTab(id)}
      className={`inline-flex items-center rounded-xl px-3.5 py-2 text-xs sm:text-sm font-semibold whitespace-nowrap transition-all ${
        tab === id
          ? "bg-teal-700 text-white shadow-sm"
          : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
      }`}
    >
      {label}
      {count !== undefined && (
        <span
          className={`ml-2 rounded-full px-2 py-0.5 text-[11px] font-bold ${
            tab === id ? "bg-white/20 text-white" : "bg-slate-100 text-slate-700"
          }`}
        >
          {count}
        </span>
      )}
    </button>
  )

  const renderReviewBlock = (
    bookingId: string,
    guestName: string,
    salesPerson: string,
    kind: "discrepancy" | "cancellation",
    review?: ReviewMark,
  ) => (
    <div className="flex flex-col items-start gap-1.5 min-w-[190px]">
      {review ? (
        <div
          className={`w-full rounded-lg border p-2 ${
            review.status === "Verified"
              ? "border-emerald-200 bg-emerald-50/80"
              : "border-amber-200 bg-amber-50/80"
          }`}
        >
          <div className="flex items-center justify-between gap-1.5">
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                review.status === "Verified"
                  ? "bg-emerald-600 text-white"
                  : "bg-amber-600 text-white"
              }`}
            >
              {review.status === "Verified" ? (
                <CheckCircle2 className="h-3 w-3" />
              ) : (
                <Flag className="h-3 w-3" />
              )}
              {review.status}
            </span>
            <span className="text-[10px] font-semibold text-slate-700 truncate">
              by {review.reviewedBy}
            </span>
          </div>
          {review.reviewedAt && (
            <div className="mt-1 flex items-center gap-1 text-[10px] font-medium text-slate-500">
              <Clock className="h-2.5 w-2.5 shrink-0" />
              <span>{formatIstDateTime(review.reviewedAt)}</span>
            </div>
          )}
          {review.note && (
            <div className="mt-1.5 rounded border border-black/10 bg-white/90 px-2 py-1 text-[11px] font-medium text-slate-800 whitespace-pre-wrap break-words">
              <span className="text-[10px] font-bold uppercase text-slate-400 mr-1">Note:</span>
              {review.note}
            </div>
          )}
        </div>
      ) : (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-red-300 bg-red-50 px-2.5 py-0.5 text-[10px] font-bold text-red-700">
          <span className="h-1.5 w-1.5 rounded-full bg-red-600" />
          Pending Review
        </span>
      )}

      <div className="flex flex-wrap gap-1.5 print:hidden">
        <Button
          size="sm"
          variant={review?.status === "Verified" ? "default" : "outline"}
          className={`h-7 px-2.5 text-[11px] font-semibold ${
            review?.status === "Verified"
              ? "bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600"
              : "border-red-300 bg-white text-red-700 hover:bg-red-50 hover:text-red-800"
          }`}
          onClick={() =>
            setReviewDialog({
              bookingId,
              guestName,
              salesPerson,
              kind,
              status: "Verified",
              note: review?.note || "",
            })
          }
        >
          <CheckCircle2
            className={`mr-1 h-3 w-3 ${
              review?.status === "Verified" ? "text-white" : "text-red-600"
            }`}
          />
          {review?.status === "Verified" ? "Edit Verified" : "Verified"}
        </Button>
        <Button
          size="sm"
          className={`h-7 px-2.5 text-[11px] font-semibold rounded-full ${
            review?.status === "Query"
              ? "bg-amber-600 hover:bg-amber-700 text-white shadow-xs"
              : "bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300"
          }`}
          onClick={() =>
            setReviewDialog({
              bookingId,
              guestName,
              salesPerson,
              kind,
              status: "Query",
              note: review?.note || "",
            })
          }
        >
          <Flag className={`mr-1 h-3 w-3 ${review?.status === "Query" ? "text-white" : "text-amber-700"}`} />
          {review?.status === "Query" ? "Edit Query" : "Query"}
        </Button>
      </div>
    </div>
  )

  return (
    <div className="min-h-screen bg-slate-50/70">
      <div className="mx-auto w-full max-w-[1560px] space-y-4 p-3 sm:p-5 lg:p-6">
        {/* ── Header & Date Controls ─────────────────────────────────────── */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="min-w-0">
              <Link
                href="/fms/bookings/team"
                className="mb-1 inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:underline print:hidden"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Back to KTAHV Bookings
              </Link>
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900">
                Weekly Booking Audit
              </h1>
              <p className="text-xs sm:text-sm text-slate-500">
                Employee accountability, invoice discrepancies, cancellations (PMS vs Auto-Release), discounts &amp; approval requests.
              </p>
            </div>

            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-end gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 print:hidden">
              <label className="text-[10px] font-bold uppercase text-slate-500 flex flex-col gap-1">
                Month
                <select
                  value={selectedMonth}
                  onChange={(e) => handleMonthSelect(e.target.value)}
                  className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-800"
                >
                  {monthOptions.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-[10px] font-bold uppercase text-slate-500 flex flex-col gap-1 col-span-2 sm:col-span-1">
                Week / Month
                <select
                  value={selectedPeriod === "full_month" || selectedPeriod.startsWith("w") ? selectedPeriod : "custom"}
                  onChange={(e) => {
                    if (e.target.value !== "custom") handleWeekSelect(e.target.value)
                  }}
                  className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-800"
                >
                  <option value="full_month">{monthWeeks.fullMonth.label}</option>
                  {monthWeeks.weeks.map((w) => (
                    <option key={w.key} value={w.key} disabled={w.disabled}>
                      {w.label}
                    </option>
                  ))}
                  {!(selectedPeriod === "full_month" || selectedPeriod.startsWith("w")) && (
                    <option value="custom">
                      {selectedPeriod === "this_week"
                        ? `This week (W${currentWeekNo})`
                        : selectedPeriod === "last_week"
                        ? `Last week (W${lastWeekNo})`
                        : "Custom range"}
                    </option>
                  )}
                </select>
              </label>
              <label className="text-[10px] font-bold uppercase text-slate-500 flex flex-col gap-1">
                From
                <Input
                  type="date"
                  value={from}
                  max={to}
                  onChange={(e) => {
                    setFrom(e.target.value)
                    setSelectedPeriod("custom")
                  }}
                  className="h-8 w-full sm:w-36 bg-white text-xs"
                />
              </label>
              <label className="text-[10px] font-bold uppercase text-slate-500 flex flex-col gap-1">
                To
                <Input
                  type="date"
                  value={to}
                  min={from}
                  max={todayStr}
                  onChange={(e) => {
                    setTo(e.target.value)
                    setSelectedPeriod("custom")
                  }}
                  className="h-8 w-full sm:w-36 bg-white text-xs"
                />
              </label>
              <Button
                size="sm"
                onClick={() => load(from, to)}
                disabled={loading}
                className="h-8 bg-teal-700 hover:bg-teal-800 text-white col-span-2 sm:col-span-1"
              >
                {loading ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="mr-1 h-3.5 w-3.5" />}
                Load
              </Button>
              <Button
                size="sm"
                variant="outline"
                className={`h-8 text-xs ${
                  selectedPeriod === "this_week"
                    ? "border-teal-600 bg-teal-50 text-teal-800 font-bold"
                    : "bg-white"
                }`}
                onClick={() => setPreset(7, todayStr, "this_week")}
              >
                This week (W{currentWeekNo})
              </Button>
              <Button
                size="sm"
                variant="outline"
                className={`h-8 text-xs ${
                  selectedPeriod === "last_week"
                    ? "border-teal-600 bg-teal-50 text-teal-800 font-bold"
                    : "bg-white"
                }`}
                onClick={() => setPreset(7, minusDays(todayStr, 7), "last_week")}
              >
                Last week (W{lastWeekNo})
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="h-8 bg-white text-xs"
                onClick={() => window.print()}
              >
                <Printer className="mr-1 h-3.5 w-3.5" />
                Print
              </Button>
              <Link href="/settings/automation/email-triggers?report=ktahv-weekly-booking-audit" className="col-span-2 sm:col-span-1">
                <Button size="sm" variant="outline" className="h-8 w-full border-teal-300 bg-white text-xs text-teal-800 hover:bg-teal-50">
                  Auto Weekly Email ↗
                </Button>
              </Link>
            </div>
          </div>
        </div>

        {error && (
          <div className="flex items-center gap-2 rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-700">
            <AlertTriangle className="h-4 w-4 shrink-0" /> {error}
          </div>
        )}

        {audit && (
          <>
            {/* ── Responsive Colored KPI Grid with % + Actual Active + Side-by-Side Cancelled Split ── */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-3">
              <KpiCard
                label="Bookings Placed"
                value={audit.kpis.placed}
                pctText="100%"
                sub={inr(audit.kpis.placedValueInr)}
                tone="teal"
                icon={<Users className="h-4 w-4 text-teal-600" />}
                onClick={() => setTab("employees")}
              />

              <KpiCard
                label="Actual Bookings (Net)"
                value={audit.kpis.actualPlaced}
                pctText={`${audit.kpis.actualPlacedPct}%`}
                sub={`${inr(audit.kpis.actualPlacedValueInr)} · after cancel`}
                tone="emerald"
                icon={<CheckCircle2 className="h-4 w-4 text-emerald-600" />}
                onClick={() => setTab("employees")}
              />

              {/* Combined Cancelled KPI: PMS Cancelled vs Auto Released Side by Side */}
              <div className="sm:col-span-2 lg:col-span-2 xl:col-span-2 rounded-2xl border border-rose-200 bg-gradient-to-br from-rose-50 via-white to-orange-50/40 p-4 shadow-xs">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-rose-800">
                      Cancelled Bookings (PMS vs Auto Released)
                    </span>
                    <div className="mt-1 flex items-baseline gap-2.5">
                      <span className="text-2xl sm:text-3xl font-extrabold text-rose-800">
                        {audit.kpis.cancelled}
                      </span>
                      <span className="rounded-full border border-rose-200 bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-800">
                        {audit.kpis.cancelledRatePct}% of placed
                      </span>
                      <span className="text-xs font-semibold text-slate-600">
                        {inr(audit.kpis.cancelledValueInr)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setCancelTypeFilter("pms_cancelled")
                      setTab("cancellations")
                    }}
                    className="rounded-xl border border-rose-200/80 bg-white/90 px-3 py-2 text-left hover:border-rose-400 hover:bg-rose-50/50 transition-all"
                  >
                    <div className="flex items-center justify-between text-[10px] font-bold uppercase text-rose-700">
                      <span>PMS Cancelled</span>
                      <span>{audit.kpis.pmsCancelledPct}%</span>
                    </div>
                    <div className="mt-0.5 flex items-baseline justify-between">
                      <span className="text-lg font-extrabold text-rose-800">
                        {audit.kpis.pmsCancelled}
                      </span>
                      <span className="text-[10px] font-semibold text-slate-500">
                        {inr(audit.kpis.pmsCancelledValueInr)}
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setCancelTypeFilter("auto_released")
                      setTab("cancellations")
                    }}
                    className="rounded-xl border border-cyan-200/90 bg-white/90 px-3 py-2 text-left hover:border-cyan-400 hover:bg-cyan-50/50 transition-all"
                  >
                    <div className="flex items-center justify-between text-[10px] font-bold uppercase text-cyan-800">
                      <span>Auto Released</span>
                      <span>{audit.kpis.autoReleasedPct}%</span>
                    </div>
                    <div className="mt-0.5 flex items-baseline justify-between">
                      <span className="text-lg font-extrabold text-cyan-800">
                        {audit.kpis.autoReleased}
                      </span>
                      <span className="text-[10px] font-semibold text-slate-500">
                        {inr(audit.kpis.autoReleasedValueInr)}
                      </span>
                    </div>
                  </button>
                </div>
              </div>

              <KpiCard
                label="Invoice Flags"
                value={audit.kpis.discrepancyBookings}
                pctText={`${audit.kpis.discrepancyRatePct}%`}
                sub={`Verified ${audit.kpis.discrepancyVerifiedCount} · Query ${audit.kpis.discrepancyQueryCount}`}
                tone={audit.kpis.discrepancyBookings ? "amber" : "emerald"}
                icon={<FileWarning className="h-4 w-4 text-amber-600" />}
                onClick={() => setTab("discrepancies")}
              />

              <KpiCard
                label="Discount Overview"
                value={`${audit.kpis.avgDiscountPct}%`}
                pctText={`${audit.kpis.highDiscountCount} ≥20%`}
                sub={`${audit.kpis.discountedBookings} discounted bookings`}
                tone="blue"
                icon={<BadgePercent className="h-4 w-4 text-sky-600" />}
                onClick={() => setTab("employees")}
              />

              <KpiCard
                label="Approval HTs"
                value={audit.kpis.approvalRequests}
                pctText={`${audit.kpis.approvalRatePct}%`}
                sub={`Cancel review pending: ${audit.kpis.cancellationsNeedingReview}`}
                tone="violet"
                icon={<ShieldAlert className="h-4 w-4 text-violet-600" />}
                onClick={() => setTab("approvals")}
              />
            </div>

            {/* ── Management Quick Insights Strip (Employee Leaderboard Highlights) ── */}
            {audit.employeeSummary.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {topCanceller && topCanceller.cancelledCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setEmpModalFilter("cancelled")
                      setSelectedEmployee(topCanceller)
                    }}
                    className="rounded-xl border border-rose-200 bg-rose-50/70 px-3.5 py-2.5 text-left hover:bg-rose-100/70 transition-colors flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold uppercase text-rose-700">Highest Cancellations</p>
                      <p className="text-sm font-extrabold text-slate-900 truncate">{topCanceller.employeeName}</p>
                      <p className="text-[11px] text-rose-800">
                        {topCanceller.cancelledCount} cancelled ({topCanceller.cancelRatePct}%) · PMS {topCanceller.pmsCancelledCount} / Auto {topCanceller.autoReleasedCount}
                      </p>
                    </div>
                    <TrendingDown className="h-5 w-5 text-rose-600 shrink-0" />
                  </button>
                )}

                {topDiscounter && topDiscounter.discountedCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setEmpModalFilter("high_discount")
                      setSelectedEmployee(topDiscounter)
                    }}
                    className="rounded-xl border border-sky-200 bg-sky-50/70 px-3.5 py-2.5 text-left hover:bg-sky-100/70 transition-colors flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold uppercase text-sky-700">Highest Avg Discount %</p>
                      <p className="text-sm font-extrabold text-slate-900 truncate">{topDiscounter.employeeName}</p>
                      <p className="text-[11px] text-sky-800">
                        Avg {topDiscounter.avgDiscountPct}% · Max {topDiscounter.maxDiscountPct}% · {topDiscounter.highDiscountCount} high-disc
                      </p>
                    </div>
                    <BadgePercent className="h-5 w-5 text-sky-600 shrink-0" />
                  </button>
                )}

                {topDiscrepancyEmp && topDiscrepancyEmp.discrepancyCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setEmpModalFilter("discrepancy")
                      setSelectedEmployee(topDiscrepancyEmp)
                    }}
                    className="rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-left hover:bg-amber-100/70 transition-colors flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold uppercase text-amber-800">Most Invoice Flags</p>
                      <p className="text-sm font-extrabold text-slate-900 truncate">{topDiscrepancyEmp.employeeName}</p>
                      <p className="text-[11px] text-amber-900">
                        {topDiscrepancyEmp.discrepancyCount} flags ({topDiscrepancyEmp.discrepancyRatePct}% of {topDiscrepancyEmp.placedCount} placed)
                      </p>
                    </div>
                    <ShieldAlert className="h-5 w-5 text-amber-600 shrink-0" />
                  </button>
                )}
              </div>
            )}

            {/* ── Combined Graph & Trend View (Cancellations, Discounts & Invoice Flags) ── */}
            <WeeklyAuditCharts audit={audit} />

            {/* ── Tabs + Unified Search & Filters ────────────────────────────── */}
            <div className="rounded-2xl border border-slate-200/80 bg-white p-3 space-y-3 shadow-xs">
              <div className="flex flex-wrap items-center gap-2">
                {tabBtn("discrepancies", "Invoice Discrepancies", disc.length)}
                {tabBtn("cancellations", "Cancellation Audit", canc.length)}
                {tabBtn("employees", "Employee Summary", filteredEmployees.length)}
                {tabBtn("approvals", "Approval Requests", audit.approvals.length)}
              </div>

              {tab !== "approvals" && (
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 pt-2 border-t border-slate-100 print:hidden">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(["all", "pending", "Verified", "Query"] as ReviewFilter[]).map((rf) => (
                      <button
                        key={rf}
                        type="button"
                        onClick={() => setReviewFilter(rf)}
                        className={`rounded-lg px-2.5 py-1 text-xs font-semibold border transition-colors ${
                          reviewFilter === rf
                            ? "bg-slate-900 text-white border-slate-900"
                            : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                        }`}
                      >
                        {rf === "all" ? "All Reviews" : rf === "pending" ? "Pending" : rf}
                      </button>
                    ))}

                    {tab === "cancellations" && (
                      <div className="flex items-center gap-1 ml-1 pl-2 border-l border-slate-200">
                        {(
                          [
                            { id: "all", label: "All Cancels" },
                            { id: "pms_cancelled", label: "PMS Cancelled" },
                            { id: "auto_released", label: "Auto Released" },
                          ] as Array<{ id: CancelTypeFilter; label: string }>
                        ).map((cf) => (
                          <button
                            key={cf.id}
                            type="button"
                            onClick={() => setCancelTypeFilter(cf.id)}
                            className={`rounded-lg px-2.5 py-1 text-xs font-semibold border transition-colors ${
                              cancelTypeFilter === cf.id
                                ? "bg-rose-700 text-white border-rose-700"
                                : "bg-rose-50/50 text-rose-700 border-rose-200 hover:bg-rose-100/70"
                            }`}
                          >
                            {cf.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <select
                      value={salesFilter}
                      onChange={(e) => setSalesFilter(e.target.value)}
                      className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-teal-500"
                    >
                      <option value="all">All Sales Employees</option>
                      {salesOptions.map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                    </select>

                    <div className="relative w-full sm:w-72">
                      <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <Input
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Search ID, client, sales, Verified, note, time..."
                        className="h-9 pl-8 text-xs sm:text-sm"
                      />
                    </div>
                  </div>
                </div>
              )}

              {(tab === "discrepancies" || tab === "cancellations") && (
                <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-1">
                    Flag Color Code:
                  </span>
                  {(tab === "discrepancies" ? DISCREPANCY_FLAG_LEGEND : CANCEL_FLAG_LEGEND).map((code) => {
                    const st = getFlagStyle(code)
                    return (
                      <span
                        key={code}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-bold ${st.box} ${st.title}`}
                      >
                        <span className={`h-2 w-2 rounded-full ${st.dot}`} />
                        {st.shortLabel}
                      </span>
                    )
                  })}
                </div>
              )}
            </div>

            {/* ── TAB 1: INVOICE DISCREPANCIES (Deduplicated!) ─────────────── */}
            {tab === "discrepancies" && (
              <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs">
                <table className="w-full text-xs">
                  <thead className="bg-slate-100/90 text-[10px] font-bold uppercase text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-3 py-2.5 text-left">Booking</th>
                      <th className="px-3 py-2.5 text-left">Client &amp; Sales Person</th>
                      <th className="px-3 py-2.5 text-right">Invoice</th>
                      <th className="px-3 py-2.5 text-right">Disc % / Recv %</th>
                      <th className="px-3 py-2.5 text-left">Flags</th>
                      <th className="px-3 py-2.5 text-left">Review, Note &amp; Timestamp</th>
                      <th className="px-3 py-2.5 text-center print:hidden">Alert</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {disc.length === 0 && (
                      <tr>
                        <td colSpan={7} className="p-8 text-center text-slate-400">
                          No invoice discrepancies matching your filters 🎉
                        </td>
                      </tr>
                    )}
                    {disc.map((d) => {
                      const waText = buildDiscrepancyWhatsAppText(d, audit.from, audit.to)
                      return (
                        <tr key={d.bookingId} className="align-top hover:bg-slate-50/70">
                          <td className="px-3 py-2.5 font-bold text-teal-800 whitespace-nowrap">
                            {d.bookingId}
                            <div className="font-normal text-[11px] text-slate-400">{d.bookingDate}</div>
                          </td>
                          <td className="px-3 py-2.5 min-w-[170px]">
                            <div className="font-bold text-slate-900">{d.guestName}</div>
                            <div className="mt-1 inline-flex items-center gap-1 rounded-full bg-indigo-50 border border-indigo-200/70 px-2 py-0.5 text-[10px] font-bold text-indigo-800">
                              <User className="h-2.5 w-2.5" />
                              {d.bookingTakenBy}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right whitespace-nowrap font-bold text-slate-900">
                            {money(d.currency, d.invoiceAmount)}
                          </td>
                          <td className="px-3 py-2.5 text-right whitespace-nowrap">
                            <div>
                              <span
                                className={`inline-block rounded px-1.5 py-0.5 font-bold ${
                                  d.discountPercent >= 20
                                    ? "bg-rose-100 text-rose-800"
                                    : d.discountPercent > 0
                                    ? "bg-sky-100 text-sky-800"
                                    : "text-slate-600"
                                }`}
                              >
                                {d.discountPercent}%
                              </span>{" "}
                              / <span className="font-semibold text-slate-700">{Math.round(d.receivedPercent)}%</span>
                            </div>
                            {d.discountAmount > 0 && (
                              <div className="mt-0.5 text-[10px] font-medium text-slate-500">
                                Disc: {money(d.currency, d.discountAmount)}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2.5 space-y-1 min-w-[220px]">
                            {d.flags.map((f) => {
                              const st = getFlagStyle(f.code)
                              return (
                                <div key={f.code} className={`rounded-lg border px-2.5 py-1.5 ${st.box}`}>
                                  <span className={`font-bold flex items-center gap-1.5 ${st.title}`}>
                                    <span className={`inline-block h-2 w-2 rounded-full shrink-0 ${st.dot}`} />
                                    {f.label}
                                  </span>
                                  <div className="text-slate-600 mt-0.5">{f.detail}</div>
                                </div>
                              )
                            })}
                          </td>
                          <td className="px-3 py-2.5">
                            {renderReviewBlock(d.bookingId, d.guestName, d.bookingTakenBy, "discrepancy", d.review)}
                          </td>
                          <td className="px-3 py-2.5 text-center whitespace-nowrap print:hidden">
                            <div className="inline-flex items-center gap-1">
                              <Button
                                size="sm"
                                className="h-7 px-2.5 text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white"
                                onClick={() => openWhatsApp(d.salesPhone, waText)}
                                title={d.salesPhone ? `Send WhatsApp alert to ${d.bookingTakenBy}` : "Share via WhatsApp"}
                              >
                                <MessageCircle className="mr-1 h-3 w-3" />
                                WhatsApp
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 px-2 text-[11px]"
                                onClick={() => copyText(waText)}
                                title="Copy alert text"
                              >
                                <Copy className="h-3 w-3" />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* ── TAB 2: CANCELLATION AUDIT ──────────────────────────────────── */}
            {tab === "cancellations" && (
              <div className="space-y-4">
                <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                  <p className="mb-2.5 text-xs font-bold uppercase tracking-wider text-slate-500">
                    Cancellation Reason Breakdown
                  </p>
                  {audit.reasonBreakdown.length === 0 ? (
                    <p className="text-sm text-slate-400">No cancellations in this period.</p>
                  ) : (
                    <div className="space-y-2">
                      {audit.reasonBreakdown.map((r) => (
                        <div key={r.reason} className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3 text-xs">
                          <div className="sm:w-72 truncate font-semibold text-slate-700" title={r.reason}>
                            {r.reason}
                          </div>
                          <div className="h-3 flex-1 rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className="h-3 rounded-full bg-gradient-to-r from-rose-500 to-red-400"
                              style={{ width: `${Math.max(4, (r.count / audit.reasonBreakdown[0].count) * 100)}%` }}
                            />
                          </div>
                          <div className="sm:w-32 text-right font-semibold text-slate-700">
                            {r.count} ({Math.round((r.count / Math.max(audit.kpis.cancelled, 1)) * 100)}%) · {inr(r.valueInr)}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-100/90 text-[10px] font-bold uppercase text-slate-600 border-b border-slate-200">
                      <tr>
                        <th className="px-3 py-2.5 text-left">Booking</th>
                        <th className="px-3 py-2.5 text-left">Client &amp; Sales Person</th>
                        <th className="px-3 py-2.5 text-right">Invoice</th>
                        <th className="px-3 py-2.5 text-left">Type / Reason / Remarks</th>
                        <th className="px-3 py-2.5 text-left">Flags</th>
                        <th className="px-3 py-2.5 text-left">Review, Note &amp; Timestamp</th>
                        <th className="px-3 py-2.5 text-center print:hidden">Alert</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {canc.length === 0 && (
                        <tr>
                          <td colSpan={7} className="p-8 text-center text-slate-400">
                            No cancellations matching your filters
                          </td>
                        </tr>
                      )}
                      {canc.map((c) => {
                        const waText = buildCancellationWhatsAppText(c, audit.from, audit.to)
                        return (
                          <tr key={c.bookingId} className="align-top hover:bg-slate-50/70">
                            <td className="px-3 py-2.5 font-bold text-teal-800 whitespace-nowrap">
                              {c.bookingId}
                              <div className="font-normal text-[11px] text-slate-400">Cancelled {c.cancelledOn}</div>
                            </td>
                            <td className="px-3 py-2.5 min-w-[170px]">
                              <div className="font-bold text-slate-900">{c.guestName}</div>
                              <div className="mt-1 inline-flex items-center gap-1 rounded-full bg-indigo-50 border border-indigo-200/70 px-2 py-0.5 text-[10px] font-bold text-indigo-800">
                                <User className="h-2.5 w-2.5" />
                                {c.bookingTakenBy}
                              </div>
                            </td>
                            <td className="px-3 py-2.5 text-right whitespace-nowrap font-bold text-slate-900">
                              {money(c.currency, c.invoiceAmount)}
                            </td>
                            <td className="px-3 py-2.5 max-w-sm">
                              <div className="flex flex-wrap items-center gap-1.5 mb-1">
                                {c.autoReleased ? (
                                  <span className="rounded-full bg-cyan-100 border border-cyan-200 px-2 py-0.5 text-[10px] font-bold text-cyan-800">
                                    Auto Released
                                  </span>
                                ) : (
                                  <span className="rounded-full bg-rose-100 border border-rose-200 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                                    PMS Cancelled
                                  </span>
                                )}
                              </div>
                              <div className="font-semibold text-slate-800">{c.reason || "—"}</div>
                              {c.remarks && <div className="text-slate-500 mt-0.5">{c.remarks}</div>}
                            </td>
                            <td className="px-3 py-2.5 space-y-1 min-w-[190px]">
                              {c.flags.length === 0 && (
                                <span className="inline-block rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                                  OK
                                </span>
                              )}
                              {c.flags.map((f) => {
                                const st = getFlagStyle(f.code)
                                return (
                                  <div key={f.code} className={`rounded-lg border px-2.5 py-1.5 ${st.box}`}>
                                    <span className={`font-bold flex items-center gap-1.5 ${st.title}`}>
                                      <span className={`inline-block h-2 w-2 rounded-full shrink-0 ${st.dot}`} />
                                      {f.label}
                                    </span>
                                    <div className="text-slate-600 mt-0.5">{f.detail}</div>
                                  </div>
                                )
                              })}
                            </td>
                            <td className="px-3 py-2.5">
                              {renderReviewBlock(c.bookingId, c.guestName, c.bookingTakenBy, "cancellation", c.review)}
                            </td>
                            <td className="px-3 py-2.5 text-center whitespace-nowrap print:hidden">
                              <div className="inline-flex items-center gap-1">
                                <Button
                                  size="sm"
                                  className="h-7 px-2.5 text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white"
                                  onClick={() => openWhatsApp(c.salesPhone, waText)}
                                  title={c.salesPhone ? `Send WhatsApp alert to ${c.bookingTakenBy}` : "Share via WhatsApp"}
                                >
                                  <MessageCircle className="mr-1 h-3 w-3" />
                                  WhatsApp
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 px-2 text-[11px]"
                                  onClick={() => copyText(waText)}
                                  title="Copy alert text"
                                >
                                  <Copy className="h-3 w-3" />
                                </Button>
                              </div>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* ── TAB 3: EMPLOYEE-WISE MANAGEMENT SUMMARY ──────────────────── */}
            {tab === "employees" && (
              <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs">
                <div className="px-4 py-3 border-b border-slate-100 bg-slate-50/80 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-extrabold text-slate-900">
                      Employee-Wise Audit Summary (Click any employee to inspect bookings)
                    </h2>
                    <p className="text-xs text-slate-500">
                      Shows cancellations (PMS vs Auto Released), discount %, invoice flags &amp; audit verification progress per sales person.
                    </p>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-100/90 text-[10px] font-bold uppercase text-slate-600 border-b border-slate-200">
                      <tr>
                        <th className="px-3 py-2.5 text-left">Sales Employee</th>
                        <th className="px-3 py-2.5 text-right">Placed (Count / %)</th>
                        <th className="px-3 py-2.5 text-right">Placed Value</th>
                        <th className="px-3 py-2.5 text-center">PMS Cancelled</th>
                        <th className="px-3 py-2.5 text-center">Auto Released</th>
                        <th className="px-3 py-2.5 text-center">Total Cancel %</th>
                        <th className="px-3 py-2.5 text-center">Avg / Max Disc %</th>
                        <th className="px-3 py-2.5 text-center">High Disc (≥20%)</th>
                        <th className="px-3 py-2.5 text-center">Invoice Flags</th>
                        <th className="px-3 py-2.5 text-center">Reviewed</th>
                        <th className="px-3 py-2.5 text-center print:hidden">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredEmployees.length === 0 ? (
                        <tr>
                          <td colSpan={11} className="p-8 text-center text-slate-400">
                            No employee records found for this period.
                          </td>
                        </tr>
                      ) : (
                        filteredEmployees.map((emp) => {
                          const waEmpText = buildEmployeeSummaryWhatsAppText(emp, audit.from, audit.to)
                          return (
                            <tr
                              key={emp.employeeName}
                              onClick={() => {
                                setEmpModalFilter("all")
                                setSelectedEmployee(emp)
                              }}
                              className="hover:bg-indigo-50/40 cursor-pointer transition-colors"
                            >
                              <td className="px-3 py-2.5 font-bold text-slate-900 whitespace-nowrap">
                                <div className="flex items-center gap-2">
                                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-teal-100 text-teal-800 text-[11px] font-extrabold">
                                    {emp.employeeName.slice(0, 2).toUpperCase()}
                                  </span>
                                  <div>
                                    <div className="text-indigo-700 hover:underline">{emp.employeeName}</div>
                                    <div className="text-[10px] font-normal text-slate-400">
                                      Click for {emp.bookings.length} bookings →
                                    </div>
                                  </div>
                                </div>
                              </td>
                              <td className="px-3 py-2.5 text-right whitespace-nowrap">
                                <span className="font-bold text-slate-900">{emp.placedCount}</span>{" "}
                                <span className="text-[11px] text-slate-500">({emp.placedSharePct}%)</span>
                              </td>
                              <td className="px-3 py-2.5 text-right whitespace-nowrap font-semibold text-slate-800">
                                {inr(emp.placedValueInr)}
                              </td>
                              <td className="px-3 py-2.5 text-center">
                                <span
                                  className={`rounded-full px-2 py-0.5 font-bold ${
                                    emp.pmsCancelledCount > 0
                                      ? "bg-rose-100 text-rose-800"
                                      : "text-slate-400"
                                  }`}
                                >
                                  {emp.pmsCancelledCount}
                                </span>
                              </td>
                              <td className="px-3 py-2.5 text-center">
                                <span
                                  className={`rounded-full px-2 py-0.5 font-bold ${
                                    emp.autoReleasedCount > 0
                                      ? "bg-cyan-100 text-cyan-800"
                                      : "text-slate-400"
                                  }`}
                                >
                                  {emp.autoReleasedCount}
                                </span>
                              </td>
                              <td className="px-3 py-2.5 text-center whitespace-nowrap">
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                                    emp.cancelRatePct >= 25
                                      ? "bg-rose-600 text-white"
                                      : emp.cancelRatePct > 0
                                      ? "bg-rose-100 text-rose-800"
                                      : "bg-emerald-50 text-emerald-700"
                                  }`}
                                >
                                  {emp.cancelledCount} ({emp.cancelRatePct}%)
                                </span>
                              </td>
                              <td className="px-3 py-2.5 text-center whitespace-nowrap">
                                <span className="font-bold text-sky-800">{emp.avgDiscountPct}%</span>
                                <span className="text-slate-400"> / </span>
                                <span className="font-semibold text-slate-700">{emp.maxDiscountPct}%</span>
                                <div className="text-[10px] text-slate-400">
                                  {emp.discountedCount} discounted
                                </div>
                              </td>
                              <td className="px-3 py-2.5 text-center">
                                <span
                                  className={`rounded-full px-2 py-0.5 font-bold ${
                                    emp.highDiscountCount > 0
                                      ? "bg-amber-100 text-amber-800"
                                      : "text-slate-400"
                                  }`}
                                >
                                  {emp.highDiscountCount}
                                  {emp.unapprovedHighDiscountCount > 0 && ` (${emp.unapprovedHighDiscountCount} unapp)`}
                                </span>
                              </td>
                              <td className="px-3 py-2.5 text-center whitespace-nowrap">
                                <span
                                  className={`rounded-full px-2 py-0.5 font-bold ${
                                    emp.discrepancyCount > 0
                                      ? "bg-amber-100 text-amber-800"
                                      : "bg-emerald-50 text-emerald-700"
                                  }`}
                                >
                                  {emp.discrepancyCount} ({emp.discrepancyRatePct}%)
                                </span>
                              </td>
                              <td className="px-3 py-2.5 text-center whitespace-nowrap text-[11px]">
                                <span className="text-emerald-700 font-bold">{emp.verifiedCount}✓</span>
                                {" · "}
                                <span className="text-amber-700 font-bold">{emp.queryCount}?</span>
                              </td>
                              <td
                                className="px-3 py-2.5 text-center whitespace-nowrap print:hidden"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <Button
                                  size="sm"
                                  className="h-7 px-2.5 text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white"
                                  onClick={() => openWhatsApp(emp.salesPhone, waEmpText)}
                                >
                                  <MessageCircle className="mr-1 h-3 w-3" />
                                  Alert
                                </Button>
                              </td>
                            </tr>
                          )
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* ── TAB 4: APPROVAL REQUESTS ─────────────────────────────────── */}
            {tab === "approvals" && (
              <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs">
                <table className="w-full text-xs">
                  <thead className="bg-slate-100/90 text-[10px] font-bold uppercase text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-3 py-2.5 text-left">HT ID</th>
                      <th className="px-3 py-2.5 text-left">Booking</th>
                      <th className="px-3 py-2.5 text-left">Requested by</th>
                      <th className="px-3 py-2.5 text-left">Delegated to</th>
                      <th className="px-3 py-2.5 text-left">Level</th>
                      <th className="px-3 py-2.5 text-left">Sheet status</th>
                      <th className="px-3 py-2.5 text-left">Created</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {audit.approvals.length === 0 && (
                      <tr>
                        <td colSpan={7} className="p-8 text-center text-slate-400">
                          No approval requests in this period
                        </td>
                      </tr>
                    )}
                    {audit.approvals.map((a) => (
                      <tr key={a.htId || a.createdAt + a.bookingId} className="hover:bg-slate-50">
                        <td className="px-3 py-2.5 font-bold text-slate-900">{a.htId || "—"}</td>
                        <td className="px-3 py-2.5 font-semibold text-teal-800">{a.bookingId}</td>
                        <td className="px-3 py-2.5">{a.requestedBy}</td>
                        <td className="px-3 py-2.5">{a.delegatedTo}</td>
                        <td className="px-3 py-2.5">{a.level}</td>
                        <td className="px-3 py-2.5">{a.status}</td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          {new Date(a.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <p className="text-[11px] text-slate-400">
              Generated {formatIstDateTime(audit.generatedAt)} · Period {audit.from} → {audit.to}. Flags are rule-based hints for review, not confirmed errors.
            </p>
          </>
        )}

        {!audit && loading && (
          <div className="flex justify-center p-16 text-slate-500">
            <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Loading audit…
          </div>
        )}
      </div>

      {/* ── Review & Note Dialog (Supports Verified + Query with Visible Notes) ── */}
      {reviewDialog && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          onClick={() => !savingReview && setReviewDialog(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className={`px-5 py-3.5 border-b flex items-center justify-between ${
                reviewDialog.status === "Verified"
                  ? "bg-emerald-50 border-emerald-200"
                  : "bg-amber-50 border-amber-200"
              }`}
            >
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Mark as {reviewDialog.status} — {reviewDialog.bookingId}
                </h3>
                <p className="text-xs text-slate-600">
                  {reviewDialog.guestName} · Sales: {reviewDialog.salesPerson}
                </p>
              </div>
              <button
                type="button"
                disabled={savingReview}
                onClick={() => setReviewDialog(null)}
                className="rounded-lg p-1 text-slate-500 hover:bg-white/70"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <label className="block text-xs font-bold text-slate-700">
                Audit Note {reviewDialog.status === "Query" ? "(Required)" : "(Optional — printed on row)"}
              </label>
              <Textarea
                rows={4}
                maxLength={500}
                value={reviewDialog.note}
                onChange={(e) =>
                  setReviewDialog((prev) => (prev ? { ...prev, note: e.target.value } : prev))
                }
                placeholder={
                  reviewDialog.status === "Query"
                    ? "Describe the discrepancy or reason query for the sales person..."
                    : "Optional verification remarks (will be printed with timestamp)..."
                }
                className="text-xs"
              />
              <p className="text-[11px] text-slate-400">
                Exact IST verification timestamp will be saved and displayed automatically.
              </p>
            </div>
            <div className="px-5 py-3 border-t border-slate-100 bg-slate-50 flex justify-end gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={savingReview}
                onClick={() => setReviewDialog(null)}
              >
                Cancel
              </Button>
              <Button
                size="sm"
                disabled={savingReview}
                onClick={submitReviewDialog}
                className={
                  reviewDialog.status === "Verified"
                    ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                    : "bg-amber-600 hover:bg-amber-700 text-white"
                }
              >
                {savingReview && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                Save {reviewDialog.status}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ── Employee Detail Popup Modal ─────────────────────────────────── */}
      {selectedEmployee && audit && (() => {
        const filteredEmpBookings = selectedEmployee.bookings.filter((b) => {
          if (empModalFilter === "cancelled") return b.cancelled
          if (empModalFilter === "high_discount") return b.discountPercent >= 20
          if (empModalFilter === "discrepancy") return b.hasDiscrepancy
          return true
        })
        const waEmpText = buildEmployeeSummaryWhatsAppText(selectedEmployee, audit.from, audit.to)
        return (
          <div
            className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-4"
            onClick={() => setSelectedEmployee(null)}
          >
            <div
              className="w-full max-w-5xl max-h-[90vh] rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 py-4 border-b border-slate-200 bg-gradient-to-r from-teal-700 to-emerald-700 text-white flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-teal-100">
                    Sales Employee Audit Summary ({audit.from} → {audit.to})
                  </p>
                  <h3 className="text-lg font-extrabold">{selectedEmployee.employeeName}</h3>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    className="h-8 bg-white text-emerald-800 hover:bg-emerald-50 text-xs font-bold"
                    onClick={() => openWhatsApp(selectedEmployee.salesPhone, waEmpText)}
                  >
                    <MessageCircle className="mr-1.5 h-3.5 w-3.5" />
                    Send WhatsApp Summary
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 border-white/40 bg-white/10 text-white hover:bg-white/20 text-xs"
                    onClick={() => setSelectedEmployee(null)}
                  >
                    Close
                  </Button>
                </div>
              </div>

              <div className="p-4 border-b border-slate-100 bg-slate-50 grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
                <div className="rounded-xl bg-white border border-slate-200 p-2.5">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Placed</div>
                  <div className="text-base font-extrabold text-slate-900">
                    {selectedEmployee.placedCount} ({selectedEmployee.placedSharePct}%)
                  </div>
                  <div className="text-[10px] text-slate-500">{inr(selectedEmployee.placedValueInr)}</div>
                </div>
                <div className="rounded-xl bg-white border border-rose-200 p-2.5">
                  <div className="text-[10px] font-bold uppercase text-rose-600">Cancelled</div>
                  <div className="text-base font-extrabold text-rose-700">
                    {selectedEmployee.cancelledCount} ({selectedEmployee.cancelRatePct}%)
                  </div>
                  <div className="text-[10px] text-slate-500">
                    PMS {selectedEmployee.pmsCancelledCount} · Auto {selectedEmployee.autoReleasedCount}
                  </div>
                </div>
                <div className="rounded-xl bg-white border border-sky-200 p-2.5">
                  <div className="text-[10px] font-bold uppercase text-sky-600">Discounts</div>
                  <div className="text-base font-extrabold text-sky-800">
                    Avg {selectedEmployee.avgDiscountPct}%
                  </div>
                  <div className="text-[10px] text-slate-500">
                    Max {selectedEmployee.maxDiscountPct}% · {selectedEmployee.highDiscountCount} ≥20%
                  </div>
                </div>
                <div className="rounded-xl bg-white border border-amber-200 p-2.5">
                  <div className="text-[10px] font-bold uppercase text-amber-700">Invoice Flags</div>
                  <div className="text-base font-extrabold text-amber-800">
                    {selectedEmployee.discrepancyCount} ({selectedEmployee.discrepancyRatePct}%)
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {selectedEmployee.unapprovedHighDiscountCount} unapproved ≥20%
                  </div>
                </div>
                <div className="rounded-xl bg-white border border-emerald-200 p-2.5">
                  <div className="text-[10px] font-bold uppercase text-emerald-700">Audit Status</div>
                  <div className="text-base font-extrabold text-emerald-800">
                    {selectedEmployee.verifiedCount} Verified
                  </div>
                  <div className="text-[10px] text-amber-700">{selectedEmployee.queryCount} Query</div>
                </div>
              </div>

              <div className="px-4 py-2.5 border-b border-slate-100 flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: "all", label: `All Bookings (${selectedEmployee.bookings.length})` },
                    { id: "cancelled", label: `Cancelled (${selectedEmployee.cancelledCount})` },
                    { id: "high_discount", label: `High Discount ≥20% (${selectedEmployee.highDiscountCount})` },
                    { id: "discrepancy", label: `Invoice Flags (${selectedEmployee.discrepancyCount})` },
                  ] as Array<{ id: EmpModalFilter; label: string }>
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setEmpModalFilter(f.id)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                      empModalFilter === f.id
                        ? "bg-teal-700 text-white"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="flex-1 overflow-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 sticky top-0 border-b border-slate-200">
                    <tr>
                      <th className="px-3 py-2 text-left">Booking ID</th>
                      <th className="px-3 py-2 text-left">Client</th>
                      <th className="px-3 py-2 text-left">Stay</th>
                      <th className="px-3 py-2 text-right">Invoice</th>
                      <th className="px-3 py-2 text-center">Disc %</th>
                      <th className="px-3 py-2 text-left">Status / Flags</th>
                      <th className="px-3 py-2 text-left">Audit Note &amp; Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredEmpBookings.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="p-8 text-center text-slate-400">
                          No bookings in this filter.
                        </td>
                      </tr>
                    ) : (
                      filteredEmpBookings.map((b) => (
                        <tr key={b.bookingId} className="hover:bg-slate-50">
                          <td className="px-3 py-2 font-bold text-teal-800 whitespace-nowrap">
                            {b.bookingId}
                            <div className="font-normal text-[10px] text-slate-400">{b.bookingDate}</div>
                          </td>
                          <td className="px-3 py-2 font-semibold text-slate-900">{b.guestName}</td>
                          <td className="px-3 py-2 whitespace-nowrap text-slate-600">
                            {b.arrivalDate} → {b.departureDate}
                          </td>
                          <td className="px-3 py-2 text-right whitespace-nowrap font-bold">
                            {money(b.currency, b.invoiceAmount)}
                          </td>
                          <td className="px-3 py-2 text-center font-bold">
                            <span
                              className={
                                b.discountPercent >= 20
                                  ? "rounded bg-rose-100 px-1.5 py-0.5 text-rose-800"
                                  : "text-slate-700"
                              }
                            >
                              {b.discountPercent}%
                            </span>
                          </td>
                          <td className="px-3 py-2">
                            {b.cancelled ? (
                              <div>
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                    b.cancellationType === "auto_released"
                                      ? "bg-cyan-100 text-cyan-800"
                                      : "bg-rose-100 text-rose-800"
                                  }`}
                                >
                                  {b.cancellationType === "auto_released" ? "Auto Released" : "PMS Cancelled"}
                                </span>
                                {b.cancelReason && (
                                  <div className="text-[11px] text-slate-600 mt-0.5">{b.cancelReason}</div>
                                )}
                              </div>
                            ) : b.hasDiscrepancy ? (
                              <div className="space-y-0.5">
                                {b.flagLabels.map((lbl) => (
                                  <div key={lbl} className="text-[11px] font-semibold text-amber-800">
                                    • {lbl}
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <span className="text-emerald-700 font-semibold">Clean</span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-[11px]">
                            {b.review ? (
                              <div>
                                <span
                                  className={`font-bold ${
                                    b.review.status === "Verified" ? "text-emerald-700" : "text-amber-700"
                                  }`}
                                >
                                  {b.review.status}
                                </span>{" "}
                                <span className="text-slate-500">
                                  ({formatIstDateTime(b.review.reviewedAt)})
                                </span>
                                {b.review.note && (
                                  <div className="text-slate-700 mt-0.5">{b.review.note}</div>
                                )}
                              </div>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )
      })()}
    </div>
  )
}
