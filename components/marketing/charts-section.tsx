"use client"

import { useState, useEffect } from "react"
import { format } from "date-fns"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  LineChart,
  Line,
  Cell,
  PieChart,
  Pie,
} from "recharts"
import { formatCurrency, formatNumber } from "@/lib/marketing-vs-sales-mock"
import { ErrorBoundary } from "./error-boundary"
import { LoadingSkeleton } from "./loading-skeleton"

export interface ChartData {
  channelPerformance: Array<{
    channelId: string
    channel: string
    totalLeads: number
    convertedLeads: number
  }>
  funnel: { total: number; qualified: number; converted: number; followups: number }
  geo: Array<{ state: string; leads: number; converted: number; revenueINR: number }>
  planningLeads: Array<{ period: string; plan: number; actual: number }>
  leadsAndConversion: Array<{
    period: string
    leadsPlan: number
    leadsActual: number
    convPlan: number
    convActual: number
  }>
  leadsVsRevenue: Array<{ date: string; leads: number; revenueINR: number }>
  monthly: Array<{ month: string; leadsPlan: number; leadsActual: number; convPlan: number; convActual: number }>
  quarterly: Array<{
    fy: string
    quarter: string
    leadsPlan: number
    leadsActual: number
    convPlan: number
    convActual: number
  }>
  fiscalYears?: string[]
  revenueBySource: Array<{ source: string; revenueINR: number }>
}

export function ChartsSection({
  filters,
  externalData,
  externalLoading,
  externalError,
}: {
  filters?: any
  externalData?: ChartData | null
  externalLoading?: boolean
  externalError?: string | null
}) {
  const isControlled = externalData !== undefined || externalLoading !== undefined
  const [internalData, setInternalData] = useState<ChartData | null>(null)
  const [internalLoading, setInternalLoading] = useState(!isControlled)
  const [internalError, setInternalError] = useState<string | null>(null)

  const propsKey = (filters?.properties || []).join(",")
  const fromStr = filters?.dateRange?.from ? format(filters.dateRange.from, "yyyy-MM-dd") : ""
  const toStr = filters?.dateRange?.to ? format(filters.dateRange.to, "yyyy-MM-dd") : ""
  const rangeStr = filters?.dateRangeType || ""
  const yearStr = filters?.year || ""
  const monthsKey = (filters?.months || []).join(",")
  const channelsKey = (filters?.channels || []).join(",")
  const searchStr = filters?.searchQuery || ""

  useEffect(() => {
    if (isControlled) return
    let active = true
    const fetchChartData = async () => {
      try {
        setInternalLoading(true)
        setInternalError(null)
        const params = new URLSearchParams()
        if (propsKey) params.set("companies", propsKey)
        if (rangeStr) params.set("range", rangeStr)
        if (fromStr) params.set("from", fromStr)
        if (toStr) params.set("to", toStr)
        if (yearStr) params.set("year", yearStr)
        if (monthsKey) params.set("months", monthsKey)
        if (channelsKey) params.set("channels", channelsKey)
        if (searchStr) params.set("search", searchStr)

        const res = await fetch(`/api/marketing/funnel-dashboard?${params.toString()}`, {
          cache: "no-store",
        })
        if (!res.ok) {
          throw new Error(`Failed to fetch chart data: ${res.status}`)
        }
        const json = await res.json()
        if (active) setInternalData(json.charts || null)
      } catch (err) {
        console.error("Failed to fetch chart data:", err)
        if (active) setInternalError(err instanceof Error ? err.message : "Failed to load chart data")
      } finally {
        if (active) setInternalLoading(false)
      }
    }

    fetchChartData()
    return () => {
      active = false
    }
  }, [isControlled, propsKey, fromStr, toStr, rangeStr, yearStr, monthsKey, channelsKey, searchStr])

  const chartData = isControlled ? externalData ?? null : internalData
  const loading = isControlled ? Boolean(externalLoading && !chartData) : internalLoading
  const error = isControlled ? externalError ?? null : internalError

  if (loading) {
    return (
      <section className="w-full mt-6 mb-6 sm:mt-8 sm:mb-8 rounded-2xl border-2 border-slate-300 bg-white shadow-lg overflow-hidden">
        <div className="bg-gradient-to-r from-teal-50 via-cyan-50 to-blue-50 border-b border-slate-200 px-6 py-5">
          <h3 className="text-base sm:text-lg font-bold text-slate-800">Performance Overview & Analytics</h3>
          <p className="text-xs text-slate-600">Loading database charts and trends…</p>
        </div>
        <div className="p-4 sm:p-6">
          <LoadingSkeleton type="chart" count={6} />
        </div>
      </section>
    )
  }

  if (error || !chartData) {
    return (
      <div className="text-center py-8 border-2 border-red-200 rounded-2xl bg-red-50">
        <p className="text-red-700 mb-2 font-medium">{error || "Failed to load chart data"}</p>
      </div>
    )
  }

  const funnelData = [
    { name: "Total Leads", value: chartData.funnel.total, fill: "#2f6b4f" },
    { name: "Valid & Routed", value: chartData.funnel.qualified, fill: "#059669" },
    { name: "Active Follow-ups", value: chartData.funnel.followups, fill: "#34d399" },
    { name: "Verified Converted", value: chartData.funnel.converted, fill: "#7e22ce" },
  ]

  const maxLeads = Math.max(1, ...chartData.geo.map((item) => item.leads))
  const geoDataWithIntensity = chartData.geo.map((item) => ({
    ...item,
    intensity: (item.leads / maxLeads) * 100,
    conversionRate: item.leads > 0 ? Math.min(100, (item.converted / item.leads) * 100) : 0,
  }))

  const sortedRevenueData = [...chartData.revenueBySource].sort((a, b) => b.revenueINR - a.revenueINR)
  const fyList =
    chartData.fiscalYears && chartData.fiscalYears.length > 0
      ? chartData.fiscalYears
      : Array.from(new Set(chartData.quarterly.map((q) => q.fy)))

  return (
    <ErrorBoundary>
      <div className="space-y-6 sm:space-y-8 pb-8">
        <div className="bg-gradient-to-r from-emerald-50 via-teal-50 to-cyan-50 border border-emerald-200 rounded-lg p-4 sm:p-6">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-emerald-600 rounded-lg flex items-center justify-center flex-shrink-0">
              <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M7 12l3-3 3 3 4-4M8 21l4-4 4 4M3 4h18M4 4h16v12a1 1 0 01-1 1H5a1 1 0 01-1-1V4z"
                />
              </svg>
            </div>
            <div>
              <h2 className="text-xl sm:text-2xl font-bold text-slate-800">Performance Overview & Analytics</h2>
              <p className="text-sm text-slate-600 mt-0.5">
                Live SQL database insights, geographic conversion, and multi-year fiscal trends
              </p>
            </div>
          </div>
        </div>

        {/* Performance Overview Row */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
          <Card className="rounded-2xl shadow-sm border-[#dfe7e2]">
            <CardHeader>
              <CardTitle className="text-base sm:text-lg text-[#1f2a2e]">Channel-wise Performance</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="h-64 sm:h-80">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData.channelPerformance} margin={{ top: 20, right: 30, left: 20, bottom: 60 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#dfe7e2" />
                    <XAxis dataKey="channel" stroke="#475569" fontSize={11} angle={-35} textAnchor="end" height={80} />
                    <YAxis stroke="#475569" fontSize={12} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "white",
                        border: "1px solid #dfe7e2",
                        borderRadius: "8px",
                        fontSize: "12px",
                      }}
                      formatter={(value: number, name: string) => [
                        formatNumber(value),
                        name === "totalLeads" ? "Total Leads" : "Verified Conversions",
                      ]}
                    />
                    <Bar dataKey="totalLeads" fill="#2f6b4f" name="totalLeads" radius={[2, 2, 0, 0]} />
                    <Bar dataKey="convertedLeads" fill="#10b981" name="convertedLeads" radius={[2, 2, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>

          <Card className="rounded-2xl shadow-sm border-[#dfe7e2]">
            <CardHeader>
              <CardTitle className="text-base sm:text-lg text-[#1f2a2e]">Conversion Funnel Overview</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="h-64 sm:h-80">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={funnelData}
                      cx="50%"
                      cy="50%"
                      innerRadius={60}
                      outerRadius={115}
                      paddingAngle={2}
                      dataKey="value"
                    >
                      {funnelData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.fill} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "white",
                        border: "1px solid #dfe7e2",
                        borderRadius: "8px",
                        fontSize: "12px",
                      }}
                      formatter={(value: number, name: string) => [formatNumber(value), name]}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="grid grid-cols-2 gap-4 mt-4">
                {funnelData.map((item) => (
                  <div key={item.name} className="flex items-center gap-2">
                    <div className="w-3 h-3 rounded-full" style={{ backgroundColor: item.fill }} />
                    <div className="text-sm">
                      <div className="font-medium text-[#1f2a2e]">{item.name}</div>
                      <div className="text-[#475569] font-semibold">{formatNumber(item.value)}</div>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Geographic Performance */}
        <Card className="rounded-2xl shadow-sm border-[#dfe7e2]">
          <CardHeader>
            <CardTitle className="text-base sm:text-lg text-[#1f2a2e]">
              Geographic Performance by State / Market
            </CardTitle>
          </CardHeader>
          <CardContent>
            {geoDataWithIntensity.length === 0 ? (
              <div className="py-6 text-center text-sm text-slate-500">
                No geographic conversion records found in the selected filter.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {geoDataWithIntensity.map((state) => (
                  <div
                    key={state.state}
                    className="p-4 rounded-lg border border-[#dfe7e2] hover:shadow-md transition-shadow"
                    style={{
                      backgroundColor: `rgba(47, 107, 79, ${(state.intensity / 100) * 0.12 + 0.04})`,
                    }}
                  >
                    <div className="space-y-2">
                      <h3 className="font-semibold text-[#1f2a2e]">{state.state}</h3>
                      <div className="grid grid-cols-2 gap-2 text-sm">
                        <div>
                          <div className="text-[#475569]">Leads</div>
                          <div className="font-semibold text-[#1f2a2e]">{formatNumber(state.leads)}</div>
                        </div>
                        <div>
                          <div className="text-[#475569]">Converted</div>
                          <div className="font-semibold text-[#1f2a2e]">{formatNumber(state.converted)}</div>
                        </div>
                        <div>
                          <div className="text-[#475569]">Conv. Rate</div>
                          <div className="font-semibold text-[#1f2a2e]">{state.conversionRate.toFixed(1)}%</div>
                        </div>
                        <div>
                          <div className="text-[#475569]">Revenue</div>
                          <div className="font-semibold text-[#1f2a2e]">{formatCurrency(state.revenueINR)}</div>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Planning vs Actual & Leads vs Revenue */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
          <Card className="rounded-2xl shadow-sm border-[#dfe7e2]">
            <CardHeader>
              <CardTitle className="text-base sm:text-lg text-[#1f2a2e]">
                Leads: Planned vs Actual (12 Months)
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="h-64 sm:h-80">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData.planningLeads} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#dfe7e2" />
                    <XAxis dataKey="period" stroke="#475569" fontSize={11} />
                    <YAxis stroke="#475569" fontSize={12} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "white",
                        border: "1px solid #dfe7e2",
                        borderRadius: "8px",
                        fontSize: "12px",
                      }}
                      formatter={(value: number, name: string) => [
                        formatNumber(value),
                        name === "plan" ? "Planned" : "Actual",
                      ]}
                    />
                    <Bar dataKey="plan" fill="#b6864a" name="plan" radius={[2, 2, 0, 0]} />
                    <Bar dataKey="actual" fill="#2f6b4f" name="actual" radius={[2, 2, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>

          <Card className="rounded-2xl shadow-sm border-[#dfe7e2]">
            <CardHeader>
              <CardTitle className="text-base sm:text-lg text-[#1f2a2e]">Leads vs Revenue Correlation</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="h-64 sm:h-80">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData.leadsVsRevenue} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#dfe7e2" />
                    <XAxis
                      dataKey="date"
                      stroke="#475569"
                      fontSize={11}
                      tickFormatter={(value) => {
                        const d = new Date(value)
                        return isNaN(d.getTime())
                          ? String(value)
                          : d.toLocaleDateString("en-IN", { day: "2-digit", month: "short" })
                      }}
                    />
                    <YAxis yAxisId="leads" orientation="left" stroke="#475569" fontSize={12} />
                    <YAxis yAxisId="revenue" orientation="right" stroke="#475569" fontSize={12} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "white",
                        border: "1px solid #dfe7e2",
                        borderRadius: "8px",
                        fontSize: "12px",
                      }}
                      formatter={(value: number, name: string) => [
                        name === "leads" ? formatNumber(value) : formatCurrency(value),
                        name === "leads" ? "Leads" : "Verified Revenue",
                      ]}
                    />
                    <Line
                      yAxisId="leads"
                      type="monotone"
                      dataKey="leads"
                      stroke="#2f6b4f"
                      strokeWidth={3}
                      dot={{ fill: "#2f6b4f", strokeWidth: 2, r: 3 }}
                    />
                    <Line
                      yAxisId="revenue"
                      type="monotone"
                      dataKey="revenueINR"
                      stroke="#b6864a"
                      strokeWidth={3}
                      dot={{ fill: "#b6864a", strokeWidth: 2, r: 3 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Monthly Trends & Revenue by Source */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
          <Card className="rounded-2xl shadow-sm border-[#dfe7e2]">
            <CardHeader>
              <CardTitle className="text-base sm:text-lg text-[#1f2a2e]">Monthly Leads & Conversion Trends</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="h-64 sm:h-80">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData.monthly} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#dfe7e2" />
                    <XAxis dataKey="month" stroke="#475569" fontSize={11} />
                    <YAxis stroke="#475569" fontSize={12} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "white",
                        border: "1px solid #dfe7e2",
                        borderRadius: "8px",
                        fontSize: "12px",
                      }}
                      formatter={(value: number, name: string) => {
                        const labels = {
                          leadsPlan: "Leads Plan",
                          leadsActual: "Leads Actual",
                          convPlan: "Conv. Plan",
                          convActual: "Conv. Actual",
                        }
                        return [formatNumber(value), labels[name as keyof typeof labels] || name]
                      }}
                    />
                    <Bar dataKey="leadsPlan" fill="#b6864a" name="leadsPlan" radius={[1, 1, 0, 0]} />
                    <Bar dataKey="leadsActual" fill="#2f6b4f" name="leadsActual" radius={[1, 1, 0, 0]} />
                    <Bar dataKey="convPlan" fill="#d4af37" name="convPlan" radius={[1, 1, 0, 0]} />
                    <Bar dataKey="convActual" fill="#10b981" name="convActual" radius={[1, 1, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>

          <Card className="rounded-2xl shadow-sm border-[#dfe7e2]">
            <CardHeader>
              <CardTitle className="text-base sm:text-lg text-[#1f2a2e]">Verified Revenue by Source</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="h-64 sm:h-80">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={sortedRevenueData}
                    layout="vertical"
                    margin={{ top: 10, right: 30, left: 20, bottom: 5 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#dfe7e2" />
                    <XAxis type="number" stroke="#475569" fontSize={11} />
                    <YAxis type="category" dataKey="source" stroke="#475569" fontSize={11} width={120} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "white",
                        border: "1px solid #dfe7e2",
                        borderRadius: "8px",
                        fontSize: "12px",
                      }}
                      formatter={(value: number) => [formatCurrency(value), "Verified Revenue"]}
                    />
                    <Bar dataKey="revenueINR" fill="#2f6b4f" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Quarterly Performance */}
        <Card className="rounded-2xl shadow-sm border-[#dfe7e2]">
          <CardHeader>
            <CardTitle className="text-base sm:text-lg text-[#1f2a2e]">
              Quarterly Performance ({fyList.join(" – ")})
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {fyList.map((fy) => {
                const fyData = chartData.quarterly.filter((item) => item.fy === fy)
                return (
                  <div key={fy} className="space-y-3">
                    <h3 className="font-semibold text-[#1f2a2e] text-center">{fy}</h3>
                    <div className="h-48">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={fyData} margin={{ top: 10, right: 10, left: 10, bottom: 5 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#dfe7e2" />
                          <XAxis dataKey="quarter" stroke="#475569" fontSize={10} />
                          <YAxis stroke="#475569" fontSize={10} />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: "white",
                              border: "1px solid #dfe7e2",
                              borderRadius: "8px",
                              fontSize: "11px",
                            }}
                            formatter={(value: number, name: string) => {
                              const labels = {
                                leadsPlan: "Leads Plan",
                                leadsActual: "Leads Actual",
                                convPlan: "Conv. Plan",
                                convActual: "Conv. Actual",
                              }
                              return [formatNumber(value), labels[name as keyof typeof labels] || name]
                            }}
                          />
                          <Bar dataKey="leadsActual" fill="#2f6b4f" name="leadsActual" radius={[2, 2, 0, 0]} />
                          <Bar dataKey="convActual" fill="#10b981" name="convActual" radius={[2, 2, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                )
              })}
            </div>
          </CardContent>
        </Card>
      </div>
    </ErrorBoundary>
  )
}
