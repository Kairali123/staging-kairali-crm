import { useEffect, useState } from "react"
import { format } from "date-fns"

export interface LeadQualityData {
  date: string
  company?: string
  source: string
  totalTraffic: number
  totalLead: number
  conversionCountActual: number
  unverifiedConversionCount?: number
  convertPercent: number
  conversionAmount: number
  unverifiedConversionAmount?: number
  highQuality: number
  highQualityPercent: number
  mediumQuality: number
  mediumQualityPercent: number
  lowQuality: number
  lowQualityPercent: number
  unclassifiedQuality?: number
  unclassifiedQualityPercent?: number
  spend: number
  cac: number
}

export function useLeadQualityReport(filters?: {
  properties?: string[]
  dateRange?: { from?: Date; to?: Date }
  dateRangeType?: string
  searchQuery?: string
}) {
  const [data, setData] = useState<LeadQualityData[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const propsKey = (filters?.properties || []).join(",")
  const fromStr = filters?.dateRange?.from ? format(filters.dateRange.from, "yyyy-MM-dd") : ""
  const toStr = filters?.dateRange?.to ? format(filters.dateRange.to, "yyyy-MM-dd") : ""
  const rangeStr = filters?.dateRangeType || "this_month"
  const searchStr = filters?.searchQuery || ""

  useEffect(() => {
    let active = true
    const fetchLeadQuality = async () => {
      try {
        setLoading(true)
        setError(null)

        const params = new URLSearchParams()
        if (propsKey) params.set("companies", propsKey)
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
        setData(Array.isArray(json.leadQuality) ? json.leadQuality : [])
      } catch (err) {
        console.error(err)
        if (active) setError("Failed to load lead quality data from database")
      } finally {
        if (active) setLoading(false)
      }
    }

    fetchLeadQuality()
    return () => {
      active = false
    }
  }, [propsKey, fromStr, toStr, rangeStr, searchStr])

  return { data, loading, error }
}
