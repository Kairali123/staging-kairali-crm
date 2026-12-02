"use client"

import { useMemo, useState } from "react"
import { Clock, Flame, Headphones, Layers, PhoneCall, PauseCircle } from "lucide-react"
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { formatWorkDuration, secToClock12, type CallsDateGroup } from "@/lib/calls-report"

const CAMPAIGN_COLORS = [
  "#4f46e5", // Indigo
  "#0d9488", // Teal
  "#2563eb", // Blue
  "#7c3aed", // Violet
  "#0891b2", // Cyan
  "#ea580c", // Orange
  "#db2777", // Pink
  "#16a34a", // Green
  "#ca8a04", // Amber
  "#475569", // Slate
]

const formatNum = (v: number) =>
  !v || Number.isNaN(v) ? "0" : Math.round(v).toLocaleString("en-IN", { maximumFractionDigits: 0 })

const toHours = (sec: number) => Number((Math.max(0, sec) / 3600).toFixed(2))

const pctStr = (part: number, total: number, digits = 1) =>
  total > 0 ? `${((part / total) * 100).toFixed(digits)}%` : "0.0%"

const formatHoursTick = (val: number) => {
  if (!val || val <= 0) return "0h"
  if (val < 1) return `${Math.round(val * 60)}m`
  return `${Number.isInteger(val) ? val : val.toFixed(1)}h`
}

const shortCampaignName = (name: string) =>
  name
    .replace(/^INTERNATIONAL\s+/i, "INTL ")
    .replace(/\s+SALES$/i, "")

function EmployeeTimeTooltip({ active, payload }: any) {
  if (!active || !payload?.length) return null
  const d = payload[0]?.payload
  if (!d) return null
  return (
    <div className="rounded-xl border-2 border-slate-200 bg-white p-3.5 shadow-xl min-w-[245px] text-xs tabular-nums">
      <div className="flex items-center justify-between gap-3 pb-2 mb-2 border-b border-slate-100">
        <div>
          <p className="font-extrabold text-slate-900 text-sm">{d.empName}</p>
          <p className="text-[10.5px] font-semibold text-slate-500">
            {d.companyLabel} · {d.sessions} {d.sessions === 1 ? "Session" : "Sessions"}
          </p>
        </div>
        <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-teal-50 text-teal-800 border border-teal-200">
          {pctStr(d.activeSec, d.loginSec, 0)} Active
        </span>
      </div>

      <div className="space-y-1">
        <div className="flex justify-between gap-4">
          <span className="font-semibold text-slate-600">Total Logged-in:</span>
          <span className="font-black text-slate-900">{formatWorkDuration(d.loginSec)}</span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="font-semibold text-teal-700">Active Work Time:</span>
          <span className="font-black text-teal-800">{formatWorkDuration(d.activeSec)}</span>
        </div>
        {d.sessions > 1 && (
          <div className="flex justify-between gap-4">
            <span className="font-semibold text-slate-500">Avg Active / Day:</span>
            <span className="font-bold text-slate-700">{formatWorkDuration(d.activeSec / d.sessions)}</span>
          </div>
        )}
      </div>

      <div className="my-2 py-1.5 px-2 rounded-lg bg-slate-50 border border-slate-100 space-y-1">
        <div className="flex justify-between gap-3">
          <span className="text-emerald-700 font-semibold">● Talk Time:</span>
          <span className="font-bold text-slate-800">{formatWorkDuration(d.talkSec)} ({pctStr(d.talkSec, d.loginSec, 0)})</span>
        </div>
        <div className="flex justify-between gap-3">
          <span className="text-indigo-700 font-semibold">● Dispo / Wrap-up:</span>
          <span className="font-bold text-slate-800">{formatWorkDuration(d.dispoSec)} ({pctStr(d.dispoSec, d.loginSec, 0)})</span>
        </div>
        <div className="flex justify-between gap-3">
          <span className="text-sky-700 font-semibold">● Wait / Ready:</span>
          <span className="font-bold text-slate-800">{formatWorkDuration(d.waitSec)} ({pctStr(d.waitSec, d.loginSec, 0)})</span>
        </div>
        <div className="flex justify-between gap-3">
          <span className="text-amber-700 font-semibold">● Pause / Break:</span>
          <span className="font-bold text-slate-800">{formatWorkDuration(d.pauseSec)} ({pctStr(d.pauseSec, d.loginSec, 0)})</span>
        </div>
      </div>

      <div className="space-y-1 pt-1 border-t border-slate-100 text-[11px]">
        <div className="flex justify-between gap-3">
          <span className="text-slate-500 font-medium">Dialer Connected / Dialed:</span>
          <span className="font-bold text-slate-800">{formatNum(d.connectedCalls)} / {formatNum(d.attemptedCalls)}</span>
        </div>
        <div className="flex justify-between gap-3">
          <span className="text-slate-500 font-medium">Login Window:</span>
          <span className="font-bold text-slate-800">{d.avgFirstLogin ?? "—"} → {d.avgLastLogin ?? "—"}</span>
        </div>
        {d.topCampaign && (
          <div className="flex justify-between gap-3">
            <span className="text-slate-500 font-medium">Top Campaign:</span>
            <span className="font-extrabold text-indigo-700 truncate max-w-[145px]">{d.topCampaign}</span>
          </div>
        )}
      </div>
    </div>
  )
}

function CampaignTimeTooltip({ active, payload }: any) {
  if (!active || !payload?.length) return null
  const d = payload[0]?.payload
  if (!d) return null
  return (
    <div className="rounded-xl border-2 border-slate-200 bg-white p-3.5 shadow-xl min-w-[245px] max-w-[300px] text-xs tabular-nums">
      <div className="pb-2 mb-2 border-b border-slate-100">
        <p className="font-extrabold text-slate-900 text-xs leading-snug">{d.campaign}</p>
        <p className="text-[10.5px] font-semibold text-indigo-600 mt-0.5">
          {d.sharePct.toFixed(1)}% of Total Active Dialer Time
        </p>
      </div>
      <div className="space-y-1">
        <div className="flex justify-between gap-4">
          <span className="text-teal-700 font-semibold">Active Time Spent:</span>
          <span className="font-black text-teal-900">{formatWorkDuration(d.activeSec)}</span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="text-slate-600 font-semibold">Total Login Time:</span>
          <span className="font-bold text-slate-800">{formatWorkDuration(d.loginSec)}</span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="text-emerald-700 font-semibold">Talk Time:</span>
          <span className="font-bold text-emerald-800">{formatWorkDuration(d.talkSec)}</span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="text-slate-600 font-semibold">Connected Calls:</span>
          <span className="font-bold text-slate-800">{formatNum(d.connectedCalls)}</span>
        </div>
      </div>
      {d.topAgents?.length > 0 && (
        <div className="mt-2 pt-2 border-t border-slate-100">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">Top Employees on Campaign</p>
          <div className="space-y-0.5">
            {d.topAgents.slice(0, 4).map((ag: { name: string; activeSec: number }) => (
              <div key={ag.name} className="flex justify-between gap-2 text-[11px]">
                <span className="text-slate-700 font-medium truncate">{ag.name}</span>
                <span className="font-bold text-indigo-700 shrink-0">{formatWorkDuration(ag.activeSec)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function DailyTrendTooltip({ active, payload }: any) {
  if (!active || !payload?.length) return null
  const d = payload[0]?.payload
  if (!d) return null
  return (
    <div className="rounded-xl border-2 border-slate-200 bg-white p-3 shadow-xl min-w-[215px] text-xs tabular-nums">
      <p className="font-extrabold text-slate-900 mb-1.5 pb-1 border-b border-slate-100">{d.displayDate}</p>
      <div className="space-y-1">
        <div className="flex justify-between gap-3">
          <span className="text-teal-700 font-semibold">Active Work:</span>
          <span className="font-black text-teal-900">{formatWorkDuration(d.activeSec)}</span>
        </div>
        <div className="flex justify-between gap-3">
          <span className="text-emerald-700 font-medium">Talk:</span>
          <span className="font-bold">{formatWorkDuration(d.talkSec)}</span>
        </div>
        <div className="flex justify-between gap-3">
          <span className="text-indigo-700 font-medium">Dispo:</span>
          <span className="font-bold">{formatWorkDuration(d.dispoSec)}</span>
        </div>
        <div className="flex justify-between gap-3">
          <span className="text-sky-700 font-medium">Wait:</span>
          <span className="font-bold">{formatWorkDuration(d.waitSec)}</span>
        </div>
        <div className="flex justify-between gap-3">
          <span className="text-amber-700 font-medium">Pause:</span>
          <span className="font-bold">{formatWorkDuration(d.pauseSec)}</span>
        </div>
        <div className="flex justify-between gap-3 pt-1 border-t border-slate-100">
          <span className="text-slate-500">1st → Last:</span>
          <span className="font-bold text-slate-800">{d.firstLogin ?? "—"} → {d.lastLogin ?? "—"}</span>
        </div>
      </div>
    </div>
  )
}

interface Props {
  /** Filtered date groups matching the active date/month/year/company/employee/search filters. */
  dateGroups: CallsDateGroup[]
  loading: boolean
  periodLabel: string
  employeeFilter: string
  companyFilter: string
}

export default function DialerActivityAnalytics({
  dateGroups,
  loading,
  periodLabel,
  employeeFilter,
  companyFilter,
}: Props) {
  const [empTimeMode, setEmpTimeMode] = useState<"total" | "daily_avg">("total")

  const mergeBasePushpanshu =
    companyFilter === "all" && !employeeFilter.includes("(")

  const analytics = useMemo(() => {
    const empMap = new Map<
      string,
      {
        empName: string
        companies: Set<string>
        activeSec: number
        loginSec: number
        talkSec: number
        waitSec: number
        dispoSec: number
        pauseSec: number
        connectedCalls: number
        attemptedCalls: number
        sessionDates: Set<string>
        firstSecByDate: Map<string, number>
        lastSecByDate: Map<string, number>
        campaignSec: Map<string, number>
      }
    >()

    const campMap = new Map<
      string,
      {
        campaign: string
        activeSec: number
        loginSec: number
        talkSec: number
        connectedCalls: number
        sessionKeys: Set<string>
        byEmployee: Map<string, number>
      }
    >()

    const dailyTimeline: Array<{
      date: string
      shortDate: string
      displayDate: string
      activeSec: number
      talkSec: number
      dispoSec: number
      waitSec: number
      pauseSec: number
      talkH: number
      dispoH: number
      waitH: number
      pauseH: number
      firstLogin: string | null
      lastLogin: string | null
    }> = []

    for (const g of dateGroups) {
      let dayActive = 0
      let dayTalk = 0
      let dayDispo = 0
      let dayWait = 0
      let dayPause = 0
      let dayFirstSec: number | null = null
      let dayLastSec: number | null = null

      for (const e of g.employees) {
        const hasDialer =
          e.dialerActiveSec > 0 ||
          e.dialerLoginSec > 0 ||
          e.dialerCalls > 0 ||
          e.firstLogin !== null ||
          e.lastLogin !== null
        if (!hasDialer) continue

        const keyName = mergeBasePushpanshu
          ? e.empName.replace(/\s*\([^)]*\)\s*/g, "").trim()
          : e.empName

        const loginSec = Math.max(
          e.dialerLoginSec,
          e.dialerActiveSec + e.dialerPauseSec
        )
        const activeSec = e.dialerActiveSec
        const talkSec = e.dialerTalkSec
        const waitSec = e.dialerWaitSec
        const dispoSec = e.dialerDispoSec
        const pauseSec = e.dialerPauseSec

        dayActive += activeSec
        dayTalk += talkSec
        dayDispo += dispoSec
        dayWait += waitSec
        dayPause += pauseSec
        if (e.firstLoginSec !== null) {
          dayFirstSec = dayFirstSec === null ? e.firstLoginSec : Math.min(dayFirstSec, e.firstLoginSec)
        }
        if (e.lastLoginSec !== null) {
          dayLastSec = dayLastSec === null ? e.lastLoginSec : Math.max(dayLastSec, e.lastLoginSec)
        }

        let emp = empMap.get(keyName)
        if (!emp) {
          emp = {
            empName: keyName,
            companies: new Set(),
            activeSec: 0,
            loginSec: 0,
            talkSec: 0,
            waitSec: 0,
            dispoSec: 0,
            pauseSec: 0,
            connectedCalls: 0,
            attemptedCalls: 0,
            sessionDates: new Set(),
            firstSecByDate: new Map(),
            lastSecByDate: new Map(),
            campaignSec: new Map(),
          }
          empMap.set(keyName, emp)
        }

        if (e.company) emp.companies.add(e.company === "VILLARAAG" ? "VILLA RAAG" : e.company)
        emp.activeSec += activeSec
        emp.loginSec += loginSec
        emp.talkSec += talkSec
        emp.waitSec += waitSec
        emp.dispoSec += dispoSec
        emp.pauseSec += pauseSec
        emp.connectedCalls += e.dialerCalls
        emp.attemptedCalls += Math.max(e.dialerAttemptedCalls, e.dialerCalls)
        emp.sessionDates.add(g.date)
        if (e.firstLoginSec !== null && !emp.firstSecByDate.has(g.date)) {
          emp.firstSecByDate.set(g.date, e.firstLoginSec)
        }
        if (e.lastLoginSec !== null && !emp.lastSecByDate.has(g.date)) {
          emp.lastSecByDate.set(g.date, e.lastLoginSec)
        }

        const camps =
          e.dialerCampaigns.length > 0
            ? e.dialerCampaigns
            : e.company
              ? [`${e.company} DIALER`]
              : ["UNSPECIFIED CAMPAIGN"]

        const share = 1 / camps.length
        for (const campName of camps) {
          const allocActive = activeSec * share
          const allocLogin = loginSec * share
          const allocTalk = talkSec * share
          const allocCalls = e.dialerCalls * share

          emp.campaignSec.set(campName, (emp.campaignSec.get(campName) ?? 0) + allocActive)

          let cItem = campMap.get(campName)
          if (!cItem) {
            cItem = {
              campaign: campName,
              activeSec: 0,
              loginSec: 0,
              talkSec: 0,
              connectedCalls: 0,
              sessionKeys: new Set(),
              byEmployee: new Map(),
            }
            campMap.set(campName, cItem)
          }
          cItem.activeSec += allocActive
          cItem.loginSec += allocLogin
          cItem.talkSec += allocTalk
          cItem.connectedCalls += allocCalls
          cItem.sessionKeys.add(`${g.date}||${keyName}`)
          cItem.byEmployee.set(keyName, (cItem.byEmployee.get(keyName) ?? 0) + allocActive)
        }
      }

      if (dayActive > 0 || dayPause > 0) {
        const parts = g.displayDate.split(" ")
        dailyTimeline.push({
          date: g.date,
          shortDate: parts.slice(0, 2).join(" "),
          displayDate: g.displayDate,
          activeSec: dayActive,
          talkSec: dayTalk,
          dispoSec: dayDispo,
          waitSec: dayWait,
          pauseSec: dayPause,
          talkH: toHours(dayTalk),
          dispoH: toHours(dayDispo),
          waitH: toHours(dayWait),
          pauseH: toHours(dayPause),
          firstLogin: secToClock12(dayFirstSec),
          lastLogin: secToClock12(dayLastSec),
        })
      }
    }

    const employees = Array.from(empMap.values())
      .map(e => {
        const sessions = Math.max(1, e.sessionDates.size)
        const firstVals = Array.from(e.firstSecByDate.values())
        const lastVals = Array.from(e.lastSecByDate.values())
        const sortedCamps = Array.from(e.campaignSec.entries()).sort((a, b) => b[1] - a[1])
        return {
          empName: e.empName,
          shortName: e.empName.length > 20 ? `${e.empName.slice(0, 18)}…` : e.empName,
          companyLabel: Array.from(e.companies).join(" + ") || "—",
          sessions,
          activeSec: e.activeSec,
          loginSec: e.loginSec,
          talkSec: e.talkSec,
          waitSec: e.waitSec,
          dispoSec: e.dispoSec,
          pauseSec: e.pauseSec,
          connectedCalls: e.connectedCalls,
          attemptedCalls: e.attemptedCalls,
          avgFirstLogin: firstVals.length
            ? secToClock12(firstVals.reduce((a, b) => a + b, 0) / firstVals.length)
            : null,
          avgLastLogin: lastVals.length
            ? secToClock12(lastVals.reduce((a, b) => a + b, 0) / lastVals.length)
            : null,
          topCampaign: sortedCamps[0]?.[0] ?? null,
          campaignsList: sortedCamps.map(([name, sec]) => ({ name, activeSec: sec })),
          // Total hours fields
          talkH: toHours(e.talkSec),
          dispoH: toHours(e.dispoSec),
          waitH: toHours(e.waitSec),
          pauseH: toHours(e.pauseSec),
          // Daily average hours fields
          avgTalkH: toHours(e.talkSec / sessions),
          avgDispoH: toHours(e.dispoSec / sessions),
          avgWaitH: toHours(e.waitSec / sessions),
          avgPauseH: toHours(e.pauseSec / sessions),
        }
      })
      .sort((a, b) => b.activeSec - a.activeSec || b.loginSec - a.loginSec)

    const totalActiveSec = employees.reduce((s, e) => s + e.activeSec, 0)
    const totalLoginSec = employees.reduce((s, e) => s + e.loginSec, 0)
    const totalTalkSec = employees.reduce((s, e) => s + e.talkSec, 0)
    const totalDispoSec = employees.reduce((s, e) => s + e.dispoSec, 0)
    const totalWaitSec = employees.reduce((s, e) => s + e.waitSec, 0)
    const totalPauseSec = employees.reduce((s, e) => s + e.pauseSec, 0)

    const campaigns = Array.from(campMap.values())
      .map(c => {
        const topAgents = Array.from(c.byEmployee.entries())
          .map(([name, activeSec]) => ({ name, activeSec }))
          .sort((a, b) => b.activeSec - a.activeSec)
        return {
          campaign: c.campaign,
          shortLabel: shortCampaignName(c.campaign),
          activeSec: c.activeSec,
          loginSec: c.loginSec,
          talkSec: c.talkSec,
          otherActiveSec: Math.max(0, c.activeSec - c.talkSec),
          activeH: toHours(c.activeSec),
          talkH: toHours(c.talkSec),
          otherActiveH: toHours(Math.max(0, c.activeSec - c.talkSec)),
          connectedCalls: Math.round(c.connectedCalls),
          sessions: c.sessionKeys.size,
          sharePct: totalActiveSec > 0 ? (c.activeSec / totalActiveSec) * 100 : 0,
          topAgents,
        }
      })
      .filter(c => c.activeSec > 0 || c.connectedCalls > 0)
      .sort((a, b) => b.activeSec - a.activeSec)

    return {
      employees,
      campaigns,
      dailyTimeline,
      totals: {
        activeSec: totalActiveSec,
        loginSec: totalLoginSec,
        talkSec: totalTalkSec,
        dispoSec: totalDispoSec,
        waitSec: totalWaitSec,
        pauseSec: totalPauseSec,
        utilizationPct: totalLoginSec > 0 ? (totalActiveSec / totalLoginSec) * 100 : 0,
      },
    }
  }, [dateGroups, mergeBasePushpanshu])

  const { employees, campaigns, dailyTimeline, totals } = analytics
  const topCampaign = campaigns[0] ?? null
  const topCampaignChart = useMemo(() => campaigns.slice(0, 8), [campaigns])

  const empChartHeight = Math.max(250, employees.length * 46 + 60)
  const campChartHeight = Math.max(250, topCampaignChart.length * 44 + 60)

  return (
    <Card className="shadow-2xl border-0 rounded-2xl overflow-hidden bg-white mt-8">
      {/* Section Header */}
      <div className="w-full px-4 sm:px-6 py-4 bg-gradient-to-r from-[#f0fdfa] via-[#f5f9ff] to-[#eef2ff] border-b border-slate-200">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-gradient-to-br from-teal-600 to-indigo-600 flex items-center justify-center shadow-md text-white shrink-0">
              <Headphones className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg sm:text-xl md:text-2xl font-bold text-slate-900">
                  Dialer Time &amp; Campaign Activity
                </h2>
                {!loading && employees.length > 0 && (
                  <Badge variant="outline" className="bg-teal-50 text-teal-800 border-teal-200 text-xs font-bold">
                    {employees.length} {employees.length === 1 ? "Dialer Agent" : "Dialer Agents"} · {campaigns.length} {campaigns.length === 1 ? "Campaign" : "Campaigns"}
                  </Badge>
                )}
              </div>
              <p className="text-xs text-slate-600 mt-0.5">
                Employee Dialer time breakdown (Talk · Dispo · Wait · Pause) &amp; active Campaign duration for{" "}
                <strong className="text-slate-800">{periodLabel}</strong>
              </p>
            </div>
          </div>

          {!loading && employees.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 bg-white p-1 rounded-xl border border-slate-200 shadow-sm self-start lg:self-auto">
              <button
                type="button"
                onClick={() => setEmpTimeMode("total")}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  empTimeMode === "total"
                    ? "bg-teal-600 text-white shadow-sm"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                Total Time Spent
              </button>
              <button
                type="button"
                onClick={() => setEmpTimeMode("daily_avg")}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  empTimeMode === "daily_avg"
                    ? "bg-indigo-600 text-white shadow-sm"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                Daily Avg / Session
              </button>
            </div>
          )}
        </div>
      </div>

      <CardContent className="p-0">
        {loading ? (
          <div className="p-4 sm:p-6 bg-slate-50/40 space-y-4" aria-busy="true">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-20 rounded-xl bg-slate-100 animate-pulse" />
              ))}
            </div>
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
              <div className="xl:col-span-7 h-72 rounded-xl bg-slate-100 animate-pulse" />
              <div className="xl:col-span-5 h-72 rounded-xl bg-slate-100 animate-pulse" />
            </div>
          </div>
        ) : employees.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-14 text-center px-4">
            <Clock className="w-10 h-10 text-slate-300 mb-2.5" />
            <p className="text-sm sm:text-base font-semibold text-slate-600">
              No Dialer session activity recorded in {periodLabel}
            </p>
            <p className="text-xs text-slate-400 mt-1">
              Calls in this filter may come from Calling AppSheet only, or Dialer stats have not synced for today yet.
            </p>
          </div>
        ) : (
          <div className="p-4 sm:p-6 bg-slate-50/40 space-y-6">
            {/* 4 Mini Dialer Activity KPI Pills */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 tabular-nums">
              <div className="rounded-xl bg-white border border-teal-200/80 p-3.5 shadow-sm flex items-start justify-between gap-2">
                <div>
                  <span className="text-[10.5px] font-extrabold uppercase tracking-wider text-teal-700">
                    Active Dialer Work
                  </span>
                  <p className="text-xl font-black text-slate-900 mt-0.5">
                    {formatWorkDuration(totals.activeSec)}
                  </p>
                  <p className="text-[11px] text-slate-500 font-medium mt-0.5">
                    {totals.utilizationPct.toFixed(1)}% of {formatWorkDuration(totals.loginSec)} logged-in
                  </p>
                </div>
                <div className="p-2 rounded-lg bg-teal-50 text-teal-700 shrink-0">
                  <Clock className="w-4 h-4" />
                </div>
              </div>

              <div className="rounded-xl bg-white border border-emerald-200/80 p-3.5 shadow-sm flex items-start justify-between gap-2">
                <div>
                  <span className="text-[10.5px] font-extrabold uppercase tracking-wider text-emerald-700">
                    Total Talk Time
                  </span>
                  <p className="text-xl font-black text-emerald-800 mt-0.5">
                    {formatWorkDuration(totals.talkSec)}
                  </p>
                  <p className="text-[11px] text-slate-500 font-medium mt-0.5">
                    {pctStr(totals.talkSec, totals.activeSec)} of active · Dispo {formatWorkDuration(totals.dispoSec)}
                  </p>
                </div>
                <div className="p-2 rounded-lg bg-emerald-50 text-emerald-700 shrink-0">
                  <PhoneCall className="w-4 h-4" />
                </div>
              </div>

              <div className="rounded-xl bg-white border border-amber-200/80 p-3.5 shadow-sm flex items-start justify-between gap-2">
                <div>
                  <span className="text-[10.5px] font-extrabold uppercase tracking-wider text-amber-700">
                    Wait &amp; Pause Time
                  </span>
                  <p className="text-xl font-black text-amber-800 mt-0.5">
                    {formatWorkDuration(totals.waitSec + totals.pauseSec)}
                  </p>
                  <p className="text-[11px] text-slate-500 font-medium mt-0.5">
                    Wait {formatWorkDuration(totals.waitSec)} · Break {formatWorkDuration(totals.pauseSec)}
                  </p>
                </div>
                <div className="p-2 rounded-lg bg-amber-50 text-amber-700 shrink-0">
                  <PauseCircle className="w-4 h-4" />
                </div>
              </div>

              <div className="rounded-xl bg-white border border-indigo-200/80 p-3.5 shadow-sm flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-[10.5px] font-extrabold uppercase tracking-wider text-indigo-700">
                    Longest Active Campaign
                  </span>
                  <p className="text-sm sm:text-base font-black text-indigo-950 mt-0.5 truncate" title={topCampaign?.campaign ?? "—"}>
                    {topCampaign ? topCampaign.shortLabel : "—"}
                  </p>
                  <p className="text-[11px] text-slate-500 font-medium mt-0.5">
                    {topCampaign
                      ? `${formatWorkDuration(topCampaign.activeSec)} (${topCampaign.sharePct.toFixed(1)}% share)`
                      : "No campaign data"}
                  </p>
                </div>
                <div className="p-2 rounded-lg bg-indigo-50 text-indigo-700 shrink-0">
                  <Flame className="w-4 h-4" />
                </div>
              </div>
            </div>

            {/* Side-by-Side Charts */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
              {/* LEFT: Employee Dialer Time Breakdown Stacked Bar Chart */}
              <div className="xl:col-span-7 bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-4 py-3 bg-gradient-to-r from-slate-900 to-slate-800 text-white flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-teal-300 shrink-0" />
                    <span className="text-xs sm:text-sm font-bold tracking-wide uppercase">
                      Employee Dialer Time Breakdown ({empTimeMode === "total" ? "Total Hours" : "Avg / Session"})
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5 text-[10.5px] font-semibold">
                    <span className="inline-flex items-center gap-1 text-emerald-300">
                      <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" />Talk
                    </span>
                    <span className="inline-flex items-center gap-1 text-indigo-300">
                      <span className="w-2.5 h-2.5 rounded-sm bg-indigo-500" />Dispo
                    </span>
                    <span className="inline-flex items-center gap-1 text-sky-300">
                      <span className="w-2.5 h-2.5 rounded-sm bg-sky-500" />Wait
                    </span>
                    <span className="inline-flex items-center gap-1 text-amber-300">
                      <span className="w-2.5 h-2.5 rounded-sm bg-amber-500" />Pause
                    </span>
                  </div>
                </div>

                <div className="p-4">
                  <div className="w-full overflow-x-auto">
                    <div className="min-w-[480px]">
                      <ResponsiveContainer width="100%" height={empChartHeight}>
                        <BarChart
                          data={employees}
                          layout="vertical"
                          margin={{ top: 8, right: 28, left: 10, bottom: 8 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                          <XAxis
                            type="number"
                            tickFormatter={formatHoursTick}
                            tick={{ fontSize: 11, fontWeight: 600, fill: "#475569" }}
                            stroke="#94a3b8"
                          />
                          <YAxis
                            type="category"
                            dataKey="shortName"
                            width={145}
                            tick={{ fontSize: 11, fontWeight: 700, fill: "#1e293b" }}
                            stroke="#94a3b8"
                          />
                          <Tooltip content={<EmployeeTimeTooltip />} cursor={{ fill: "rgba(148,163,184,0.10)" }} />
                          <Bar
                            dataKey={empTimeMode === "total" ? "talkH" : "avgTalkH"}
                            stackId="time"
                            name="Talk Time"
                            fill="#10b981"
                            maxBarSize={28}
                          />
                          <Bar
                            dataKey={empTimeMode === "total" ? "dispoH" : "avgDispoH"}
                            stackId="time"
                            name="Dispo Time"
                            fill="#6366f1"
                            maxBarSize={28}
                          />
                          <Bar
                            dataKey={empTimeMode === "total" ? "waitH" : "avgWaitH"}
                            stackId="time"
                            name="Wait Time"
                            fill="#0ea5e9"
                            maxBarSize={28}
                          />
                          <Bar
                            dataKey={empTimeMode === "total" ? "pauseH" : "avgPauseH"}
                            stackId="time"
                            name="Pause Time"
                            fill="#f59e0b"
                            radius={[0, 6, 6, 0]}
                            maxBarSize={28}
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  {/* Compact Employee Dialer Summary & Primary Campaign Table */}
                  <div className="mt-3 pt-3 border-t border-slate-100 overflow-x-auto">
                    <table className="w-full text-xs border-collapse tabular-nums">
                      <thead>
                        <tr className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-100">
                          <th className="py-1.5 px-2 text-left">Employee</th>
                          <th className="py-1.5 px-2 text-right">Active Work</th>
                          <th className="py-1.5 px-2 text-right">Talk</th>
                          <th className="py-1.5 px-2 text-right">Pause</th>
                          <th className="py-1.5 px-2 text-left">Longest Campaign</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-50">
                        {employees.map(emp => (
                          <tr key={emp.empName} className="hover:bg-slate-50/80">
                            <td className="py-1.5 px-2 font-semibold text-slate-800">
                              <div>{emp.empName}</div>
                              <div className="text-[10px] text-slate-400 font-medium">
                                {emp.sessions}d · {emp.avgFirstLogin ?? "—"} → {emp.avgLastLogin ?? "—"}
                              </div>
                            </td>
                            <td className="py-1.5 px-2 text-right font-extrabold text-teal-800">
                              <div>{formatWorkDuration(emp.activeSec)}</div>
                              {emp.sessions > 1 && (
                                <div className="text-[10px] text-slate-400 font-semibold">
                                  {formatWorkDuration(emp.activeSec / emp.sessions)}/d
                                </div>
                              )}
                            </td>
                            <td className="py-1.5 px-2 text-right font-bold text-emerald-700">
                              {formatWorkDuration(emp.talkSec)}
                            </td>
                            <td className="py-1.5 px-2 text-right font-semibold text-amber-700">
                              {formatWorkDuration(emp.pauseSec)}
                            </td>
                            <td className="py-1.5 px-2">
                              {emp.topCampaign ? (
                                <span
                                  className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-50 text-indigo-800 border border-indigo-200 max-w-[190px] truncate"
                                  title={emp.topCampaign}
                                >
                                  {shortCampaignName(emp.topCampaign)}
                                </span>
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Single-Employee Daily Dialer Time Trend (when filtering 1 employee across multiple days) */}
                  {employees.length === 1 && dailyTimeline.length > 1 && (
                    <div className="mt-5 pt-4 border-t border-slate-200">
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                          Daily Dialer Activity Trend — {employees[0].empName}
                        </h4>
                        <span className="text-[11px] font-semibold text-slate-500">
                          {dailyTimeline.length} Dialer Days
                        </span>
                      </div>
                      <div className="w-full overflow-x-auto">
                        <div className="min-w-[460px]">
                          <ResponsiveContainer width="100%" height={230}>
                            <BarChart data={dailyTimeline} margin={{ top: 10, right: 16, left: 0, bottom: 28 }}>
                              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                              <XAxis
                                dataKey="shortDate"
                                angle={-30}
                                textAnchor="end"
                                height={50}
                                tick={{ fontSize: 10.5, fontWeight: 600, fill: "#475569" }}
                                stroke="#94a3b8"
                              />
                              <YAxis
                                tickFormatter={formatHoursTick}
                                width={42}
                                tick={{ fontSize: 10.5, fontWeight: 600, fill: "#475569" }}
                                stroke="#94a3b8"
                              />
                              <Tooltip content={<DailyTrendTooltip />} cursor={{ fill: "rgba(148,163,184,0.10)" }} />
                              <Bar dataKey="talkH" stackId="day" name="Talk" fill="#10b981" maxBarSize={26} />
                              <Bar dataKey="dispoH" stackId="day" name="Dispo" fill="#6366f1" maxBarSize={26} />
                              <Bar dataKey="waitH" stackId="day" name="Wait" fill="#0ea5e9" maxBarSize={26} />
                              <Bar dataKey="pauseH" stackId="day" name="Pause" fill="#f59e0b" radius={[4, 4, 0, 0]} maxBarSize={26} />
                            </BarChart>
                          </ResponsiveContainer>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* RIGHT: Campaign-wise Active Time Spent Graph & Employee Breakdown */}
              <div className="xl:col-span-5 bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-4 py-3 bg-gradient-to-r from-indigo-950 to-slate-900 text-white flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Layers className="w-4 h-4 text-indigo-300 shrink-0" />
                    <span className="text-xs sm:text-sm font-bold tracking-wide uppercase truncate">
                      Campaign Time Spent (Dialer)
                    </span>
                  </div>
                  <span className="text-[11px] text-indigo-200 font-semibold shrink-0">
                    Ranked by Active Hours
                  </span>
                </div>

                <div className="p-4">
                  <div className="w-full overflow-x-auto">
                    <div className="min-w-[400px]">
                      <ResponsiveContainer width="100%" height={campChartHeight}>
                        <BarChart
                          data={topCampaignChart}
                          layout="vertical"
                          margin={{ top: 8, right: 24, left: 8, bottom: 8 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                          <XAxis
                            type="number"
                            tickFormatter={formatHoursTick}
                            tick={{ fontSize: 11, fontWeight: 600, fill: "#475569" }}
                            stroke="#94a3b8"
                          />
                          <YAxis
                            type="category"
                            dataKey="shortLabel"
                            width={145}
                            tick={{ fontSize: 10.5, fontWeight: 700, fill: "#1e293b" }}
                            stroke="#94a3b8"
                          />
                          <Tooltip content={<CampaignTimeTooltip />} cursor={{ fill: "rgba(99,102,241,0.08)" }} />
                          <Bar dataKey="activeH" name="Active Campaign Time" radius={[0, 6, 6, 0]} maxBarSize={26}>
                            {topCampaignChart.map((entry, idx) => (
                              <Cell
                                key={entry.campaign}
                                fill={CAMPAIGN_COLORS[idx % CAMPAIGN_COLORS.length]}
                              />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  {/* Campaign × Employee Breakdown Cards */}
                  <div className="mt-3 pt-3 border-t border-slate-100 space-y-2 max-h-[320px] overflow-y-auto pr-1">
                    <div className="flex items-center justify-between text-[10.5px] font-bold uppercase tracking-wider text-slate-400 px-1">
                      <span>Campaign &amp; Employee Split</span>
                      <span>Active Time · Share</span>
                    </div>
                    {campaigns.map((c, idx) => (
                      <div
                        key={c.campaign}
                        className="rounded-lg border border-slate-200/80 bg-slate-50/70 p-2.5 tabular-nums"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: CAMPAIGN_COLORS[idx % CAMPAIGN_COLORS.length] }}
                            />
                            <span className="text-xs font-extrabold text-slate-900 truncate" title={c.campaign}>
                              {c.campaign}
                            </span>
                          </div>
                          <div className="text-right shrink-0">
                            <span className="text-xs font-black text-indigo-800">
                              {formatWorkDuration(c.activeSec)}
                            </span>
                            <span className="ml-1.5 text-[10.5px] font-bold text-slate-500">
                              ({c.sharePct.toFixed(1)}%)
                            </span>
                          </div>
                        </div>

                        <div className="mt-1 flex items-center justify-between text-[10.5px] text-slate-500 font-medium">
                          <span>Talk: <strong className="text-emerald-700">{formatWorkDuration(c.talkSec)}</strong></span>
                          <span>Connected Calls: <strong className="text-slate-700">{formatNum(c.connectedCalls)}</strong></span>
                        </div>

                        {c.topAgents.length > 0 && (
                          <div className="mt-1.5 pt-1.5 border-t border-slate-200/70 flex flex-wrap gap-1">
                            {c.topAgents.slice(0, 4).map(ag => (
                              <span
                                key={ag.name}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[10px] text-slate-700"
                              >
                                <span className="font-semibold truncate max-w-[110px]">{ag.name}:</span>
                                <span className="font-extrabold text-teal-700">{formatWorkDuration(ag.activeSec)}</span>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
