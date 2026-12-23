"use client"

import { useEffect, useState } from "react"

export type Company = "KTAHV" | "KAPPL" | "VILLARAAG"

interface UseLeadTargetReportParams {
  company: Company
  startDate?: string // yyyy-mm-dd
  endDate?: string   // yyyy-mm-dd
  range?: string
  search?: string
}

export interface DailyLeadTargetRow {
  date: string
  targetLead: number
  freshLead: number
  crrLead: number
  actualLead: number
  targetNotAchieved: number
}

interface Totals {
  target: number
  fresh: number
  crr: number
  actual: number
  achievementPercent: number
}

const EMPTY_TOTALS: Totals = {
  target: 0,
  fresh: 0,
  crr: 0,
  actual: 0,
  achievementPercent: 0,
}

export function useLeadTargetReport({
  company,
  startDate,
  endDate,
  range = "this_month",
  search = "",
}: UseLeadTargetReportParams) {
  const [dailyReport, setDailyReport] = useState<DailyLeadTargetRow[]>([])
  const [totals, setTotals] = useState<Totals>(EMPTY_TOTALS)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    const fetchData = async () => {
      try {
        setLoading(true)
        setError(null)
        const params = new URLSearchParams()
        params.set("companies", company)
        if (startDate && endDate) {
          params.set("range", "custom")
          params.set("from", startDate)
          params.set("to", endDate)
        } else if (range) {
          params.set("range", range)
        }
        if (search) params.set("search", search)

        const res = await fetch(`/api/marketing/funnel-dashboard?${params.toString()}`, {
          cache: "no-store",
        })
        if (!res.ok) {
          throw new Error(`Lead Target database request failed: ${res.status}`)
        }
        const json = await res.json()
        if (!active) return
        const coBlock = json?.leadTarget?.byCompany?.[company]
        setDailyReport(Array.isArray(coBlock?.dailyReport) ? coBlock.dailyReport : [])
        setTotals(coBlock?.totals || EMPTY_TOTALS)
      } catch (err) {
        console.error("Lead Target DB API Error:", err)
        if (active) {
          setDailyReport([])
          setTotals(EMPTY_TOTALS)
          setError(err instanceof Error ? err.message : "Lead Target database request failed")
        }
      } finally {
        if (active) setLoading(false)
      }
    }

    fetchData()
    return () => {
      active = false
    }
  }, [company, startDate, endDate, range, search])

  return {
    dailyReport,
    totals,
    loading,
    error,
  }
}
