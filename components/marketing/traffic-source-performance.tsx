"use client"

import React, { useState, useMemo } from "react"
import { Button } from "@/components/ui/button"
import {
  BarChart3,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  Table2,
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { useLeadQualityData, type UIDateGroup } from "@/hooks/useLeadQualityData"
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  Line,
  LineChart,
} from "recharts"

const ITEMS_PER_PAGE = 10

interface TrafficSourcePerformanceProps {
  filters: {
    year: string
    months: string[]
    dateRange: { from?: Date; to?: Date }
    dateRangeType: string
    properties: string[]
    channels: string[]
    searchQuery?: string
  }
  externalData?: UIDateGroup[]
  externalLoading?: boolean
  externalError?: string | null
}

export function TrafficSourcePerformance({
  filters,
  externalData,
  externalLoading,
  externalError,
}: TrafficSourcePerformanceProps) {
  const isControlled = externalData !== undefined || externalLoading !== undefined
  const hookResult = useLeadQualityData(
    isControlled
      ? { year: "", months: [], dateRange: {}, dateRangeType: "this_month", properties: [], channels: [] }
      : filters
  )
  const data = useMemo(
    () => (isControlled ? externalData ?? [] : hookResult.data),
    [isControlled, externalData, hookResult.data]
  )
  const loading = isControlled ? Boolean(externalLoading && !externalData) : hookResult.loading
  const error = isControlled ? externalError ?? null : hookResult.error

  const [view, setView] = useState<"table" | "graph">("table")
  const [tableHeightLevel, setTableHeightLevel] = useState<number>(1) // 0: 320px, 1: 440px (default), 2: 640px, 3: full
  const [isCollapsed, setIsCollapsed] = useState(false)
  const [expandedDates, setExpandedDates] = useState<Record<string, boolean>>({})
  const [currentPage, setCurrentPage] = useState(1)
  const [gotoPageInput, setGotoPageInput] = useState("")

  const toggleDateRow = (date: string) => {
    setExpandedDates((prev) => ({
      ...prev,
      [date]: !prev[date],
    }))
  }

  const tableHeightClass =
    tableHeightLevel === 0
      ? "max-h-[320px]"
      : tableHeightLevel === 1
      ? "max-h-[440px]"
      : tableHeightLevel === 2
      ? "max-h-[640px]"
      : "max-h-none"

  const tableHeightLabel =
    tableHeightLevel === 0
      ? "Short"
      : tableHeightLevel === 1
      ? "Compact"
      : tableHeightLevel === 2
      ? "Tall"
      : "Full"

  const filteredData = useMemo(() => {
    return data
      .map((day) => ({
        ...day,
        sources: day.sources.filter((source) => {
          const channelMatch =
            filters.channels.length === 0 || filters.channels.includes(source.name)

          // source.property may be "KTAHV" or "KTAHV, KAPPL"
          const propTokens = String(source.property || "")
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
          const propertyMatch =
            filters.properties.length === 0 ||
            propTokens.length === 0 ||
            propTokens.some((p) => filters.properties.includes(p))

          return channelMatch && propertyMatch
        }),
      }))
      .filter((day) => day.sources.length > 0)
  }, [data, filters.channels, filters.properties])

  const allData = useMemo(() => {
    return filteredData.flatMap((dateGroup) => dateGroup.sources)
  }, [filteredData])

  const totalItems = filteredData.length
  const totalPages = Math.max(1, Math.ceil(totalItems / ITEMS_PER_PAGE))
  const safeCurrentPage = Math.min(currentPage, totalPages)

  const paginatedData = useMemo(() => {
    const startIndex = (safeCurrentPage - 1) * ITEMS_PER_PAGE
    const endIndex = startIndex + ITEMS_PER_PAGE
    return filteredData.slice(startIndex, endIndex)
  }, [filteredData, safeCurrentPage])

  // Aggregate by source for readable bar chart
  const sourceGraphData = useMemo(() => {
    const bySrc = new Map<string, { name: string; spent: number; conversionsActual: number; sale: number; leads: number }>()
    for (const row of allData) {
      const cur = bySrc.get(row.name) || { name: row.name, spent: 0, conversionsActual: 0, sale: 0, leads: 0 }
      cur.spent += row.spent
      cur.conversionsActual += row.conversionsActual
      cur.sale += row.sale
      cur.leads += row.leadsReceived
      bySrc.set(row.name, cur)
    }
    return Array.from(bySrc.values())
      .sort((a, b) => b.sale - a.sale || b.leads - a.leads)
      .slice(0, 15)
  }, [allData])

  const dailyStats = useMemo(() => {
    return [...filteredData]
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((d) => {
        const totalSpent = d.sources.reduce((a, s) => a + s.spent, 0)
        const totalSale = d.sources.reduce((a, s) => a + s.sale, 0)
        return {
          date: d.date,
          conversions: d.sources.reduce((a, s) => a + s.conversionsActual, 0),
          roas: totalSpent > 0 ? totalSale / totalSpent : 0,
        }
      })
  }, [filteredData])

  // Fixed: totalAdsSpent is summed ONCE per day (equals total spend), never multiplied by source count!
  const totals = useMemo(() => {
    const acc = {
      spent: 0,
      conversions: 0,
      conversionsActual: 0,
      unverifiedConversions: 0,
      unverifiedSale: 0,
      leadsReceived: 0,
      sale: 0,
      totalAdsSpent: 0,
      roasWeightedSale: 0,
      roasWeightedSpent: 0,
    }
    for (const day of filteredData) {
      let daySpend = 0
      for (const row of day.sources) {
        acc.spent += row.spent
        daySpend += row.spent
        acc.conversions += row.conversions
        acc.conversionsActual += row.conversionsActual
        acc.unverifiedConversions += row.unverifiedConversions || 0
        acc.unverifiedSale += row.unverifiedSale || 0
        acc.leadsReceived += row.leadsReceived
        acc.sale += row.sale
        if (row.spent > 0) {
          acc.roasWeightedSale += row.sale
          acc.roasWeightedSpent += row.spent
        }
      }
      acc.totalAdsSpent += daySpend
    }
    return acc
  }, [filteredData])

  const formatCurrency = (value: number) => {
    if (!value) return "N/A"
    return `₹${Math.round(value).toLocaleString("en-IN")}`
  }

  const formatNumber = (value: number) => {
    return Math.round(value || 0).toLocaleString("en-IN")
  }

  if (loading) {
    return (
      <section className="w-full mt-8 mb-8">
        <div className="bg-white rounded-2xl shadow-lg border-2 border-slate-300 p-10 text-center text-slate-500 font-medium">
          Loading Source Wise Daily Marketing Lead & Conversion Report…
        </div>
      </section>
    )
  }

  if (error) {
    return (
      <section className="w-full mt-8 mb-8">
        <div className="bg-red-50 rounded-2xl shadow-sm border-2 border-red-300 p-8 text-center text-red-600 font-medium">
          {error}
        </div>
      </section>
    )
  }

  return (
    <section className="w-full mt-8 mb-8">
      <div className="bg-white rounded-2xl shadow-lg border-2 border-slate-300 overflow-hidden">
        {/* Header Section */}
        <div className="bg-gradient-to-r from-teal-50 via-cyan-50 to-blue-50 border-b border-slate-200">
          <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 px-6 py-5">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-lg bg-gradient-to-br from-indigo-500 to-indigo-600 shadow-md">
                <BarChart3 className="h-5 w-5 text-white" />
              </div>
              <div>
                <h3 className="text-base sm:text-lg font-bold text-slate-800 leading-tight">
                  Source Wise Daily Marketing Lead & Conversion with ROAS
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Daily SQL database performance tracking by verified traffic source
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {view === "table" && !isCollapsed && (
                <>
                  {paginatedData.length > 0 && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        const allExpanded = paginatedData.every((d) => Boolean(expandedDates[d.date]))
                        if (allExpanded) {
                          setExpandedDates({})
                        } else {
                          const next: Record<string, boolean> = {}
                          for (const d of paginatedData) next[d.date] = true
                          setExpandedDates(next)
                        }
                      }}
                      className="h-10 rounded-xl bg-white border-slate-300 shadow-sm px-3 text-xs font-medium"
                    >
                      {paginatedData.every((d) => Boolean(expandedDates[d.date]))
                        ? "Collapse All"
                        : "Expand All"}
                    </Button>
                  )}

                  <div
                    className="flex items-center gap-1 bg-white border border-slate-300 rounded-xl p-1 shadow-sm"
                    aria-label="Table height controls"
                  >
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={tableHeightLevel === 0}
                      onClick={() => setTableHeightLevel((lvl) => Math.max(0, lvl - 1))}
                      title="Decrease table height (-)"
                      className="h-8 w-8 p-0 rounded-lg"
                    >
                      <Minus className="w-4 h-4" />
                    </Button>
                    <span className="text-xs font-medium text-slate-600 px-1.5 min-w-[58px] text-center select-none">
                      {tableHeightLabel}
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={tableHeightLevel === 3}
                      onClick={() => setTableHeightLevel((lvl) => Math.min(3, lvl + 1))}
                      title="Increase table height (+)"
                      className="h-8 w-8 p-0 rounded-lg"
                    >
                      <Plus className="w-4 h-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setTableHeightLevel((lvl) => (lvl === 3 ? 1 : 3))}
                      title={tableHeightLevel === 3 ? "Restore compact height" : "Maximize table height"}
                      className="h-8 w-8 p-0 rounded-lg border-l border-slate-200 ml-0.5 pl-1"
                    >
                      {tableHeightLevel === 3 ? (
                        <Minimize2 className="w-3.5 h-3.5" />
                      ) : (
                        <Maximize2 className="w-3.5 h-3.5" />
                      )}
                    </Button>
                  </div>
                </>
              )}

              <div className="flex items-center gap-1 bg-white border border-slate-300 rounded-xl p-1 shadow-sm">
                <Button
                  variant={view === "table" ? "default" : "ghost"}
                  size="sm"
                  onClick={() => {
                    setView("table")
                    setIsCollapsed(false)
                  }}
                  className="gap-2 rounded-lg px-4 transition-all"
                >
                  <Table2 className="w-4 h-4" />
                  <span className="hidden sm:inline">Table</span>
                </Button>
                <Button
                  variant={view === "graph" ? "default" : "ghost"}
                  size="sm"
                  onClick={() => {
                    setView("graph")
                    setIsCollapsed(false)
                  }}
                  className="gap-2 rounded-lg px-4 transition-all"
                >
                  <BarChart3 className="w-4 h-4" />
                  <span className="hidden sm:inline">Graph</span>
                </Button>
              </div>

              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsCollapsed((prev) => !prev)}
                title={isCollapsed ? "Expand section" : "Minimize section"}
                className="h-10 gap-1.5 rounded-xl bg-white border-slate-300 shadow-sm px-3"
              >
                {isCollapsed ? (
                  <>
                    <ChevronDown className="w-4 h-4" />
                    <span className="hidden sm:inline text-xs">Expand</span>
                  </>
                ) : (
                  <>
                    <ChevronUp className="w-4 h-4" />
                    <span className="hidden sm:inline text-xs">Minimize</span>
                  </>
                )}
              </Button>
            </div>
          </div>
        </div>

        {/* Content Section */}
        {!isCollapsed && (
        <div className="p-4 sm:p-6">
          {filteredData.length === 0 ? (
            <div className="py-10 text-center text-slate-500">
              No traffic source records found for the selected filters.
            </div>
          ) : view === "table" ? (
            <>
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <div className={`overflow-auto ${tableHeightClass} transition-all duration-200`}>
                  <table className="w-full min-w-[1400px] border-collapse">
                    <thead className="sticky top-0 z-10 shadow-sm">
                      <tr className="bg-gradient-to-r from-slate-700 via-slate-600 to-slate-700">
                        <th className="border-r border-slate-500 px-4 py-3 text-center font-bold text-white text-sm whitespace-nowrap">
                          Date
                        </th>
                        <th className="border-r border-slate-500 px-4 py-3 text-center font-bold text-white text-sm whitespace-nowrap">
                          Traffic Source
                        </th>
                        <th className="border-r border-slate-500 px-4 py-3 text-center font-bold text-white text-sm whitespace-nowrap">
                          Spent
                        </th>
                        <th className="border-r border-slate-500 px-4 py-3 text-center font-bold text-white text-sm whitespace-nowrap">
                          Conversions
                        </th>
                        <th className="border-r border-slate-500 px-4 py-3 text-center font-bold text-white text-sm whitespace-nowrap">
                          Conversions
                          <br />
                          (Actual)
                        </th>
                        <th className="border-r border-slate-500 px-4 py-3 text-center font-bold text-white text-sm bg-teal-600 whitespace-nowrap">
                          Leads Received
                        </th>
                        <th className="border-r border-slate-500 px-4 py-3 text-center font-bold text-white text-sm whitespace-nowrap">
                          Verified Sale
                        </th>
                        <th className="border-r border-slate-500 px-4 py-3 text-center font-bold text-white text-sm bg-indigo-600 whitespace-nowrap">
                          ROAS
                          <br />
                          As per Channel
                        </th>
                        <th className="border-r border-slate-500 px-4 py-3 text-center font-bold text-white text-sm whitespace-nowrap">
                          Total Ads Spent
                        </th>
                        <th className="border-r border-slate-500 px-4 py-3 text-center font-bold text-white text-sm whitespace-nowrap">
                          Total ROAS
                        </th>
                        <th className="px-4 py-3 text-center font-bold text-white text-sm bg-blue-600 whitespace-nowrap">
                          Provisional Sales
                          <br />
                          (Confirmed, Not Paid)
                        </th>
                      </tr>
                    </thead>

                    <tbody className="bg-white">
                      {paginatedData.map((dateGroup) => {
                        const dateTotals = dateGroup.sources.reduce(
                          (acc, s) => {
                            acc.spent += s.spent
                            acc.conversions += s.conversions
                            acc.conversionsActual += s.conversionsActual
                            acc.unverConv += s.unverifiedConversions || 0
                            acc.unverSale += s.unverifiedSale || 0
                            acc.leadsReceived += s.leadsReceived
                            acc.sale += s.sale
                            if (s.spent > 0) {
                              acc.roasWeightedSale += s.sale
                              acc.roasWeightedSpent += s.spent
                            }
                            return acc
                          },
                          {
                            spent: 0,
                            conversions: 0,
                            conversionsActual: 0,
                            unverConv: 0,
                            unverSale: 0,
                            leadsReceived: 0,
                            sale: 0,
                            roasWeightedSale: 0,
                            roasWeightedSpent: 0,
                          }
                        )

                        const isExpanded = Boolean(expandedDates[dateGroup.date])

                        return (
                          <React.Fragment key={dateGroup.date}>
                            {/* Collapsible Date Summary Row (minimized by default; click to expand sources) */}
                            <tr
                              onClick={() => toggleDateRow(dateGroup.date)}
                              className={`cursor-pointer select-none border-t-2 border-slate-300 transition-colors ${
                                isExpanded
                                  ? "bg-slate-200/80 hover:bg-slate-200"
                                  : "bg-slate-50 hover:bg-indigo-50/60"
                              }`}
                              aria-expanded={isExpanded}
                              title={
                                isExpanded
                                  ? "Click to minimize date details"
                                  : "Click to expand traffic source breakdown"
                              }
                            >
                              <td className="border-r border-slate-300 px-3 py-2.5 text-left font-bold text-slate-900 whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  {isExpanded ? (
                                    <ChevronDown className="w-4 h-4 text-indigo-600 shrink-0" />
                                  ) : (
                                    <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
                                  )}
                                  <span>{dateGroup.date}</span>
                                </div>
                              </td>
                              <td className="border-r border-slate-200 px-4 py-2.5 text-xs font-medium text-slate-600 whitespace-nowrap">
                                <Badge
                                  variant="secondary"
                                  className={
                                    isExpanded
                                      ? "bg-indigo-100 text-indigo-700 font-semibold"
                                      : "bg-slate-200/80 text-slate-700"
                                  }
                                >
                                  {dateGroup.sources.length}{" "}
                                  {dateGroup.sources.length === 1 ? "source" : "sources"}
                                </Badge>
                              </td>
                              <td className="border-r border-slate-200 px-4 py-2.5 text-center font-semibold text-slate-800 whitespace-nowrap">
                                {dateTotals.spent ? formatCurrency(dateTotals.spent) : "N/A"}
                              </td>
                              <td className="border-r border-slate-200 px-4 py-2.5 text-center font-semibold text-slate-800">
                                {dateTotals.conversions || "N/A"}
                              </td>
                              <td className="border-r border-slate-200 px-4 py-2.5 text-center font-bold text-slate-900">
                                {dateTotals.conversionsActual || "N/A"}
                              </td>
                              <td className="border-r border-slate-200 px-4 py-2.5 text-center bg-teal-50/80 text-teal-800 font-bold">
                                {dateTotals.leadsReceived}
                              </td>
                              <td className="border-r border-slate-200 px-4 py-2.5 text-center font-semibold text-slate-800 whitespace-nowrap">
                                {dateTotals.sale ? formatCurrency(dateTotals.sale) : "N/A"}
                              </td>
                              <td className="border-r border-slate-300 px-4 py-2.5 text-center text-slate-800 font-semibold">
                                {dateTotals.roasWeightedSpent > 0 ? (
                                  <Badge className="bg-indigo-100 text-indigo-700">
                                    {(dateTotals.roasWeightedSale / dateTotals.roasWeightedSpent).toFixed(2)}x
                                  </Badge>
                                ) : (
                                  "N/A"
                                )}
                              </td>
                              <td className="border-r border-slate-200 px-4 py-2.5 text-center font-semibold text-slate-800 whitespace-nowrap">
                                {dateTotals.spent ? formatCurrency(dateTotals.spent) : "N/A"}
                              </td>
                              <td className="border-r border-slate-200 px-4 py-2.5 text-center font-semibold text-slate-800">
                                {dateTotals.spent > 0
                                  ? `${(dateTotals.sale / dateTotals.spent).toFixed(2)}x`
                                  : "N/A"}
                              </td>
                              <td className="px-4 py-2.5 text-center text-slate-700 text-xs font-medium whitespace-nowrap">
                                {dateTotals.unverConv > 0 || dateTotals.unverSale > 0
                                  ? `${dateTotals.unverConv} (${formatCurrency(dateTotals.unverSale)})`
                                  : "N/A"}
                              </td>
                            </tr>

                            {/* Expanded Source Rows */}
                            {isExpanded &&
                              dateGroup.sources.map((source) => (
                                <tr
                                  key={`${dateGroup.date}-${source.name}`}
                                  className="hover:bg-slate-50 transition-colors border-b border-slate-100 bg-white"
                                >
                                  <td className="border-r border-slate-200 px-4 py-2 text-center text-xs text-slate-400 whitespace-nowrap">
                                    ↳
                                  </td>

                                  <td className="border-r border-slate-200 px-4 py-2 text-slate-700 font-medium pl-6">
                                    {source.name}
                                  </td>

                                  <td className="border-r border-slate-200 px-4 py-2 text-center text-slate-700">
                                    {source.spent === 0 ? "N/A" : formatCurrency(source.spent)}
                                  </td>

                                  <td className="border-r border-slate-200 px-4 py-2 text-center text-slate-700">
                                    {source.conversions || "N/A"}
                                  </td>

                                  <td className="border-r border-slate-200 px-4 py-2 text-center text-slate-700 font-semibold">
                                    {source.conversionsActual || "N/A"}
                                  </td>

                                  <td className="border-r border-slate-200 px-4 py-2 text-center bg-teal-50/50 font-semibold text-teal-700">
                                    {source.leadsReceived}
                                  </td>

                                  <td className="border-r border-slate-200 px-4 py-2 text-center text-slate-700">
                                    {source.sale === 0 ? "N/A" : formatCurrency(source.sale)}
                                  </td>

                                  <td className="border-r border-slate-300 px-4 py-2 text-center text-slate-900">
                                    {source.roasPerChannel > 0 ? (
                                      <Badge className="bg-indigo-100 text-indigo-700">
                                        {source.roasPerChannel.toFixed(2)}x
                                      </Badge>
                                    ) : (
                                      "N/A"
                                    )}
                                  </td>

                                  <td className="border-r border-slate-200 px-4 py-2 text-center text-slate-400 text-xs">
                                    —
                                  </td>

                                  <td className="border-r border-slate-200 px-4 py-2 text-center text-slate-400 text-xs">
                                    —
                                  </td>

                                  <td className="px-4 py-2 text-center text-slate-700 text-xs">
                                    {source.provisionalSales}
                                  </td>
                                </tr>
                              ))}
                          </React.Fragment>
                        )
                      })}

                      {/* Grand Total Row */}
                      <tr className="bg-gradient-to-r from-slate-800 via-slate-700 to-slate-800 border-t-4 border-amber-500">
                        <td colSpan={2} className="px-4 py-4 text-white font-bold text-center">
                          Grand Total
                        </td>
                        <td className="px-4 py-4 text-white font-bold text-center">
                          {formatCurrency(totals.spent)}
                        </td>
                        <td className="px-4 py-4 text-white font-bold text-center">
                          {formatNumber(totals.conversions)}
                        </td>
                        <td className="px-4 py-4 text-white font-bold text-center">
                          {formatNumber(totals.conversionsActual)}
                        </td>
                        <td className="px-4 py-4 text-teal-300 font-bold text-center">
                          {formatNumber(totals.leadsReceived)}
                        </td>
                        <td className="px-4 py-4 text-white font-bold text-center">
                          {formatCurrency(totals.sale)}
                        </td>
                        <td className="px-4 py-3 text-center text-white font-bold">
                          {totals.roasWeightedSpent > 0
                            ? `${(totals.roasWeightedSale / totals.roasWeightedSpent).toFixed(2)}x`
                            : "N/A"}
                        </td>
                        <td className="px-4 py-3 text-center text-white font-bold">
                          {totals.totalAdsSpent ? formatCurrency(totals.totalAdsSpent) : "N/A"}
                        </td>
                        <td className="px-4 py-3 text-center text-white font-bold">
                          {totals.totalAdsSpent > 0
                            ? `${(totals.sale / totals.totalAdsSpent).toFixed(2)}x`
                            : "N/A"}
                        </td>
                        <td className="px-4 py-3 text-center text-amber-200 font-semibold text-xs">
                          {totals.unverifiedConversions > 0 || totals.unverifiedSale > 0
                            ? `${formatNumber(totals.unverifiedConversions)} (${formatCurrency(totals.unverifiedSale)})`
                            : "N/A"}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Pagination Controls */}
              <div className="flex flex-col lg:flex-row items-center justify-between gap-4 mt-6 pt-6 border-t border-slate-200">
                <p className="text-sm text-slate-600">
                  Showing{" "}
                  <span className="font-semibold text-slate-800">
                    {(safeCurrentPage - 1) * ITEMS_PER_PAGE + 1}
                  </span>
                  –
                  <span className="font-semibold text-slate-800">
                    {Math.min(safeCurrentPage * ITEMS_PER_PAGE, totalItems)}
                  </span>{" "}
                  of <span className="font-semibold text-slate-800">{totalItems}</span> days
                </p>

                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={safeCurrentPage === 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, Math.min(p, totalPages) - 1))}
                    className="rounded-lg"
                  >
                    Previous
                  </Button>
                  <span className="text-sm text-slate-700 px-3">
                    Page <strong>{safeCurrentPage}</strong> of <strong>{totalPages}</strong>
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={safeCurrentPage === totalPages}
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, Math.min(p, totalPages) + 1))}
                    className="rounded-lg"
                  >
                    Next
                  </Button>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-sm text-slate-600">Go to</span>
                  <input
                    type="number"
                    min={1}
                    max={totalPages}
                    value={gotoPageInput}
                    onChange={(e) => setGotoPageInput(e.target.value)}
                    className="w-20 border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
                  />
                  <Button
                    size="sm"
                    onClick={() => {
                      const page = Number(gotoPageInput)
                      if (page >= 1 && page <= totalPages) setCurrentPage(page)
                      setGotoPageInput("")
                    }}
                    className="rounded-lg"
                  >
                    Go
                  </Button>
                </div>
              </div>

              {/* Bottom Summary KPI Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-6">
                <div className="bg-gradient-to-br from-emerald-50 to-emerald-100 border border-emerald-200 rounded-xl p-5 shadow-sm">
                  <p className="text-xs font-semibold text-emerald-700 mb-2 uppercase tracking-wide">
                    Total Ad Spent
                  </p>
                  <p className="text-2xl font-bold text-emerald-800">{formatCurrency(totals.spent)}</p>
                </div>
                <div className="bg-gradient-to-br from-blue-50 to-blue-100 border border-blue-200 rounded-xl p-5 shadow-sm">
                  <p className="text-xs font-semibold text-blue-700 mb-2 uppercase tracking-wide">
                    Total Conversions (Verified)
                  </p>
                  <p className="text-2xl font-bold text-blue-800">
                    {formatNumber(totals.conversionsActual)}
                  </p>
                </div>
                <div className="bg-gradient-to-br from-teal-50 to-teal-100 border border-teal-200 rounded-xl p-5 shadow-sm">
                  <p className="text-xs font-semibold text-teal-700 mb-2 uppercase tracking-wide">
                    Total Leads Received
                  </p>
                  <p className="text-2xl font-bold text-teal-800">
                    {formatNumber(totals.leadsReceived)}
                  </p>
                </div>
                <div className="bg-gradient-to-br from-purple-50 to-purple-100 border border-purple-200 rounded-xl p-5 shadow-sm">
                  <p className="text-xs font-semibold text-purple-700 mb-2 uppercase tracking-wide">
                    Total Verified Sale
                  </p>
                  <p className="text-2xl font-bold text-purple-800">{formatCurrency(totals.sale)}</p>
                </div>
              </div>
            </>
          ) : (
            <div className="space-y-8">
              <div className="bg-gradient-to-br from-slate-50 to-slate-100 rounded-xl p-6 border border-slate-200">
                <h3 className="text-lg font-semibold text-slate-800 mb-4">
                  Performance by Traffic Source (Top 15)
                </h3>
                <ResponsiveContainer width="100%" height={400}>
                  <BarChart data={sourceGraphData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="name" angle={-20} textAnchor="end" height={80} tick={{ fontSize: 12 }} />
                    <YAxis yAxisId="left" orientation="left" stroke="#3b82f6" />
                    <YAxis yAxisId="right" orientation="right" stroke="#10b981" />
                    <Tooltip />
                    <Legend />
                    <Bar yAxisId="left" dataKey="spent" name="Spent (₹)" fill="#3b82f6" />
                    <Bar yAxisId="right" dataKey="conversionsActual" name="Verified Conversions" fill="#10b981" />
                    <Bar yAxisId="left" dataKey="sale" name="Verified Sale (₹)" fill="#8b5cf6" />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-gradient-to-br from-blue-50 to-blue-100 rounded-xl p-6 border border-blue-200">
                  <h3 className="text-lg font-semibold text-slate-800 mb-4">Daily Conversion Trend</h3>
                  <ResponsiveContainer width="100%" height={300}>
                    <LineChart data={dailyStats}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                      <YAxis />
                      <Tooltip />
                      <Legend />
                      <Line
                        type="monotone"
                        dataKey="conversions"
                        name="Verified Conversions"
                        stroke="#3b82f6"
                        strokeWidth={2}
                        dot={false}
                        activeDot={{ r: 6 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>

                <div className="bg-gradient-to-br from-purple-50 to-purple-100 rounded-xl p-6 border border-purple-200">
                  <h3 className="text-lg font-semibold text-slate-800 mb-4">Daily ROAS Trend</h3>
                  <ResponsiveContainer width="100%" height={300}>
                    <LineChart data={dailyStats}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                      <YAxis />
                      <Tooltip />
                      <Legend />
                      <Line
                        type="monotone"
                        dataKey="roas"
                        name="ROAS (x)"
                        stroke="#8b5cf6"
                        strokeWidth={2}
                        dot={false}
                        activeDot={{ r: 6 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )}
        </div>
        )}
      </div>
    </section>
  )
}
