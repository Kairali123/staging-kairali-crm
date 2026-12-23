"use client"

import { useState, useEffect } from "react"
import { format } from "date-fns"
import { ChannelCard } from "./channel-card"
import { ChannelDrawer } from "./channel-drawer"
import { ErrorBoundary } from "./error-boundary"
import { LoadingSkeleton } from "./loading-skeleton"

interface ChannelMetrics {
  leads: { plan: number; actual: number; deltaPct: number }
  converted: { plan: number; actual: number; deltaPct: number }
  conversionRate: { plan: number; actual: number; deltaPct: number }
  revenueINR: { plan: number; actual: number; deltaPct: number }
  roiPct: { plan: number; actual: number; deltaPct: number }
}

export interface ChannelData {
  id: string
  label: string
  spendINR?: number
  roas?: number
  metrics: ChannelMetrics
  trend12mo: number[]
  trendMonths?: string[]
}

export function ChannelPerformanceSection({
  filters,
  externalData,
  externalLoading,
  externalError,
}: {
  filters?: any
  externalData?: ChannelData[]
  externalLoading?: boolean
  externalError?: string | null
}) {
  const isControlled = externalData !== undefined || externalLoading !== undefined
  const [internalData, setInternalData] = useState<ChannelData[]>([])
  const [internalLoading, setInternalLoading] = useState(!isControlled)
  const [internalError, setInternalError] = useState<string | null>(null)
  const [selectedChannel, setSelectedChannel] = useState<ChannelData | null>(null)
  const [drawerOpen, setDrawerOpen] = useState(false)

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
    const fetchChannelsData = async () => {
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

        const qs = params.toString()
        const response = await fetch(qs ? `/api/marketing/channels?${qs}` : "/api/marketing/channels", {
          cache: "no-store",
        })
        if (!response.ok) {
          throw new Error(`Failed to fetch channels data: ${response.status}`)
        }
        const data = await response.json()
        if (active) setInternalData(Array.isArray(data) ? data : [])
      } catch (err) {
        console.error("Failed to fetch channels data:", err)
        if (active) setInternalError(err instanceof Error ? err.message : "Failed to load channels data")
      } finally {
        if (active) setInternalLoading(false)
      }
    }

    fetchChannelsData()
    return () => {
      active = false
    }
  }, [isControlled, propsKey, fromStr, toStr, rangeStr, yearStr, monthsKey, channelsKey, searchStr])

  const channelsData = isControlled ? externalData ?? [] : internalData
  const loading = isControlled ? Boolean(externalLoading && !externalData) : internalLoading
  const error = isControlled ? externalError ?? null : internalError

  const handleChannelClick = (channel: ChannelData) => {
    setSelectedChannel(channel)
    setDrawerOpen(true)
  }

  const handleDrawerClose = () => {
    setDrawerOpen(false)
    setSelectedChannel(null)
  }

  if (loading) {
    return (
      <section className="w-full mt-6 mb-6 sm:mt-8 sm:mb-8 rounded-2xl border-2 border-slate-300 bg-white shadow-lg overflow-hidden">
        <div className="bg-gradient-to-r from-teal-50 via-cyan-50 to-blue-50 border-b border-slate-200 p-5 sm:p-6">
          <h2 className="text-xl font-bold text-slate-800">Channel Performance Analysis</h2>
          <p className="text-sm text-slate-600">Loading live channel performance from database…</p>
        </div>
        <div className="p-4 sm:p-6">
          <LoadingSkeleton type="channel" count={9} />
        </div>
      </section>
    )
  }

  if (error) {
    return (
      <section className="w-full mt-6 mb-6 sm:mt-8 sm:mb-8 rounded-2xl border-2 border-red-300 bg-red-50 p-8 text-center text-red-600">
        {error}
      </section>
    )
  }

  return (
    <ErrorBoundary>
      <section className="w-full mt-6 mb-6 sm:mt-8 sm:mb-8 rounded-2xl border-2 border-slate-300 bg-white shadow-lg overflow-hidden">
        <div className="bg-gradient-to-r from-teal-50 via-cyan-50 to-blue-50 border-b border-slate-200">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 px-6 py-5">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-lg bg-gradient-to-br from-indigo-500 to-indigo-600 shadow-md">
                <svg className="h-5 w-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"
                  />
                </svg>
              </div>
              <div>
                <h3 className="text-base sm:text-lg font-bold text-slate-800 leading-tight">
                  Channel Performance Analysis
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Live database metrics across all active marketing channels
                </p>
              </div>
            </div>

            <div className="text-xs text-slate-600 bg-white px-3 py-2 rounded-lg border border-slate-300">
              Click any channel for detailed 12-month trend & CSV export
            </div>
          </div>
        </div>

        <div className="p-4 sm:p-6">
          {channelsData.length === 0 ? (
            <div className="py-8 text-center text-slate-500">
              No channel activity found for the selected filters.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
              {channelsData.map((channel) => (
                <ChannelCard
                  key={channel.id}
                  id={channel.id}
                  label={channel.label}
                  metrics={channel.metrics}
                  trend12mo={channel.trend12mo}
                  onClick={() => handleChannelClick(channel)}
                />
              ))}
            </div>
          )}
        </div>

        <ChannelDrawer isOpen={drawerOpen} onClose={handleDrawerClose} channelData={selectedChannel} />
      </section>
    </ErrorBoundary>
  )
}
