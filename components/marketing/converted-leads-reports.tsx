"use client"

import React, { useState, useEffect } from "react"
import { format } from "date-fns"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Badge } from "@/components/ui/badge"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { formatCurrency, formatNumber } from "@/lib/marketing-vs-sales-mock"
import { ArrowUpDown, ArrowUp, ArrowDown, BarChart3 } from "lucide-react"

interface CategoryData {
  totalLeads: number
  convertedLeads: number
  conversionRate: number
  conversionAmount: number
}

interface ReportDataWithCategories {
  name: string
  direct: CategoryData
  travelAgent: CategoryData
  reference: CategoryData
  returningClient: CategoryData
}

interface ReportData {
  name: string
  totalLeads: number
  convertedLeads: number
  conversionRate: number
  conversionAmount: number
  avgTicketSize: number
}

interface ConvertedDimensionSet {
  general: ReportData[]
  treatment: ReportDataWithCategories[]
  campaign: ReportDataWithCategories[]
  gender: ReportDataWithCategories[]
  occupancy: ReportDataWithCategories[]
  city: ReportDataWithCategories[]
  state: ReportDataWithCategories[]
  country: ReportDataWithCategories[]
}

export interface ConvertedLeadsReportsPayload {
  all: {
    allMarkets: ConvertedDimensionSet
    domestic: ConvertedDimensionSet
    international: ConvertedDimensionSet
  }
  offline: {
    allMarkets: ConvertedDimensionSet
    domestic: ConvertedDimensionSet
    international: ConvertedDimensionSet
  }
  online: {
    allMarkets: ConvertedDimensionSet
    domestic: ConvertedDimensionSet
    international: ConvertedDimensionSet
  }
}

type SortConfig = {
  key: string | null
  direction: "asc" | "desc"
}

const EMPTY_SET: ConvertedDimensionSet = {
  general: [],
  treatment: [],
  campaign: [],
  gender: [],
  occupancy: [],
  city: [],
  state: [],
  country: [],
}

export function ConvertedLeadsReports({
  filters,
  externalData,
  externalLoading,
  externalError,
}: {
  filters?: any
  externalData?: ConvertedLeadsReportsPayload | null
  externalLoading?: boolean
  externalError?: string | null
}) {
  const isControlled = externalData !== undefined || externalLoading !== undefined
  const [internalData, setInternalData] = useState<ConvertedLeadsReportsPayload | null>(null)
  const [internalLoading, setInternalLoading] = useState(!isControlled)
  const [internalError, setInternalError] = useState<string | null>(null)

  const [marketType, setMarketType] = useState<"allMarkets" | "domestic" | "international">("allMarkets")
  const [sortConfigs, setSortConfigs] = useState<{ [key: string]: SortConfig }>({})

  const propsKey = (filters?.properties || []).join(",")
  const fromStr = filters?.dateRange?.from ? format(filters.dateRange.from, "yyyy-MM-dd") : ""
  const toStr = filters?.dateRange?.to ? format(filters.dateRange.to, "yyyy-MM-dd") : ""
  const rangeStr = filters?.dateRangeType || "this_month"
  const searchStr = filters?.searchQuery || ""

  useEffect(() => {
    if (isControlled) return
    let active = true
    const run = async () => {
      try {
        setInternalLoading(true)
        setInternalError(null)
        const params = new URLSearchParams()
        if (propsKey) params.set("companies", propsKey)
        if (rangeStr) params.set("range", rangeStr)
        if (fromStr) params.set("from", fromStr)
        if (toStr) params.set("to", toStr)
        if (searchStr) params.set("search", searchStr)
        const res = await fetch(`/api/marketing/funnel-dashboard?${params.toString()}`, {
          cache: "no-store",
        })
        if (!res.ok) throw new Error(`Failed to fetch converted reports (${res.status})`)
        const json = await res.json()
        if (active) setInternalData(json.convertedReports || null)
      } catch (err) {
        console.error(err)
        if (active) setInternalError("Failed to load converted leads reports")
      } finally {
        if (active) setInternalLoading(false)
      }
    }
    run()
    return () => {
      active = false
    }
  }, [isControlled, propsKey, fromStr, toStr, rangeStr, searchStr])

  const payload = isControlled ? externalData ?? null : internalData
  const loading = isControlled ? Boolean(externalLoading && !payload) : internalLoading
  const error = isControlled ? externalError ?? null : internalError

  const handleSort = (reportKey: string, key: string) => {
    const currentConfig = sortConfigs[reportKey] || { key: null, direction: "asc" }
    let direction: "asc" | "desc" = "desc"
    if (currentConfig.key === key && currentConfig.direction === "desc") {
      direction = "asc"
    }
    setSortConfigs({
      ...sortConfigs,
      [reportKey]: { key, direction },
    })
  }

  const getSortedCategoryData = (data: ReportDataWithCategories[], reportKey: string) => {
    const config = sortConfigs[reportKey]
    if (!config || !config.key) return data
    const sortKey = config.key

    return [...data].sort((a, b) => {
      if (sortKey === "name") {
        return config.direction === "asc" ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name)
      }
      const [category, field] = sortKey.split(".")
      if (!category || !field) return 0
      const categoryKey = category as keyof Omit<ReportDataWithCategories, "name">
      const fieldKey = field as keyof CategoryData
      const aValue = a[categoryKey][fieldKey]
      const bValue = b[categoryKey][fieldKey]
      if (aValue < bValue) return config.direction === "asc" ? -1 : 1
      if (aValue > bValue) return config.direction === "asc" ? 1 : -1
      return 0
    })
  }

  const getSortedData = (data: ReportData[], reportKey: string) => {
    const config = sortConfigs[reportKey]
    if (!config || !config.key) return data
    const sortKey = config.key as keyof ReportData

    return [...data].sort((a, b) => {
      const aValue = a[sortKey]
      const bValue = b[sortKey]
      if (aValue < bValue) return config.direction === "asc" ? -1 : 1
      if (aValue > bValue) return config.direction === "asc" ? 1 : -1
      return 0
    })
  }

  const renderSortIcon = (reportKey: string, columnKey: string) => {
    const config = sortConfigs[reportKey]
    if (!config || config.key !== columnKey) {
      return <ArrowUpDown className="ml-1 h-3 w-3 inline-block opacity-50" />
    }
    return config.direction === "asc" ? (
      <ArrowUp className="ml-1 h-3 w-3 inline-block" />
    ) : (
      <ArrowDown className="ml-1 h-3 w-3 inline-block" />
    )
  }

  const safePct = (conv: number, leads: number) =>
    leads > 0 ? `${Math.min(100, (conv / leads) * 100).toFixed(1)}%` : conv > 0 ? "100.0%" : "0.0%"

  const renderMarketPills = () => (
    <div className="flex flex-wrap gap-1.5">
      <Badge
        variant={marketType === "allMarkets" ? "default" : "outline"}
        className={`cursor-pointer ${
          marketType === "allMarkets"
            ? "bg-slate-800 text-white hover:bg-slate-700"
            : "border-[#dfe7e2] text-[#1f2a2e] hover:bg-slate-100"
        }`}
        onClick={() => setMarketType("allMarkets")}
      >
        All Markets
      </Badge>
      <Badge
        variant={marketType === "domestic" ? "default" : "outline"}
        className={`cursor-pointer ${
          marketType === "domestic"
            ? "bg-[#2f6b4f] text-white hover:bg-[#2f6b4f]/90"
            : "border-[#dfe7e2] text-[#1f2a2e] hover:bg-[#2f6b4f]/10"
        }`}
        onClick={() => setMarketType("domestic")}
      >
        Domestic (India)
      </Badge>
      <Badge
        variant={marketType === "international" ? "default" : "outline"}
        className={`cursor-pointer ${
          marketType === "international"
            ? "bg-[#b6864a] text-white hover:bg-[#b6864a]/90"
            : "border-[#dfe7e2] text-[#1f2a2e] hover:bg-[#b6864a]/10"
        }`}
        onClick={() => setMarketType("international")}
      >
        International
      </Badge>
    </div>
  )

  const renderCategoryTable = (data: ReportDataWithCategories[], title: string, reportKey: string) => {
    const sortedData = getSortedCategoryData(data, reportKey)

    const grandTotals = {
      direct: {
        totalLeads: data.reduce((sum, row) => sum + row.direct.totalLeads, 0),
        convertedLeads: data.reduce((sum, row) => sum + row.direct.convertedLeads, 0),
        conversionAmount: data.reduce((sum, row) => sum + row.direct.conversionAmount, 0),
      },
      travelAgent: {
        totalLeads: data.reduce((sum, row) => sum + row.travelAgent.totalLeads, 0),
        convertedLeads: data.reduce((sum, row) => sum + row.travelAgent.convertedLeads, 0),
        conversionAmount: data.reduce((sum, row) => sum + row.travelAgent.conversionAmount, 0),
      },
      reference: {
        totalLeads: data.reduce((sum, row) => sum + row.reference.totalLeads, 0),
        convertedLeads: data.reduce((sum, row) => sum + row.reference.convertedLeads, 0),
        conversionAmount: data.reduce((sum, row) => sum + row.reference.conversionAmount, 0),
      },
      returningClient: {
        totalLeads: data.reduce((sum, row) => sum + row.returningClient.totalLeads, 0),
        convertedLeads: data.reduce((sum, row) => sum + row.returningClient.convertedLeads, 0),
        conversionAmount: data.reduce((sum, row) => sum + row.returningClient.conversionAmount, 0),
      },
    }

    return (
      <Card className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <CardHeader className="border-b border-slate-200 bg-slate-50/60">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <CardTitle className="text-base sm:text-lg text-[#1f2a2e]">{title}</CardTitle>
            {renderMarketPills()}
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {sortedData.length === 0 ? (
            <div className="py-8 text-center text-sm text-slate-500">
              No records available for this breakdown in the selected filter.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-[#f8faf9] hover:bg-[#f8faf9]">
                    <TableHead
                      rowSpan={2}
                      className="font-semibold text-[#1f2a2e] cursor-pointer hover:bg-[#e8f0ed] align-middle border-r"
                      onClick={() => handleSort(reportKey, "name")}
                    >
                      {title.replace(/^Online\s+/i, "").split(" ")[0]}
                      {renderSortIcon(reportKey, "name")}
                    </TableHead>
                    <TableHead colSpan={4} className="font-semibold text-[#1f2a2e] text-center border-r bg-blue-50">
                      Direct
                    </TableHead>
                    <TableHead colSpan={4} className="font-semibold text-[#1f2a2e] text-center border-r bg-green-50">
                      Travel Agent / OTA
                    </TableHead>
                    <TableHead colSpan={4} className="font-semibold text-[#1f2a2e] text-center border-r bg-purple-50">
                      Reference
                    </TableHead>
                    <TableHead colSpan={4} className="font-semibold text-[#1f2a2e] text-center bg-orange-50">
                      Returning Client (CRR)
                    </TableHead>
                  </TableRow>
                  <TableRow className="bg-[#f8faf9] hover:bg-[#f8faf9]">
                    {(["direct", "travelAgent", "reference", "returningClient"] as const).map((cat, idx) => {
                      const bg =
                        idx === 0
                          ? "bg-blue-50"
                          : idx === 1
                            ? "bg-green-50"
                            : idx === 2
                              ? "bg-purple-50"
                              : "bg-orange-50"
                      return (
                        <React.Fragment key={cat}>
                          <TableHead
                            className={`font-medium text-[#1f2a2e] text-right cursor-pointer hover:bg-[#e8f0ed] ${bg}`}
                            onClick={() => handleSort(reportKey, `${cat}.totalLeads`)}
                          >
                            Leads{renderSortIcon(reportKey, `${cat}.totalLeads`)}
                          </TableHead>
                          <TableHead
                            className={`font-medium text-[#1f2a2e] text-right cursor-pointer hover:bg-[#e8f0ed] ${bg}`}
                            onClick={() => handleSort(reportKey, `${cat}.convertedLeads`)}
                          >
                            Converted{renderSortIcon(reportKey, `${cat}.convertedLeads`)}
                          </TableHead>
                          <TableHead
                            className={`font-medium text-[#1f2a2e] text-right cursor-pointer hover:bg-[#e8f0ed] ${bg}`}
                            onClick={() => handleSort(reportKey, `${cat}.conversionRate`)}
                          >
                            Conv %{renderSortIcon(reportKey, `${cat}.conversionRate`)}
                          </TableHead>
                          <TableHead
                            className={`font-medium text-[#1f2a2e] text-right cursor-pointer hover:bg-[#e8f0ed] border-r ${bg}`}
                            onClick={() => handleSort(reportKey, `${cat}.conversionAmount`)}
                          >
                            Amount{renderSortIcon(reportKey, `${cat}.conversionAmount`)}
                          </TableHead>
                        </React.Fragment>
                      )
                    })}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sortedData.map((row) => (
                    <TableRow key={row.name} className="hover:bg-[#f8faf9]">
                      <TableCell className="font-medium text-[#1f2a2e] border-r max-w-[260px] truncate" title={row.name}>
                        {row.name}
                      </TableCell>
                      {(["direct", "travelAgent", "reference", "returningClient"] as const).map((cat, idx) => {
                        const cell = row[cat]
                        const bg =
                          idx === 0
                            ? "bg-blue-50/30"
                            : idx === 1
                              ? "bg-green-50/30"
                              : idx === 2
                                ? "bg-purple-50/30"
                                : "bg-orange-50/30"
                        return (
                          <React.Fragment key={cat}>
                            <TableCell className={`text-right text-[#475569] ${bg}`}>
                              {formatNumber(cell.totalLeads)}
                            </TableCell>
                            <TableCell className={`text-right ${bg}`}>
                              <Badge variant="secondary" className="bg-green-100 text-green-800">
                                {formatNumber(cell.convertedLeads)}
                              </Badge>
                            </TableCell>
                            <TableCell className={`text-right ${bg}`}>
                              <Badge
                                variant="secondary"
                                className={
                                  cell.conversionRate >= 20
                                    ? "bg-green-100 text-green-800"
                                    : cell.conversionRate >= 5
                                      ? "bg-yellow-100 text-yellow-800"
                                      : "bg-slate-100 text-slate-700"
                                }
                              >
                                {cell.conversionRate.toFixed(1)}%
                              </Badge>
                            </TableCell>
                            <TableCell className={`text-right font-semibold text-purple-700 border-r ${bg}`}>
                              {formatCurrency(cell.conversionAmount)}
                            </TableCell>
                          </React.Fragment>
                        )
                      })}
                    </TableRow>
                  ))}

                  {/* Grand Total Row */}
                  <TableRow className="bg-gray-100 font-bold hover:bg-gray-100">
                    <TableCell className="text-[#1f2a2e] border-r">Grand Total</TableCell>
                    {(["direct", "travelAgent", "reference", "returningClient"] as const).map((cat, idx) => {
                      const gt = grandTotals[cat]
                      const bg =
                        idx === 0
                          ? "bg-blue-50"
                          : idx === 1
                            ? "bg-green-50"
                            : idx === 2
                              ? "bg-purple-50"
                              : "bg-orange-50"
                      return (
                        <React.Fragment key={cat}>
                          <TableCell className={`text-right text-[#1f2a2e] ${bg}`}>
                            {formatNumber(gt.totalLeads)}
                          </TableCell>
                          <TableCell className={`text-right text-[#1f2a2e] ${bg}`}>
                            {formatNumber(gt.convertedLeads)}
                          </TableCell>
                          <TableCell className={`text-right text-[#1f2a2e] ${bg}`}>
                            {safePct(gt.convertedLeads, gt.totalLeads)}
                          </TableCell>
                          <TableCell className={`text-right text-[#1f2a2e] border-r ${bg}`}>
                            {formatCurrency(gt.conversionAmount)}
                          </TableCell>
                        </React.Fragment>
                      )
                    })}
                  </TableRow>
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    )
  }

  const renderReportTable = (data: ReportData[], title: string, reportKey: string) => {
    const sortedData = getSortedData(data, reportKey)
    const sumLeads = data.reduce((sum, row) => sum + row.totalLeads, 0)
    const sumConv = data.reduce((sum, row) => sum + row.convertedLeads, 0)
    const sumAmt = data.reduce((sum, row) => sum + row.conversionAmount, 0)

    return (
      <Card className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <CardHeader className="border-b border-slate-200 bg-slate-50/60">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <CardTitle className="text-base sm:text-lg text-[#1f2a2e]">{title}</CardTitle>
            {renderMarketPills()}
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="bg-[#f8faf9] hover:bg-[#f8faf9]">
                  <TableHead
                    className="font-semibold text-[#1f2a2e] cursor-pointer hover:bg-[#e8f0ed]"
                    onClick={() => handleSort(reportKey, "name")}
                  >
                    Category{renderSortIcon(reportKey, "name")}
                  </TableHead>
                  <TableHead
                    className="font-semibold text-[#1f2a2e] text-right cursor-pointer hover:bg-[#e8f0ed]"
                    onClick={() => handleSort(reportKey, "totalLeads")}
                  >
                    Total Leads{renderSortIcon(reportKey, "totalLeads")}
                  </TableHead>
                  <TableHead
                    className="font-semibold text-[#1f2a2e] text-right cursor-pointer hover:bg-[#e8f0ed]"
                    onClick={() => handleSort(reportKey, "convertedLeads")}
                  >
                    Verified Converted{renderSortIcon(reportKey, "convertedLeads")}
                  </TableHead>
                  <TableHead
                    className="font-semibold text-[#1f2a2e] text-right cursor-pointer hover:bg-[#e8f0ed]"
                    onClick={() => handleSort(reportKey, "conversionRate")}
                  >
                    Conv. Rate{renderSortIcon(reportKey, "conversionRate")}
                  </TableHead>
                  <TableHead
                    className="font-semibold text-[#1f2a2e] text-right cursor-pointer hover:bg-[#e8f0ed]"
                    onClick={() => handleSort(reportKey, "conversionAmount")}
                  >
                    Conv. Amount{renderSortIcon(reportKey, "conversionAmount")}
                  </TableHead>
                  <TableHead
                    className="font-semibold text-[#1f2a2e] text-right cursor-pointer hover:bg-[#e8f0ed]"
                    onClick={() => handleSort(reportKey, "avgTicketSize")}
                  >
                    Avg Ticket{renderSortIcon(reportKey, "avgTicketSize")}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sortedData.map((row) => (
                  <TableRow key={row.name} className="hover:bg-[#f8faf9]">
                    <TableCell className="font-medium text-[#1f2a2e]">{row.name}</TableCell>
                    <TableCell className="text-right text-[#475569]">{formatNumber(row.totalLeads)}</TableCell>
                    <TableCell className="text-right">
                      <Badge variant="secondary" className="bg-green-100 text-green-800">
                        {formatNumber(row.convertedLeads)}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <Badge
                        variant="secondary"
                        className={
                          row.conversionRate >= 20
                            ? "bg-green-100 text-green-800"
                            : row.conversionRate >= 5
                              ? "bg-yellow-100 text-yellow-800"
                              : "bg-slate-100 text-slate-700"
                        }
                      >
                        {row.conversionRate.toFixed(1)}%
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right font-semibold text-purple-700">
                      {formatCurrency(row.conversionAmount)}
                    </TableCell>
                    <TableCell className="text-right text-[#475569]">
                      {formatCurrency(row.avgTicketSize)}
                    </TableCell>
                  </TableRow>
                ))}
                <TableRow className="bg-gray-100 font-bold hover:bg-gray-100">
                  <TableCell className="text-[#1f2a2e]">Grand Total</TableCell>
                  <TableCell className="text-right text-[#1f2a2e]">{formatNumber(sumLeads)}</TableCell>
                  <TableCell className="text-right text-[#1f2a2e]">{formatNumber(sumConv)}</TableCell>
                  <TableCell className="text-right text-[#1f2a2e]">{safePct(sumConv, sumLeads)}</TableCell>
                  <TableCell className="text-right text-[#1f2a2e]">{formatCurrency(sumAmt)}</TableCell>
                  <TableCell className="text-right text-[#1f2a2e]">
                    {formatCurrency(sumConv > 0 ? Math.round(sumAmt / sumConv) : 0)}
                  </TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    )
  }

  const renderSectionSet = (set: ConvertedDimensionSet, prefix: string, labelPrefix = "") => (
    <div className="space-y-6">
      {renderReportTable(set.general, `${labelPrefix}General wise Converted Leads`, `${prefix}-general`)}
      {renderCategoryTable(set.treatment, `${labelPrefix}Treatment / Product wise Converted Leads`, `${prefix}-treatment`)}
      {renderCategoryTable(set.campaign, `${labelPrefix}Campaign wise Converted Leads`, `${prefix}-campaign`)}
      {renderCategoryTable(set.gender, `${labelPrefix}Gender wise Converted Leads`, `${prefix}-gender`)}
      {renderCategoryTable(set.occupancy, `${labelPrefix}Occupancy / Order Type wise Converted Leads`, `${prefix}-occupancy`)}
      {renderCategoryTable(set.city, `${labelPrefix}City / District wise Converted Leads`, `${prefix}-city`)}
      {renderCategoryTable(set.state, `${labelPrefix}State wise Converted Leads`, `${prefix}-state`)}
      {renderCategoryTable(set.country, `${labelPrefix}Country wise Converted Leads`, `${prefix}-country`)}
    </div>
  )

  return (
    <section className="w-full mt-6 mb-6 sm:mt-8 sm:mb-8 rounded-2xl border-2 border-slate-300 bg-white shadow-lg overflow-hidden">
      <div className="bg-gradient-to-r from-teal-50 via-cyan-50 to-blue-50 border-b border-slate-200">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 px-6 py-5">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-lg bg-gradient-to-br from-indigo-500 to-indigo-600 shadow-md">
              <BarChart3 className="h-5 w-5 text-white" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-bold text-slate-800 leading-tight">
                Converted Leads Analysis Reports (All Types)
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                Live SQL database breakdown across bookings, orders, treatments, campaigns & geography
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="p-4 sm:p-6">
        {loading ? (
          <div className="py-12 text-center text-slate-500 font-medium">
            Loading Converted Leads Analysis Reports from database…
          </div>
        ) : error ? (
          <div className="py-10 text-center text-red-600 font-medium">{error}</div>
        ) : (
          <Tabs defaultValue="all" className="w-full">
            <TabsList className="grid w-full grid-cols-3 mb-6">
              <TabsTrigger value="all" className="text-xs sm:text-sm">
                All Channels (Combined)
              </TabsTrigger>
              <TabsTrigger value="online" className="text-xs sm:text-sm">
                Online Reports
              </TabsTrigger>
              <TabsTrigger value="offline" className="text-xs sm:text-sm">
                Offline Reports
              </TabsTrigger>
            </TabsList>

            <TabsContent value="all">
              {renderSectionSet(payload?.all?.[marketType] || EMPTY_SET, "all", "")}
            </TabsContent>
            <TabsContent value="online">
              {renderSectionSet(payload?.online?.[marketType] || EMPTY_SET, "online", "Online ")}
            </TabsContent>
            <TabsContent value="offline">
              {renderSectionSet(payload?.offline?.[marketType] || EMPTY_SET, "offline", "Offline ")}
            </TabsContent>
          </Tabs>
        )}
      </div>
    </section>
  )
}
