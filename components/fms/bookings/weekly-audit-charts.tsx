"use client"

import { useMemo, useState } from "react"
import { BarChart3, ChevronDown, ChevronUp } from "lucide-react"
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"
import { Button } from "@/components/ui/button"
import type { WeeklyAudit } from "@/lib/weekly-booking-audit"

const FLAG_BAR_COLORS: Record<string, { label: string; color: string }> = {
  TARIFF_MATH: { label: "Tariff math mismatch", color: "#e11d48" },
  PI_PAYMENT_MISMATCH: { label: "PI vs collection differ", color: "#f97316" },
  FX_SUSPECT: { label: "FX / INR-stored suspect", color: "#9333ea" },
  DISCOUNT_NO_APPROVAL: { label: "Discount ≥ 20% unapproved", color: "#d97706" },
  NO_PI: { label: "No PI generated", color: "#64748b" },
  ADVANCE_RECEIVED: { label: "Advance received (Cancel)", color: "#c026d3" },
  NO_REASON: { label: "Cancel reason missing", color: "#dc2626" },
  REVIEW_REASON: { label: "Test / duplicate reason", color: "#4f46e5" },
  NO_REMARKS: { label: "Cancel remarks missing", color: "#0284c7" },
}

export default function WeeklyAuditCharts({ audit }: { audit: WeeklyAudit }) {
  const [expanded, setExpanded] = useState(true)

  const trendData = useMemo(() => audit.dailyTrend || [], [audit.dailyTrend])

  const flagMix = useMemo(() => {
    const counts = new Map<string, number>()
    for (const d of audit.discrepancies) {
      for (const f of d.flags) {
        counts.set(f.code, (counts.get(f.code) || 0) + 1)
      }
    }
    for (const c of audit.cancellations) {
      for (const f of c.flags) {
        counts.set(f.code, (counts.get(f.code) || 0) + 1)
      }
    }
    return [...counts.entries()]
      .map(([code, count]) => ({
        code,
        label: FLAG_BAR_COLORS[code]?.label || code,
        color: FLAG_BAR_COLORS[code]?.color || "#f59e0b",
        count,
      }))
      .sort((a, b) => b.count - a.count)
  }, [audit.discrepancies, audit.cancellations])

  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-50 border border-teal-200 text-teal-700">
            <BarChart3 className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-extrabold text-slate-900">
              Audit Trend &amp; Graph View — Cancellations, Discounts &amp; Invoice Flags
            </h2>
            <p className="text-[11px] text-slate-500">
              Day-by-day trend ({audit.from} → {audit.to}) with Avg Discount % curve &amp; Flag distribution
            </p>
          </div>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-7 px-2.5 text-xs print:hidden"
          onClick={() => setExpanded((v) => !v)}
        >
          {expanded ? (
            <>
              <ChevronUp className="mr-1 h-3.5 w-3.5" /> Hide Graph
            </>
          ) : (
            <>
              <ChevronDown className="mr-1 h-3.5 w-3.5" /> Show Graph
            </>
          )}
        </Button>
      </div>

      {expanded && (
        <div className="mt-4 grid grid-cols-1 xl:grid-cols-3 gap-4">
          {/* Chart 1: Combined Trend — Cancellations, Invoice Flags, Discounted Bookings & Avg Discount % */}
          <div className="xl:col-span-2 rounded-xl border border-slate-200/80 bg-slate-50/40 p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-800">
                Daily Trend: Cancellations, Invoice Flags, Discounted Bookings &amp; Avg Discount %
              </span>
              <span className="text-[10px] font-semibold text-slate-500">
                Left axis: Booking Count · Right axis: Avg Discount %
              </span>
            </div>
            {trendData.length === 0 ? (
              <div className="flex h-64 items-center justify-center text-xs text-slate-400">
                No trend data for this period
              </div>
            ) : (
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={trendData} margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#475569" }} />
                    <YAxis yAxisId="left" allowDecimals={false} tick={{ fontSize: 11, fill: "#475569" }} />
                    <YAxis
                      yAxisId="right"
                      orientation="right"
                      unit="%"
                      domain={[0, "auto"]}
                      tick={{ fontSize: 11, fill: "#7c3aed" }}
                    />
                    <Tooltip
                      contentStyle={{
                        borderRadius: 10,
                        border: "1px solid #cbd5e1",
                        fontSize: 12,
                        boxShadow: "0 6px 20px rgba(15,23,42,0.08)",
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: 11, paddingTop: 6 }} />
                    <Bar
                      yAxisId="left"
                      dataKey="pmsCancelled"
                      name="PMS Cancelled"
                      stackId="cancel"
                      fill="#e11d48"
                      radius={[0, 0, 0, 0]}
                      maxBarSize={24}
                    />
                    <Bar
                      yAxisId="left"
                      dataKey="autoReleased"
                      name="Auto Released"
                      stackId="cancel"
                      fill="#0891b2"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={24}
                    />
                    <Bar
                      yAxisId="left"
                      dataKey="invoiceFlags"
                      name="Invoice Flags"
                      fill="#f59e0b"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={24}
                    />
                    <Bar
                      yAxisId="left"
                      dataKey="discountedCount"
                      name="Discounted Bookings"
                      fill="#0284c7"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={24}
                    />
                    <Line
                      yAxisId="left"
                      type="monotone"
                      dataKey="actualPlaced"
                      name="Actual Net Bookings"
                      stroke="#059669"
                      strokeWidth={2}
                      strokeDasharray="4 3"
                      dot={{ r: 3 }}
                    />
                    <Line
                      yAxisId="right"
                      type="monotone"
                      dataKey="avgDiscountPct"
                      name="Avg Discount %"
                      stroke="#7c3aed"
                      strokeWidth={2.5}
                      dot={{ r: 3.5, fill: "#7c3aed" }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* Chart 2: Flag Breakdown by Fixed Color Code */}
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/40 p-3">
            <div className="mb-2">
              <span className="text-xs font-bold text-slate-800">Flag Breakdown (Fixed Color Code)</span>
              <p className="text-[10px] text-slate-500">All Invoice + Cancellation flags in period</p>
            </div>
            {flagMix.length === 0 ? (
              <div className="flex h-64 items-center justify-center text-xs text-emerald-700 font-semibold">
                No flags raised in this period 🎉
              </div>
            ) : (
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={flagMix}
                    layout="vertical"
                    margin={{ top: 4, right: 18, left: 6, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                    <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: "#475569" }} />
                    <YAxis
                      type="category"
                      dataKey="label"
                      width={132}
                      tick={{ fontSize: 10, fill: "#334155", fontWeight: 600 }}
                    />
                    <Tooltip
                      contentStyle={{
                        borderRadius: 10,
                        border: "1px solid #cbd5e1",
                        fontSize: 12,
                      }}
                    />
                    <Bar dataKey="count" name="Bookings" radius={[0, 6, 6, 0]} maxBarSize={20}>
                      {flagMix.map((entry) => (
                        <Cell key={entry.code} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
