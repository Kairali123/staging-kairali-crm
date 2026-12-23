"use client"

import { useState, useEffect, useRef, useMemo, useCallback } from "react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { useRouter, useSearchParams } from "next/navigation"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Input } from "@/components/ui/input"
import { X, Search, Filter, RefreshCcw, Database } from "lucide-react"
import { format } from "date-fns"
import { cn } from "@/lib/utils"
import { KPISection, type KPIData } from "@/components/marketing/kpi-section"
import { ChannelPerformanceSection, type ChannelData } from "@/components/marketing/channel-performance-section"
import { ChartsSection, type ChartData } from "@/components/marketing/charts-section"
import { ConvertedLeadsReports, type ConvertedLeadsReportsPayload } from "@/components/marketing/converted-leads-reports"
import { LeadQualitySection } from "@/components/marketing/lead-quality-section"
import { TrafficSourcePerformance } from "@/components/marketing/traffic-source-performance"
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { LeadTargetReport } from "@/components/marketing/lead-target-report"
import {
  LeadConversionFunnel,
  type LeadFunnelSummary,
  type FunnelPopupLead,
} from "@/components/lead-conversion-funnel"
import type { Company, DailyLeadTargetRow } from "@/hooks/use-lead-target-report"
import type { LeadQualityData } from "@/hooks/useLeadQualityReport"
import type { UIDateGroup } from "@/hooks/useLeadQualityData"

type DatePresetOption =
  | "all"
  | "today"
  | "yesterday"
  | "last_7_days"
  | "this_week"
  | "last_week"
  | "this_month"
  | "last_month"
  | "this_year"
  | "last_year"
  | "custom"

interface UnifiedDashboardResponse {
  success: boolean
  generatedAt: string
  filters: {
    companies: Company[]
    preset: DatePresetOption
    fromDate: string | null
    toDate: string | null
    search: string
    dayCount: number
  }
  kpis: KPIData
  stageFunnel: LeadFunnelSummary
  leadQuality: LeadQualityData[]
  trafficSources: UIDateGroup[]
  leadTarget: {
    dailyReport: DailyLeadTargetRow[]
    totals: {
      target: number
      fresh: number
      crr: number
      actual: number
      achievementPercent: number
    }
  }
  convertedReports: ConvertedLeadsReportsPayload
  channels: ChannelData[]
  charts: ChartData
}

const PROPERTY_OPTIONS = ["KTAHV", "KAPPL", "VILLA RAAG"] as const

const PRESET_LABELS: Record<DatePresetOption, string> = {
  all: "All Time",
  today: "Today",
  yesterday: "Yesterday",
  last_7_days: "Last 7 Days",
  this_week: "This Week",
  last_week: "Last Week",
  this_month: "This Month",
  last_month: "Last Month",
  this_year: "This Year",
  last_year: "Last Year",
  custom: "Custom Range",
}

function computePresetDates(type: DatePresetOption): { from?: Date; to?: Date } {
  const today = new Date()
  let from: Date | undefined
  let to: Date | undefined

  switch (type) {
    case "all":
      return {}
    case "today":
      from = today
      to = today
      break
    case "yesterday":
      from = new Date(today)
      from.setDate(from.getDate() - 1)
      to = new Date(from)
      break
    case "last_7_days":
      from = new Date(today)
      from.setDate(today.getDate() - 6)
      to = today
      break
    case "this_week": {
      const day = today.getDay() || 7
      from = new Date(today)
      from.setDate(today.getDate() - day + 1)
      to = today
      break
    }
    case "last_week": {
      const day = today.getDay() || 7
      from = new Date(today)
      from.setDate(today.getDate() - day - 6)
      to = new Date(today)
      to.setDate(today.getDate() - day)
      break
    }
    case "this_month":
      from = new Date(today.getFullYear(), today.getMonth(), 1)
      to = today
      break
    case "last_month":
      from = new Date(today.getFullYear(), today.getMonth() - 1, 1)
      to = new Date(today.getFullYear(), today.getMonth(), 0)
      break
    case "this_year":
      from = new Date(today.getFullYear(), 0, 1)
      to = today
      break
    case "last_year":
      from = new Date(today.getFullYear() - 1, 0, 1)
      to = new Date(today.getFullYear() - 1, 11, 31)
      break
    case "custom":
      return {}
  }

  return { from, to }
}

export default function MarketingFunnelPage() {
  const router = useRouter()
  const searchParams = useSearchParams()

  const [searchQuery, setSearchQuery] = useState("")
  const [debouncedSearch, setDebouncedSearch] = useState("")
  const [dateRangeType, setDateRangeType] = useState<DatePresetOption>("this_month")
  const [dateRange, setDateRange] = useState<{ from?: Date; to?: Date }>(() =>
    computePresetDates("this_month")
  )
  const [selectedProperties, setSelectedProperties] = useState<string[]>([
    "KTAHV",
    "KAPPL",
    "VILLA RAAG",
  ])

  const [dashboardData, setDashboardData] = useState<UnifiedDashboardResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false)

  // Debounce search input so typing doesn't hammer the database on every keystroke
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery.trim())
    }, 300)
    return () => clearTimeout(timer)
  }, [searchQuery])

  // Initialize from URL parameters once
  const isHydrated = useRef(false)
  useEffect(() => {
    if (isHydrated.current) return
    const search = searchParams.get("search")
    const range = searchParams.get("range") as DatePresetOption | null
    const from = searchParams.get("from")
    const to = searchParams.get("to")

    if (search) {
      setSearchQuery(search)
      setDebouncedSearch(search.trim())
    }
    if (from && to) {
      setDateRangeType("custom")
      setDateRange({ from: new Date(`${from}T00:00:00`), to: new Date(`${to}T00:00:00`) })
    } else if (range && range in PRESET_LABELS) {
      setDateRangeType(range)
      setDateRange(computePresetDates(range))
    }

    isHydrated.current = true
  }, [searchParams])

  const applyDatePreset = (type: DatePresetOption) => {
    setDateRangeType(type)
    if (type !== "custom") {
      setDateRange(computePresetDates(type))
    } else {
      setDateRange({})
    }
  }

  const toggleProperty = (property: string) => {
    setSelectedProperties((prev) =>
      prev.includes(property) ? prev.filter((p) => p !== property) : [...prev, property]
    )
  }

  const resetFilters = () => {
    setSearchQuery("")
    setDebouncedSearch("")
    setDateRangeType("this_month")
    setDateRange(computePresetDates("this_month"))
    setSelectedProperties(["KTAHV", "KAPPL", "VILLA RAAG"])
  }

  const effectiveProperties = useMemo(
    () => (selectedProperties.length > 0 ? selectedProperties : [...PROPERTY_OPTIONS]),
    [selectedProperties]
  )

  const canonicalCompanies = useMemo(
    () =>
      effectiveProperties.map((p) =>
        p === "VILLA RAAG" ? "VILLARAAG" : p
      ) as Company[],
    [effectiveProperties]
  )

  const fromYmd = dateRange.from ? format(dateRange.from, "yyyy-MM-dd") : ""
  const toYmd = dateRange.to ? format(dateRange.to, "yyyy-MM-dd") : ""

  const loadDashboard = useCallback(
    async (forceRefresh = false) => {
      if (dateRangeType === "custom" && (!fromYmd || !toYmd)) {
        return
      }
      try {
        if (forceRefresh) setRefreshing(true)
        else setLoading(true)
        setError(null)

        const params = new URLSearchParams()
        params.set("companies", canonicalCompanies.join(","))
        params.set("range", dateRangeType)
        if (fromYmd) params.set("from", fromYmd)
        if (toYmd) params.set("to", toYmd)
        if (debouncedSearch) params.set("search", debouncedSearch)
        if (forceRefresh) params.set("force", "1")

        const res = await fetch(`/api/marketing/funnel-dashboard?${params.toString()}`, {
          cache: "no-store",
        })
        if (!res.ok) {
          throw new Error(`Database API error (${res.status})`)
        }
        const json: UnifiedDashboardResponse = await res.json()
        setDashboardData(json)
      } catch (err) {
        console.error("[MarketingFunnelPage] load failed:", err)
        setError(err instanceof Error ? err.message : "Failed to load Marketing Funnel data")
      } finally {
        setLoading(false)
        setRefreshing(false)
      }
    },
    [canonicalCompanies, dateRangeType, fromYmd, toYmd, debouncedSearch]
  )

  useEffect(() => {
    loadDashboard(false)
  }, [loadDashboard])

  const getActiveFilters = () => {
    const list: Array<{ type: string; value: string }> = []
    if (searchQuery) {
      list.push({ type: "search", value: `Search: ${searchQuery}` })
    }
    if (dateRangeType === "all") {
      list.push({ type: "dateRange", value: "All Time" })
    } else if (dateRange.from || dateRange.to) {
      list.push({
        type: "dateRange",
        value: `${PRESET_LABELS[dateRangeType]}: ${
          dateRange.from ? format(dateRange.from, "MMM dd, yyyy") : ""
        } – ${dateRange.to ? format(dateRange.to, "MMM dd, yyyy") : ""}`,
      })
    }
    if (selectedProperties.length > 0) {
      list.push(...selectedProperties.map((prop) => ({ type: "property", value: prop })))
    }
    return list
  }

  const removeFilter = (filter: { type: string; value: string }) => {
    switch (filter.type) {
      case "search":
        setSearchQuery("")
        setDebouncedSearch("")
        break
      case "dateRange":
        applyDatePreset("all")
        break
      case "property":
        setSelectedProperties((prev) => prev.filter((p) => p !== filter.value))
        break
    }
  }

  const filters = useMemo(
    () => ({
      year: "",
      months: [] as string[],
      searchQuery: debouncedSearch,
      dateRange,
      dateRangeType,
      properties: effectiveProperties,
      channels: [] as string[],
    }),
    [debouncedSearch, dateRange, dateRangeType, effectiveProperties]
  )

  const filterSummaryLabel = useMemo(() => {
    const coLabel = effectiveProperties.join(" · ")
    const dtLabel =
      dateRangeType === "all"
        ? "All Time"
        : fromYmd && toYmd
          ? `${fromYmd} to ${toYmd}`
          : PRESET_LABELS[dateRangeType]
    return `${coLabel} · ${dtLabel}${debouncedSearch ? ` · "${debouncedSearch}"` : ""}`
  }, [effectiveProperties, dateRangeType, fromYmd, toYmd, debouncedSearch])

  const handleOpenLeadJourney = (lead: FunnelPopupLead) => {
    if (lead?.leadId) {
      router.push(`/lead-search?q=${encodeURIComponent(lead.leadId)}`)
    }
  }

  const renderDateSelectItems = () => (
    <SelectContent>
      <SelectItem value="today">Today</SelectItem>
      <SelectItem value="yesterday">Yesterday</SelectItem>
      <SelectItem value="last_7_days">Last 7 Days</SelectItem>
      <SelectItem value="this_week">This Week</SelectItem>
      <SelectItem value="last_week">Last Week</SelectItem>
      <SelectItem value="this_month">This Month</SelectItem>
      <SelectItem value="last_month">Last Month</SelectItem>
      <SelectItem value="this_year">This Year</SelectItem>
      <SelectItem value="last_year">Last Year</SelectItem>
      <SelectItem value="all">All Time</SelectItem>
      <SelectItem value="custom">Custom Date Range</SelectItem>
    </SelectContent>
  )

  return (
    <div className="relative min-h-screen bg-white">
      {/* Initial Loading Overlay */}
      {loading && !dashboardData && (
        <div className="fixed inset-0 z-40 bg-white/80 backdrop-blur-sm flex items-center justify-center">
          <div className="flex flex-col items-center">
            <img src="/grouploader.gif" alt="Loading" className="h-[110px] w-auto" />
            <p className="mt-4 text-[#1f2a2e] font-medium">
              Loading live Marketing Funnel data from database…
            </p>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="relative z-10">
        <div className="bg-gradient-to-r from-[#007f73] via-[#009688] to-[#7c5cff] shadow-md">
          <div className="w-full px-4 sm:px-6 lg:px-8">
            <div className="flex items-center justify-between py-4 sm:py-5 lg:py-6 gap-4">
              <div className="flex items-center gap-3 sm:gap-5 min-w-0">
                <div className="w-11 h-11 sm:w-14 sm:h-14 rounded-xl sm:rounded-2xl bg-white/15 backdrop-blur-md flex items-center justify-center flex-shrink-0">
                  <div className="bg-white rounded-md sm:rounded-lg p-1.5 sm:p-2">
                    <img
                      src="/funnel.png"
                      alt="Marketing Funnel"
                      className="w-[24px] h-[24px] sm:w-[32px] sm:h-[32px] object-contain"
                    />
                  </div>
                </div>

                <div className="min-w-0">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <h1 className="text-base sm:text-xl lg:text-3xl font-semibold text-white truncate">
                      Marketing Funnel
                    </h1>
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-400/20 text-emerald-50 border border-emerald-200/40">
                      <Database className="h-3 w-3" />
                      Live SQL Connected
                    </span>
                  </div>
                  <p className="hidden sm:block text-sm lg:text-base text-white/85">
                    Real-time CRM lead funnel, source quality, targets & conversion analytics
                  </p>
                </div>
              </div>

              {/* Mobile Filter Trigger */}
              <div className="lg:hidden flex items-center gap-2 flex-shrink-0">
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label="Refresh database data"
                  onClick={() => loadDashboard(true)}
                  disabled={loading || refreshing}
                  className="h-10 w-10 bg-white/15 text-white hover:bg-white/25"
                >
                  <RefreshCcw className={cn("h-4 w-4", (loading || refreshing) && "animate-spin")} />
                </Button>
                <Sheet open={mobileFiltersOpen} onOpenChange={setMobileFiltersOpen}>
                  <SheetTrigger asChild>
                    <Button
                      size="icon"
                      aria-label="Open filters"
                      className="h-10 w-10 bg-white/15 text-white hover:bg-white/25"
                    >
                      <Filter className="h-5 w-5" />
                    </Button>
                  </SheetTrigger>

                  <SheetContent side="right" className="w-80 sm:w-96 overflow-y-auto">
                    <SheetHeader>
                      <SheetTitle className="text-slate-800">Filters</SheetTitle>
                    </SheetHeader>
                    <div className="space-y-6 p-4">
                      <div className="space-y-2">
                        <label className="text-sm font-medium text-[#1f2a2e]">Search</label>
                        <div className="relative">
                          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                          <Input
                            type="text"
                            placeholder="Search Campaigns, Treatments, Sources..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            className="pl-10 h-10 border-[#dfe7e2]"
                          />
                        </div>
                      </div>

                      <div className="space-y-2">
                        <label className="text-sm font-medium text-[#1f2a2e]">Date Range</label>
                        <Select
                          value={dateRangeType}
                          onValueChange={(val) => applyDatePreset(val as DatePresetOption)}
                        >
                          <SelectTrigger className="h-10 w-full border-[#dfe7e2]">
                            <SelectValue placeholder="Select date range" />
                          </SelectTrigger>
                          {renderDateSelectItems()}
                        </Select>
                      </div>

                      {dateRangeType === "custom" && (
                        <div className="grid grid-cols-1 gap-3">
                          <div className="space-y-1">
                            <label className="text-xs font-medium text-slate-600">Start Date</label>
                            <input
                              type="date"
                              className="h-10 w-full rounded-md border border-[#dfe7e2] px-3 text-sm"
                              value={fromYmd}
                              onChange={(e) =>
                                setDateRange({
                                  from: e.target.value ? new Date(`${e.target.value}T00:00:00`) : undefined,
                                  to: dateRange.to,
                                })
                              }
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-xs font-medium text-slate-600">End Date</label>
                            <input
                              type="date"
                              className="h-10 w-full rounded-md border border-[#dfe7e2] px-3 text-sm"
                              value={toYmd}
                              onChange={(e) =>
                                setDateRange({
                                  from: dateRange.from,
                                  to: e.target.value ? new Date(`${e.target.value}T00:00:00`) : undefined,
                                })
                              }
                            />
                          </div>
                        </div>
                      )}

                      <div className="space-y-2">
                        <label className="text-sm font-medium text-[#1f2a2e]">Properties</label>
                        <div className="grid grid-cols-1 gap-2">
                          {PROPERTY_OPTIONS.map((property) => (
                            <Button
                              key={property}
                              variant={selectedProperties.includes(property) ? "default" : "outline"}
                              size="sm"
                              onClick={() => toggleProperty(property)}
                              className={cn(
                                "justify-start h-10 font-medium transition-all",
                                selectedProperties.includes(property)
                                  ? "bg-[#2f6b4f] text-white hover:bg-[#2f6b4f]/90"
                                  : "border-[#dfe7e2] text-[#1f2a2e] hover:bg-[#2f6b4f]/10"
                              )}
                            >
                              {property}
                            </Button>
                          ))}
                        </div>
                      </div>

                      <Button
                        variant="outline"
                        onClick={resetFilters}
                        className="w-full border-[#dfe7e2] text-[#1f2a2e] hover:bg-[#2f6b4f]/10"
                      >
                        <X className="mr-2 h-4 w-4" />
                        Reset all filters
                      </Button>
                    </div>
                  </SheetContent>
                </Sheet>
              </div>

              {/* Desktop Property Pills */}
              <div className="hidden lg:flex items-center gap-2 px-3 py-2 rounded-full bg-white/10 backdrop-blur-md">
                {PROPERTY_OPTIONS.map((property) => {
                  const isActive = selectedProperties.includes(property)
                  const hasSelection = selectedProperties.length > 0
                  return (
                    <Button
                      key={property}
                      variant="ghost"
                      size="sm"
                      onClick={() => toggleProperty(property)}
                      className={cn(
                        "h-11 px-6 rounded-full text-sm font-semibold transition-all",
                        !hasSelection && "bg-white text-[#007f73]",
                        hasSelection && isActive && "bg-white text-[#007f73] shadow-md",
                        hasSelection && !isActive && "text-white hover:bg-white/20"
                      )}
                    >
                      {property}
                    </Button>
                  )
                })}
              </div>
            </div>

            {/* Mobile Property Pills */}
            <div className="lg:hidden pb-3">
              <div className="flex gap-2 overflow-x-auto scrollbar-hide">
                {PROPERTY_OPTIONS.map((property) => {
                  const isActive = selectedProperties.includes(property)
                  const hasSelection = selectedProperties.length > 0
                  return (
                    <Button
                      key={property}
                      size="sm"
                      onClick={() => toggleProperty(property)}
                      className={cn(
                        "h-9 px-4 rounded-full text-sm font-semibold whitespace-nowrap transition-all",
                        !hasSelection && "bg-white text-[#007f73]",
                        hasSelection && isActive && "bg-white text-[#007f73] shadow-sm",
                        hasSelection && !isActive && "bg-white/20 text-white"
                      )}
                    >
                      {property}
                    </Button>
                  )
                })}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Desktop Filters */}
      <div className="hidden lg:block w-full mt-6">
        <div className="border-2 border-slate-300 rounded-2xl overflow-hidden shadow-lg bg-white">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 px-5 py-4 bg-gradient-to-r from-teal-50 via-cyan-50 to-blue-50 border-b border-slate-200">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-md bg-blue-50">
                <Filter className="h-4 w-4 text-blue-600" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-semibold text-slate-800 leading-tight">
                  Filters & Live Database Controls
                </h3>
                <p className="text-xs text-slate-500">
                  {dashboardData?.generatedAt
                    ? `Last synced from SQL DB: ${new Date(dashboardData.generatedAt).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata" })} IST`
                    : "Querying live CRM MySQL database…"}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => loadDashboard(true)}
                disabled={loading || refreshing}
                className="border-emerald-300 text-emerald-800 bg-emerald-50 hover:bg-emerald-100"
              >
                <RefreshCcw className={cn("mr-2 h-3.5 w-3.5", (loading || refreshing) && "animate-spin")} />
                Refresh Live DB
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={resetFilters}
                className="border-slate-300 text-slate-700 hover:bg-slate-100"
              >
                <X className="mr-2 h-4 w-4" />
                Reset Filters
              </Button>
            </div>
          </div>

          <div className="px-6 py-5 space-y-5 bg-white">
            <div className="grid grid-cols-2 gap-5">
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600">Search</label>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                  <Input
                    type="text"
                    placeholder="Search by Campaign, Treatments, Sources, State..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-10 h-10 border-slate-200"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600">Date Range</label>
                <Select
                  value={dateRangeType}
                  onValueChange={(val) => applyDatePreset(val as DatePresetOption)}
                >
                  <SelectTrigger className="h-10 border-slate-200 w-full">
                    <SelectValue placeholder="Select date range" />
                  </SelectTrigger>
                  {renderDateSelectItems()}
                </Select>
              </div>
            </div>

            {dateRangeType === "custom" && (
              <div className="grid grid-cols-2 gap-5 max-w-3xl">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-600">Start Date</label>
                  <input
                    type="date"
                    className="h-10 w-full rounded-md border border-slate-200 px-3 text-sm"
                    value={fromYmd}
                    onChange={(e) =>
                      setDateRange({
                        from: e.target.value ? new Date(`${e.target.value}T00:00:00`) : undefined,
                        to: dateRange.to,
                      })
                    }
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-600">End Date</label>
                  <input
                    type="date"
                    className="h-10 w-full rounded-md border border-slate-200 px-3 text-sm"
                    value={toYmd}
                    onChange={(e) =>
                      setDateRange({
                        from: dateRange.from,
                        to: e.target.value ? new Date(`${e.target.value}T00:00:00`) : undefined,
                      })
                    }
                  />
                </div>
              </div>
            )}

            {getActiveFilters().length > 0 && (
              <div className="pt-4 border-t border-slate-200 flex flex-wrap gap-2">
                {getActiveFilters().map((filter, i) => (
                  <Badge
                    key={`${filter.type}-${filter.value}-${i}`}
                    className="bg-blue-50 text-blue-700 hover:bg-blue-100 cursor-pointer"
                    onClick={() => removeFilter(filter)}
                  >
                    {filter.value}
                    <X className="ml-1 h-3 w-3" />
                  </Badge>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Mobile Filters Inline Card */}
      <div className="lg:hidden w-full mt-4">
        <div className="border-2 border-slate-300 rounded-2xl overflow-hidden shadow-lg bg-white">
          <div className="px-4 py-4 space-y-3 bg-slate-50">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
              <Input
                type="text"
                placeholder="Search Campaigns, Sources, Treatments..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-10 h-10 border-slate-200 bg-white"
              />
            </div>

            <Select
              value={dateRangeType}
              onValueChange={(val) => applyDatePreset(val as DatePresetOption)}
            >
              <SelectTrigger className="h-10 w-full border-slate-200 bg-white">
                <SelectValue placeholder="Select date range" />
              </SelectTrigger>
              {renderDateSelectItems()}
            </Select>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div
        className={cn(
          "w-full transition-opacity",
          (loading || refreshing) && dashboardData && "opacity-75"
        )}
      >
        {/* 1. Key Performance Indicators */}
        <KPISection
          filters={filters}
          externalData={dashboardData?.kpis}
          externalLoading={loading}
          externalError={error}
        />

        {/* 2. Interactive 3D Stage-Wise CRM Lead Conversion Funnel */}
        <div className="w-full mt-6 sm:mt-8">
          <LeadConversionFunnel
            funnel={dashboardData?.stageFunnel ?? null}
            loading={loading && !dashboardData}
            filterSummaryLabel={filterSummaryLabel}
            isDefaultView={true}
            datePreset={dateRangeType}
            startDate={fromYmd}
            endDate={toYmd}
            companyFilter={canonicalCompanies.join(",")}
            datasourceFilter="ALL"
            searchFilter={debouncedSearch}
            popupApiEndpoint="/api/marketing/funnel-dashboard"
            localLeads={[]}
            onSelectJourney={handleOpenLeadJourney}
            onSelectEnquiry={handleOpenLeadJourney}
          />
        </div>

        {/* 3. Lead Quality Analysis */}
        <LeadQualitySection
          filters={filters}
          externalData={dashboardData?.leadQuality}
          externalLoading={loading}
          externalError={error}
        />

        {/* 4. Source Wise Daily Marketing Lead & Conversion with ROAS */}
        <TrafficSourcePerformance
          filters={filters}
          externalData={dashboardData?.trafficSources}
          externalLoading={loading}
          externalError={error}
        />

        {/* 5. Marketing Lead Target vs Actual Report */}
        <LeadTargetReport
          companies={canonicalCompanies}
          startDate={fromYmd || undefined}
          endDate={toYmd || undefined}
          range={dateRangeType}
          search={debouncedSearch}
          generatedAt={dashboardData?.generatedAt}
          externalData={dashboardData?.leadTarget}
          externalLoading={loading}
          externalError={error}
        />

        {/* 6. Converted Leads Analysis Reports (All / Online / Offline x Domestic / Intl) */}
        <ConvertedLeadsReports
          filters={filters}
          externalData={dashboardData?.convertedReports}
          externalLoading={loading}
          externalError={error}
        />

        {/* 7. Channel Performance Analysis */}
        <ChannelPerformanceSection
          filters={filters}
          externalData={dashboardData?.channels}
          externalLoading={loading}
          externalError={error}
        />

        {/* 8. Performance Overview & Analytics Charts */}
        <ChartsSection
          filters={filters}
          externalData={dashboardData?.charts}
          externalLoading={loading}
          externalError={error}
        />
      </div>
    </div>
  )
}
