"use client"

import { useState, useEffect } from "react"
import { format } from "date-fns"
import { ErrorBoundary } from "./error-boundary"
import { LoadingSkeleton } from "./loading-skeleton"
import { TrendingUp, TrendingDown } from "lucide-react"

export interface KPIData {
  totalLeads: number
  convertedLeads: number
  unverifiedConversions?: number
  conversionRate: number
  revenueINR: number
  unverifiedRevenueINR?: number
  adSpendINR?: number
  roas?: number
  roiPct: number
  trafficUsers?: number
  trends: {
    totalLeads: number[]
    convertedLeads: number[]
    revenueINR: number[]
    conversionRate?: number[]
    roiPct?: number[]
  }
  planVsActual: {
    totalLeads: { plan: number; actual: number }
    convertedLeads: { plan: number; actual: number }
    revenueINR: { plan: number; actual: number }
    conversionRate: { plan: number; actual: number }
    roiPct: { plan: number; actual: number }
  }
  mom: {
    totalLeads: number
    convertedLeads: number
    conversionRate: number
    revenueINR: number
    roiPct: number
  }
}

function buildFilterParams(filters: any): string {
  if (!filters) return ""
  const params = new URLSearchParams()
  if (Array.isArray(filters.properties) && filters.properties.length > 0) {
    params.set("companies", filters.properties.join(","))
  }
  if (filters.dateRangeType) {
    params.set("range", filters.dateRangeType)
  }
  if (filters.dateRange?.from) {
    params.set("from", format(filters.dateRange.from, "yyyy-MM-dd"))
  }
  if (filters.dateRange?.to) {
    params.set("to", format(filters.dateRange.to, "yyyy-MM-dd"))
  }
  if (filters.year) {
    params.set("year", String(filters.year))
  }
  if (Array.isArray(filters.months) && filters.months.length > 0) {
    params.set("months", filters.months.join(","))
  }
  if (Array.isArray(filters.channels) && filters.channels.length > 0) {
    params.set("channels", filters.channels.join(","))
  }
  if (filters.searchQuery) {
    params.set("search", String(filters.searchQuery))
  }
  return params.toString()
}

export function KPISection({
  filters,
  externalData,
  externalLoading,
  externalError,
}: {
  filters: any
  externalData?: KPIData | null
  externalLoading?: boolean
  externalError?: string | null
}) {
  const isControlled = externalData !== undefined || externalLoading !== undefined
  const [internalData, setInternalData] = useState<KPIData | null>(null)
  const [internalLoading, setInternalLoading] = useState(!isControlled)
  const [internalError, setInternalError] = useState<string | null>(null)

  const queryString = buildFilterParams(filters)

  useEffect(() => {
    if (isControlled) return
    let active = true
    const fetchKPIData = async () => {
      try {
        setInternalLoading(true)
        setInternalError(null)
        const url = queryString ? `/api/marketing/kpis?${queryString}` : "/api/marketing/kpis"
        const response = await fetch(url, { cache: "no-store" })
        if (!response.ok) {
          throw new Error(`Failed to fetch KPI data: ${response.status}`)
        }
        const data = await response.json()
        if (active) setInternalData(data)
      } catch (err) {
        console.error("Failed to fetch KPI data:", err)
        if (active) setInternalError(err instanceof Error ? err.message : "Failed to load KPI data")
      } finally {
        if (active) setInternalLoading(false)
      }
    }

    fetchKPIData()
    return () => {
      active = false
    }
  }, [isControlled, queryString])

  const kpiData = isControlled ? externalData ?? null : internalData
  const loading = isControlled ? Boolean(externalLoading && !kpiData) : internalLoading
  const error = isControlled ? externalError ?? null : internalError

  if (loading) {
    return (
      <div className="w-full mt-6 sm:mt-8">
        <div className="border-2 border-slate-300 rounded-2xl overflow-hidden shadow-lg bg-white">
          <div className="bg-gradient-to-r from-teal-50 via-cyan-50 to-blue-50 border-b-2 border-slate-200">
            <div className="flex items-center justify-between gap-4 px-4 sm:px-6 py-5">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 bg-gray-200 rounded-lg animate-pulse" />
                <div className="space-y-2">
                  <div className="h-5 bg-gray-200 rounded w-48 animate-pulse" />
                  <div className="h-4 bg-gray-100 rounded w-32 animate-pulse" />
                </div>
              </div>
            </div>
          </div>
          <div className="p-4 sm:p-6">
            <LoadingSkeleton type="kpi" count={5} />
          </div>
        </div>
      </div>
    )
  }

  if (error || !kpiData) {
    return (
      <ErrorBoundary>
        <div className="w-full mt-6 sm:mt-8">
          <div className="border-2 border-slate-300 rounded-2xl overflow-hidden shadow-lg bg-white p-8 text-center">
            <h3 className="text-lg font-semibold text-gray-900 mb-2">Unable to Load KPI Data</h3>
            <p className="text-sm text-gray-600 mb-4">{error || "Failed to load KPI data"}</p>
            <button
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#2f6b4f] text-white rounded-lg hover:bg-[#1f4d38] transition-colors text-sm font-medium"
            >
              Try Again
            </button>
          </div>
        </div>
      </ErrorBoundary>
    )
  }

  const formatNumber = (num: number) => Math.round(num || 0).toLocaleString("en-IN")
  const formatCurrency = (num: number) => `₹${Math.round(num || 0).toLocaleString("en-IN")}`
  const formatPercent = (num: number) => `${Number.isFinite(num) ? num.toFixed(1) : "0.0"}%`
  const safePlanDelta = (actual: number, plan: number) => {
    if (!plan || plan === 0) return actual > 0 ? 100 : 0
    return ((actual - plan) / Math.abs(plan)) * 100
  }

  const normalizeSparkline = (series?: number[]): number[] => {
    const clean = Array.isArray(series) && series.length > 0 ? series : [0]
    const maxVal = Math.max(...clean.map((v) => Math.abs(v)), 1)
    return clean.slice(-12).map((v) => Math.max(10, Math.min(100, Math.round((Math.max(0, v) / maxVal) * 100))))
  }

  const kpiCards = [
    {
      title: "TOTAL LEADS",
      subtitle: "Verified CRM Buffer Enquiries",
      value: formatNumber(kpiData.totalLeads),
      change: kpiData.mom.totalLeads,
      plan: formatNumber(kpiData.planVsActual.totalLeads.plan),
      actual: formatNumber(kpiData.planVsActual.totalLeads.actual),
      planVsActual: safePlanDelta(kpiData.planVsActual.totalLeads.actual, kpiData.planVsActual.totalLeads.plan),
      sparkline: normalizeSparkline(kpiData.trends.totalLeads),
      gradient: "from-blue-50 to-indigo-50",
      border: "border-blue-200",
      accent: "from-blue-500 to-indigo-500",
    },
    {
      title: "CONVERTED LEADS",
      subtitle:
        (kpiData.unverifiedConversions || 0) > 0
          ? `+${formatNumber(kpiData.unverifiedConversions || 0)} provisional`
          : "Verified Orders & Bookings",
      value: formatNumber(kpiData.convertedLeads),
      change: kpiData.mom.convertedLeads,
      plan: formatNumber(kpiData.planVsActual.convertedLeads.plan),
      actual: formatNumber(kpiData.planVsActual.convertedLeads.actual),
      planVsActual: safePlanDelta(
        kpiData.planVsActual.convertedLeads.actual,
        kpiData.planVsActual.convertedLeads.plan
      ),
      sparkline: normalizeSparkline(kpiData.trends.convertedLeads),
      gradient: "from-purple-50 to-pink-50",
      border: "border-purple-200",
      accent: "from-purple-500 to-pink-500",
    },
    {
      title: "CONVERSION %",
      subtitle: "Verified Conversions / Leads",
      value: formatPercent(kpiData.conversionRate * 100),
      change: kpiData.mom.conversionRate,
      plan: formatPercent(kpiData.planVsActual.conversionRate.plan * 100),
      actual: formatPercent(kpiData.planVsActual.conversionRate.actual * 100),
      planVsActual: safePlanDelta(
        kpiData.planVsActual.conversionRate.actual,
        kpiData.planVsActual.conversionRate.plan
      ),
      sparkline: normalizeSparkline(kpiData.trends.conversionRate || kpiData.trends.convertedLeads),
      gradient: "from-amber-50 to-orange-50",
      border: "border-amber-200",
      accent: "from-amber-500 to-orange-500",
    },
    {
      title: "VERIFIED REVENUE",
      subtitle:
        (kpiData.unverifiedRevenueINR || 0) > 0
          ? `Provisional: ${formatCurrency(kpiData.unverifiedRevenueINR || 0)}`
          : "Confirmed Sales Value",
      value: formatCurrency(kpiData.revenueINR),
      change: kpiData.mom.revenueINR,
      plan: formatCurrency(kpiData.planVsActual.revenueINR.plan),
      actual: formatCurrency(kpiData.planVsActual.revenueINR.actual),
      planVsActual: safePlanDelta(kpiData.planVsActual.revenueINR.actual, kpiData.planVsActual.revenueINR.plan),
      sparkline: normalizeSparkline(kpiData.trends.revenueINR),
      gradient: "from-emerald-50 to-teal-50",
      border: "border-emerald-200",
      accent: "from-emerald-500 to-teal-500",
    },
    {
      title: "ROI %",
      subtitle:
        kpiData.adSpendINR !== undefined
          ? `Spend: ${formatCurrency(kpiData.adSpendINR)} · ROAS: ${(kpiData.roas || 0).toFixed(2)}x`
          : "Return on Ad Spend",
      value: formatPercent(kpiData.roiPct),
      change: kpiData.mom.roiPct,
      plan: formatPercent(kpiData.planVsActual.roiPct.plan),
      actual: formatPercent(kpiData.planVsActual.roiPct.actual),
      planVsActual: kpiData.planVsActual.roiPct.actual - kpiData.planVsActual.roiPct.plan,
      sparkline: normalizeSparkline(kpiData.trends.roiPct || kpiData.trends.revenueINR),
      gradient: "from-rose-50 to-red-50",
      border: "border-rose-200",
      accent: "from-rose-500 to-red-500",
    },
  ]

  return (
    <ErrorBoundary>
      <div className="w-full mt-6 sm:mt-8">
        <div className="border-2 border-slate-300 rounded-2xl overflow-hidden shadow-lg bg-white">
          {/* Header Section */}
          <div className="bg-gradient-to-r from-teal-50 via-cyan-50 to-blue-50 border-b-2 border-slate-200">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 px-4 sm:px-6 py-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="p-2 rounded-md bg-indigo-100 shrink-0">
                  <TrendingUp className="h-4 w-4 text-indigo-600" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-semibold text-slate-800 leading-tight truncate">
                    Key Performance Indicators
                  </h3>
                  <p className="text-xs text-slate-500 truncate">
                    Live SQL database metrics & period-over-period performance
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                {kpiData.adSpendINR !== undefined && (
                  <span className="px-2.5 py-1 rounded-full bg-white border border-slate-200 text-slate-700 font-medium whitespace-nowrap tabular-nums">
                    Ad Spend: <strong className="text-slate-900">{formatCurrency(kpiData.adSpendINR)}</strong>
                  </span>
                )}
                {kpiData.roas !== undefined && (
                  <span className="px-2.5 py-1 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-700 font-semibold whitespace-nowrap tabular-nums">
                    ROAS: {kpiData.roas.toFixed(2)}x
                  </span>
                )}
                {(kpiData.trafficUsers || 0) > 0 && (
                  <span className="px-2.5 py-1 rounded-full bg-teal-50 border border-teal-200 text-teal-700 font-medium whitespace-nowrap tabular-nums">
                    Traffic: <strong>{formatNumber(kpiData.trafficUsers || 0)}</strong>
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* KPI Cards Grid */}
          <div className="p-3 sm:p-5 lg:p-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5 gap-3 sm:gap-4">
              {kpiCards.map((card, index) => (
                <div
                  key={index}
                  className={`relative flex flex-col bg-white border ${card.border} rounded-xl shadow-sm hover:shadow-lg transition-all duration-200 overflow-hidden min-w-0`}
                >
                  <div className={`absolute top-0 left-0 right-0 h-1 bg-gradient-to-r ${card.accent}`} />
                  <div className={`absolute inset-0 bg-gradient-to-br ${card.gradient} opacity-40`} />

                  <div className="relative flex flex-col flex-1 p-3.5 sm:p-4 gap-2.5 sm:gap-3 min-w-0">
                    <div className="flex items-start justify-between gap-2 min-w-0">
                      <div className="min-w-0 flex-1">
                        <h3 className="text-[11px] sm:text-xs font-semibold text-slate-600 uppercase tracking-wide leading-tight">
                          {card.title}
                        </h3>
                        <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-2 leading-snug" title={card.subtitle}>
                          {card.subtitle}
                        </p>
                      </div>
                      <div
                        title="Change vs previous equivalent period"
                        className={`inline-flex items-center gap-0.5 text-[11px] sm:text-xs font-bold shrink-0 whitespace-nowrap tabular-nums px-1.5 py-0.5 rounded-md ${
                          card.change >= 0 ? "text-green-700 bg-green-50" : "text-red-700 bg-red-50"
                        }`}
                      >
                        {card.change >= 0 ? (
                          <TrendingUp className="w-3 h-3 shrink-0" />
                        ) : (
                          <TrendingDown className="w-3 h-3 shrink-0" />
                        )}
                        {formatPercent(Math.abs(card.change))}
                      </div>
                    </div>

                    <div
                      className="text-xl sm:text-2xl font-bold text-slate-900 tabular-nums leading-tight truncate"
                      title={card.value}
                    >
                      {card.value}
                    </div>

                    {/* Real Data Sparkline */}
                    <div className="h-7 sm:h-8 flex items-end gap-0.5 mt-auto">
                      {card.sparkline.map((pct, i) => (
                        <div
                          key={i}
                          className={`flex-1 bg-gradient-to-t ${card.accent} opacity-45 rounded-t`}
                          style={{ height: `${pct}%` }}
                        />
                      ))}
                    </div>

                    {/* Plan vs Actual */}
                    <div className="pt-2 border-t border-slate-200/80 space-y-1.5 min-w-0">
                      <div className="flex items-center justify-between gap-2 text-[11px] sm:text-xs">
                        <span className="text-slate-500 whitespace-nowrap">Plan vs Actual</span>
                        <span
                          className={`font-bold tabular-nums whitespace-nowrap ${
                            card.planVsActual >= 0 ? "text-green-600" : "text-red-600"
                          }`}
                        >
                          {card.planVsActual >= 0 ? "+" : ""}
                          {formatPercent(card.planVsActual)}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-[11px] sm:text-xs min-w-0">
                        <div className="min-w-0">
                          <div className="text-slate-500">Plan</div>
                          <div className="font-semibold text-slate-700 tabular-nums truncate" title={card.plan}>
                            {card.plan}
                          </div>
                        </div>
                        <div className="min-w-0 text-right sm:text-left">
                          <div className="text-slate-500">Actual</div>
                          <div className="font-semibold text-slate-700 tabular-nums truncate" title={card.actual}>
                            {card.actual}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </ErrorBoundary>
  )
}
