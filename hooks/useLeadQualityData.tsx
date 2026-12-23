"use client"

import { useEffect, useState } from "react"
import { format } from "date-fns"

export interface UISourceData {
  name: string
  property: string
  spent: number
  conversions: number
  conversionsActual: number
  unverifiedConversions?: number
  leadsReceived: number
  sale: number
  unverifiedSale?: number
  roasPerChannel: number
  totalAdsSpent: number
  totalRoas: number
  provisionalSales: string
}

export interface UIDateGroup {
  date: string
  sources: UISourceData[]
}

export function useLeadQualityData(filters: {
  year?: string
  months?: string[]
  dateRange?: { from?: Date; to?: Date }
  dateRangeType?: string
  properties?: string[]
  channels?: string[]
  searchQuery?: string
}) {
  const [data, setData] = useState<UIDateGroup[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const propsKey = (filters.properties || []).join(",")
  const channelsKey = (filters.channels || []).join(",")
  const monthsKey = (filters.months || []).join(",")
  const yearStr = filters.year || ""
  const fromStr = filters.dateRange?.from ? format(filters.dateRange.from, "yyyy-MM-dd") : ""
  const toStr = filters.dateRange?.to ? format(filters.dateRange.to, "yyyy-MM-dd") : ""
  const rangeStr = filters.dateRangeType || "this_month"
  const searchStr = filters.searchQuery || ""

  useEffect(() => {
    let active = true
    const fetchData = async () => {
      try {
        setLoading(true)
        setError(null)

        const params = new URLSearchParams()
        if (propsKey) params.set("companies", propsKey)
        if (channelsKey) params.set("channels", channelsKey)
        if (yearStr) params.set("year", yearStr)
        if (monthsKey) params.set("months", monthsKey)
        if (rangeStr) params.set("range", rangeStr)
        if (fromStr) params.set("from", fromStr)
        if (toStr) params.set("to", toStr)
        if (searchStr) params.set("search", searchStr)

        const res = await fetch(`/api/marketing/funnel-dashboard?${params.toString()}`, {
          cache: "no-store",
        })
        if (!res.ok) {
          throw new Error(`API request failed (${res.status})`)
        }
        const json = await res.json()
        if (!active) return
        setData(Array.isArray(json.trafficSources) ? json.trafficSources : [])
      } catch (err) {
        console.error(err)
        if (active) setError("Failed to load traffic source performance data from database")
      } finally {
        if (active) setLoading(false)
      }
    }

    fetchData()
    return () => {
      active = false
    }
  }, [propsKey, channelsKey, monthsKey, yearStr, fromStr, toStr, rangeStr, searchStr])

  return { data, loading, error }
}
