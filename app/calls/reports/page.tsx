"use client"

import { useState, useMemo, useRef, useEffect } from "react"
import useCallsData, { type CallsRow, type CallsDateGroup, type CallsEmployeeRow } from "@/hooks/use-calls-data"
import { formatWorkDuration, secToClock12 } from "@/lib/calls-report"
import dynamic from "next/dynamic"
import EmployeeCallsPerformance from "@/components/calls/employee-calls-performance"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Badge } from "@/components/ui/badge"
import {
  Download, Printer, TrendingUp, TrendingDown, TableIcon, BarChart3,
  ChevronUp, ChevronDown, Filter, Search, Award, Activity,
  ChevronsUpDown, Phone, UserCheck, UserPlus, ChevronRight, Calendar, X,
  AlertTriangle, RefreshCw, Clock, CheckCircle2, Target, Users, Building2,
} from "lucide-react"
import { format } from "date-fns"

// Charts (recharts) load client-side on demand.
const CallsGraphView = dynamic(() => import("@/components/calls/calls-graph-view"), {
  ssr: false,
  loading: () => (
    <div className="space-y-4 p-4 sm:p-6" aria-busy="true" aria-label="Loading charts">
      <div className="h-40 rounded-xl bg-slate-100 animate-pulse" />
      <div className="h-72 rounded-xl bg-slate-100 animate-pulse" />
    </div>
  ),
})

const DialerActivityAnalytics = dynamic(() => import("@/components/calls/dialer-activity-analytics"), {
  ssr: false,
  loading: () => (
    <div className="mt-8 rounded-2xl bg-white p-6 shadow-xl space-y-4" aria-busy="true" aria-label="Loading dialer activity charts">
      <div className="h-12 rounded-xl bg-slate-100 animate-pulse" />
      <div className="h-72 rounded-xl bg-slate-100 animate-pulse" />
    </div>
  ),
})

// ─── Sticky column pixel constants ────────────────────────────────────────────
// Mirrors Sales page exactly — same frozen zone = 206 px
const RANK_W = 56     // px – Rank column
const NAME_W = 150    // px – Employee Name column
const NAME_L = RANK_W // left offset for Employee Name sticky cell
const TH_BG = '#1e293b'
const SHADOW_R = '3px 0 8px -2px rgba(0,0,0,0.30)'
// ──────────────────────────────────────────────────────────────────────────────

// Only fields that make sense to sort by
type SortKey =
  | "rank" | "empName" | "company" | "month" | "year"
  | "plannedCalls" | "actualCalls" | "varianceCalls" | "variancePercent"
  | "newClientsActual" | "oldClientsActual"

export default function CallReportPage() {

  /* ─── constants ─────────────────────────────────────────────────────────── */
  const normalizeEmployeeForApi = (name = "") =>
    name.replace(/\(.*?\)/g, "").replace(/\s+/g, " ").trim()

  const getBaseEmployeeName = (name = "") =>
    name.replace(/\s*\([^)]*\)\s*/g, "").replace(/\s+/g, " ").trim()

  const matchesEmployeeSelection = (empName: string, selected: string) => {
    if (selected === "all") return true
    if (empName === selected) return true
    if (!selected.includes("(") && getBaseEmployeeName(empName) === selected) return true
    return false
  }

  const hasRowActivity = (r: {
    plannedCalls: number
    actualCalls: number
    dialerCalls?: number
    appsheetCalls?: number
    dialerActiveSec?: number
    firstLogin?: string | null
    newClientsPlanned?: number
    oldClientsPlanned?: number
    newClientsActual?: number
    oldClientsActual?: number
  }) =>
    r.plannedCalls !== 0 ||
    r.actualCalls !== 0 ||
    (r.dialerCalls ?? 0) !== 0 ||
    (r.appsheetCalls ?? 0) !== 0 ||
    (r.dialerActiveSec ?? 0) !== 0 ||
    Boolean(r.firstLogin) ||
    (r.newClientsPlanned ?? 0) !== 0 ||
    (r.oldClientsPlanned ?? 0) !== 0 ||
    (r.newClientsActual ?? 0) !== 0 ||
    (r.oldClientsActual ?? 0) !== 0

  const formatCompanyDisplay = (co: string) =>
    co === "VILLARAAG" ? "VILLA RAAG" : co

  const MONTH_ORDER = [
    "JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE",
    "JULY", "AUGUST", "SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER",
  ]

  /* ─── filter state ──────────────────────────────────────────────────────── */
  const [searchQuery, setSearchQuery] = useState("")
  const [dateFilter, setDateFilter] = useState("all")
  const [customFromDate, setCustomFromDate] = useState("")
  const [customToDate, setCustomToDate] = useState("")
  const [monthFilter, setMonthFilter] = useState<string>("all")
  const [yearFilter, setYearFilter] = useState<string>("all")
  const [filterMode, setFilterMode] = useState<"dateRange" | "monthYear">("monthYear")
  const [employeeFilter, setEmployeeFilter] = useState("all")
  const [companyFilter, setCompanyFilter] = useState("all")
  const [sortBy, setSortBy] = useState<SortKey>("rank")
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("asc")
  const [view, setView] = useState<"table" | "graph">("table")
  const [currentPage, setCurrentPage] = useState(1)
  const [itemsPerPage, setItemsPerPage] = useState(10)
  const [goToPage, setGoToPage] = useState("")
  const [expandedDates, setExpandedDates] = useState<Set<string>>(new Set())
  const toggleDate = (date: string) => setExpandedDates(prev => {
    const next = new Set(prev)
    next.has(date) ? next.delete(date) : next.add(date)
    return next
  })

  /* ─── data from /api/calls-report (SQL, no cache) ─────────────────────────────── */
  // The server caches the slow upstream call, so repeat opens are near-instant. `loading` is true only
  // while there is nothing to show yet; the page shell and skeletons render straight away.
  const { callsData, dateGroups, loading, refreshing, error, fetchedAt, refetch } = useCallsData()
  const isInitialLoad = useRef(true)
  const userChangedPeriod = useRef(false)
  const lastUpdated = fetchedAt ? new Date(fetchedAt) : null
  const skipNextScroll = useRef(false)
  const scrollKey = useRef("")

  // Auto-select last month + KTAHV on first data load (same as Sales page)
  useEffect(() => {
    if (!loading && isInitialLoad.current && callsData.length > 0) {
      const now = new Date()
      const lastMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1)
      const month = MONTH_ORDER[lastMonthDate.getMonth()]
      const year = lastMonthDate.getFullYear().toString()
      // This first selection must not scroll the page down to the results.
      skipNextScroll.current = monthFilter !== month || yearFilter !== year || employeeFilter !== "all" || companyFilter !== "KTAHV"
      setMonthFilter(month)
      setYearFilter(year)
      setEmployeeFilter("all")
      setCompanyFilter("KTAHV")
      setCurrentPage(1)
      isInitialLoad.current = false
    }
  }, [loading, callsData])

  // A failed refresh is shown as a banner; the table keeps whatever data is already on screen.
  const loadFailed = !loading && !!error

  /* ─── filter mode handlers ──────────────────────────────────────────────── */
  const handleDateFilterChange = (val: string) => {
    userChangedPeriod.current = true
    setDateFilter(val)
    if (val !== "all") { setFilterMode("dateRange"); setMonthFilter("all"); setYearFilter("all") }
    else setFilterMode("monthYear")
    setCurrentPage(1)
  }
  const handleMonthFilterChange = (val: string) => {
    userChangedPeriod.current = true
    setMonthFilter(val)
    if (val !== "all") { setFilterMode("monthYear"); setDateFilter("all"); setCustomFromDate(""); setCustomToDate("") }
    else if (yearFilter === "all") setFilterMode("monthYear")
    setCurrentPage(1)
  }
  const handleYearFilterChange = (val: string) => {
    userChangedPeriod.current = true
    setYearFilter(val)
    if (val !== "all") { setFilterMode("monthYear"); setDateFilter("all"); setCustomFromDate(""); setCustomToDate("") }
    else if (monthFilter === "all") setFilterMode("monthYear")
    setCurrentPage(1)
  }
  const handleEmployeeFilterChange = (val: string) => {
    setEmployeeFilter(val)
    setCurrentPage(1)
    if (val === "all") return

    const empRows = callsData.filter(r => matchesEmployeeSelection(r.empName, val))
    const activeEmpRows = empRows.filter(hasRowActivity)
    const relevantRows = activeEmpRows.length > 0 ? activeEmpRows : empRows
    const empCompanies = Array.from(new Set(relevantRows.map(r => r.company).filter(Boolean)))

    // Prevent company-filter mismatch (e.g. initial KTAHV hiding KAPPL / VILLARAAG employees
    // or hiding half of unified Pushpanshu Kumar's KTAHV + KAPPL data).
    if (companyFilter !== "all" && (empCompanies.length !== 1 || empCompanies[0] !== companyFilter)) {
      setCompanyFilter("all")
    }

    // If the user has NOT manually picked a period yet (still on initial auto-selected last month)
    // and this employee has zero records in that auto-selected month, switch to their latest active year (All Months)
    // so employees like Karuna Seth (Aug/Sep + Dec Today) or historical callers immediately display data.
    if (!userChangedPeriod.current && activeEmpRows.length > 0) {
      const hasInCurrentPeriod = activeEmpRows.some(r =>
        (monthFilter === "all" || r.month === monthFilter) &&
        (yearFilter === "all" || r.year === yearFilter)
      )
      if (!hasInCurrentPeriod) {
        const latestYear = Array.from(new Set(activeEmpRows.map(r => r.year))).sort().pop() || "all"
        setDateFilter("all")
        setFilterMode("monthYear")
        setMonthFilter("all")
        setYearFilter(latestYear)
      }
    }
  }
  const handleCompanyFilterChange = (val: string) => {
    setCompanyFilter(val)
    setCurrentPage(1)
    if (val !== "all" && employeeFilter !== "all") {
      const matchesCo = callsData.some(
        r => r.company === val && matchesEmployeeSelection(r.empName, employeeFilter)
      )
      if (!matchesCo) {
        setEmployeeFilter("all")
      }
    }
  }

  // Sync dateRange preset → monthFilter / yearFilter
  useEffect(() => {
    if (filterMode !== "dateRange") return
    const now = new Date()
    const currentMonth = MONTH_ORDER[now.getMonth()]
    const currentYear = now.getFullYear().toString()
    switch (dateFilter) {
      case "today": case "this_week": case "this_month":
        setMonthFilter(currentMonth); setYearFilter(currentYear); break
      case "yesterday": {
        const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
        setMonthFilter(MONTH_ORDER[d.getMonth()]); setYearFilter(d.getFullYear().toString()); break
      }
      case "last_month": {
        const d = new Date(now.getFullYear(), now.getMonth() - 1, 1)
        setMonthFilter(MONTH_ORDER[d.getMonth()]); setYearFilter(d.getFullYear().toString()); break
      }
      case "this_quarter": case "last_quarter": case "this_year":
        setMonthFilter("all"); setYearFilter(currentYear); break
      case "last_year":
        setMonthFilter("all"); setYearFilter((now.getFullYear() - 1).toString()); break
      default: break
    }
  }, [dateFilter, filterMode])

  /* ─── derived lists ─────────────────────────────────────────────────────── */
  const availableYears = useMemo(() =>
    Array.from(new Set(callsData.map(d => d.year))).sort(), [callsData])

  const availableCompanies = useMemo(() =>
    Array.from(new Set(callsData.map(d => d.company).filter(Boolean))).sort(), [callsData])

  const availableEmployees = useMemo(() => {
    const priorityOrder = [
      "Sadik Rehman",
      "Pushpanshu Kumar",
      "Pushpanshu Kumar (KTAHV)",
      "Pushpanshu Kumar (KAPPL)",
      "Karuna Seth",
      "Harpal Singh",
      "Zaki Ahmed",
      "Levil Kumar",
      "Dr. Leitanthem Niru Devi",
      "Pawan Kamra",
      "Puneet Endlay",
      "Vidisha Bahukhandi",
    ]
    const coMap = new Map<string, Set<string>>()
    const activeNames = new Set<string>()
    for (const r of callsData) {
      const name = (r.empName || "").trim()
      if (!name) continue
      if (hasRowActivity(r)) activeNames.add(name)
      if (r.company) {
        let s = coMap.get(name)
        if (!s) coMap.set(name, (s = new Set()))
        s.add(r.company)
        const base = getBaseEmployeeName(name)
        if (base && base !== name) {
          let bs = coMap.get(base)
          if (!bs) coMap.set(base, (bs = new Set()))
          bs.add(r.company)
        }
      }
    }
    const ordered: string[] = []
    const seen = new Set<string>()
    for (const p of priorityOrder) {
      if (!seen.has(p)) {
        seen.add(p)
        ordered.push(p)
      }
    }
    const extras = Array.from(activeNames)
      .filter(n => !seen.has(n))
      .sort((a, b) => a.localeCompare(b))
    for (const extra of extras) {
      seen.add(extra)
      ordered.push(extra)
    }
    return ordered.map(value => {
      const cos = Array.from(coMap.get(value) ?? []).map(formatCompanyDisplay)
      const hasSuffix = value.includes("(")
      const coSuffix = !hasSuffix && cos.length > 0 ? ` · ${cos.join(" + ")}` : ""
      return { value, label: `${value}${coSuffix}` }
    })
  }, [callsData])

  /* ─── previous-month reference ──────────────────────────────────────────── */
  const previousMonthData = useMemo(() => {
    if (monthFilter === "all" || yearFilter === "all")
      return { plannedCalls: 0, actualCalls: 0 }
    const idx = MONTH_ORDER.indexOf(monthFilter)
    const prevMonth = idx > 0 ? MONTH_ORDER[idx - 1] : MONTH_ORDER[11]
    const prev = callsData.filter(d => d.month === prevMonth && d.year === yearFilter)
    return {
      plannedCalls: prev.reduce((s, r) => s + (r.plannedCalls || 0), 0),
      actualCalls: prev.reduce((s, r) => s + (r.actualCalls || 0), 0),
    }
  }, [monthFilter, yearFilter, callsData])

  /* ─── day-level date range (today / this week / custom) ─────────────────── */
  // callsData is aggregated per month, so these presets are applied on the per-date groups instead.
  const activeRange = useMemo(() => {
    const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
    const now = new Date()
    if (dateFilter === "today") return { from: ymd(now), to: ymd(now) }
    if (dateFilter === "yesterday") {
      const y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
      return { from: ymd(y), to: ymd(y) }
    }
    if (dateFilter === "this_week") {
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7)) // Monday
      const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6)
      return { from: ymd(start), to: ymd(end) }
    }
    if (dateFilter === "custom" && customFromDate && customToDate) return { from: customFromDate, to: customToDate }
    return null
  }, [dateFilter, customFromDate, customToDate])

  const rangeGroups = useMemo(
    () => (activeRange ? dateGroups.filter(g => g.date >= activeRange.from && g.date <= activeRange.to) : dateGroups),
    [dateGroups, activeRange]
  )

  // Per employee + month + company rows rebuilt from just the dates in range.
  const baseRows = useMemo<CallsRow[]>(() => {
    if (!activeRange) return callsData
    const map = new Map<string, CallsRow>()
    for (const g of rangeGroups) {
      for (const e of g.employees) {
        const key = `${e.empName}||${g.month}||${g.year}||${e.company}`
        const r = map.get(key) ?? {
          empName: e.empName, company: e.company, month: g.month, year: g.year,
          plannedCalls: 0, actualCalls: 0, dialerCalls: 0, appsheetCalls: 0,
          varianceCalls: 0, variancePercent: 0,
          newClientsPlanned: 0, oldClientsPlanned: 0,
          newClientsActual: 0, oldClientsActual: 0,
          dialerActiveSec: 0, dialerLoginSec: 0,
          dialerTalkSec: 0, dialerWaitSec: 0, dialerDispoSec: 0, dialerPauseSec: 0,
          dialerAttemptedCalls: 0,
          dialerLoginDays: 0,
          firstLogin: null, lastLogin: null,
          firstLoginSecSum: 0, firstLoginCount: 0,
          lastLoginSecSum: 0, lastLoginCount: 0,
        }
        r.plannedCalls += e.plannedCalls
        r.actualCalls += e.actualCalls
        r.dialerCalls += e.dialerCalls
        r.appsheetCalls += e.appsheetCalls
        r.newClientsPlanned += e.newClientsPlanned
        r.oldClientsPlanned += e.oldClientsPlanned
        r.newClientsActual += e.newClientsActual
        r.oldClientsActual += e.oldClientsActual
        r.dialerActiveSec += e.dialerActiveSec
        r.dialerLoginSec += e.dialerLoginSec
        r.dialerTalkSec += e.dialerTalkSec
        r.dialerWaitSec += e.dialerWaitSec
        r.dialerDispoSec += e.dialerDispoSec
        r.dialerPauseSec += e.dialerPauseSec
        r.dialerAttemptedCalls += e.dialerAttemptedCalls
        if (e.firstLogin !== null || e.lastLogin !== null || e.dialerActiveSec > 0) {
          r.dialerLoginDays += 1
        }
        if (e.firstLoginSec !== null) {
          r.firstLoginSecSum += e.firstLoginSec
          r.firstLoginCount += 1
          r.firstLogin = secToClock12(r.firstLoginSecSum / r.firstLoginCount)
        }
        if (e.lastLoginSec !== null) {
          r.lastLoginSecSum += e.lastLoginSec
          r.lastLoginCount += 1
          r.lastLogin = secToClock12(r.lastLoginSecSum / r.lastLoginCount)
        }
        r.varianceCalls = r.actualCalls - r.plannedCalls
        r.variancePercent = r.plannedCalls !== 0 ? (r.varianceCalls / r.plannedCalls) * 100 : 0
        map.set(key, r)
      }
    }
    return Array.from(map.values())
  }, [callsData, rangeGroups, activeRange])

  /* ─── filtered data ─────────────────────────────────────────────────────── */
  const filteredData = useMemo(() => {
    const now = new Date()
    const currentYear = now.getFullYear().toString()

    const getQuarterMonths = (filter: string) => {
      const currentQ = Math.floor(now.getMonth() / 3)
      if (filter === "this_quarter") {
        const start = currentQ * 3
        return { months: MONTH_ORDER.slice(start, start + 3), year: currentYear }
      }
      if (filter === "last_quarter") {
        const prevQ = currentQ === 0 ? 3 : currentQ - 1
        const prevYear = currentQ === 0 ? (now.getFullYear() - 1).toString() : currentYear
        return { months: MONTH_ORDER.slice(prevQ * 3, prevQ * 3 + 3), year: prevYear }
      }
      return null
    }

    return baseRows.filter(row => {
      const matchesCompany = companyFilter === "all" || row.company === companyFilter
      const matchesEmployee = matchesEmployeeSelection(row.empName, employeeFilter)
      const matchesSearch = searchQuery === "" ||
        row.empName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        row.company.toLowerCase().includes(searchQuery.toLowerCase())

      // today / this week / custom: baseRows already holds only the dates in range.
      if (activeRange) return matchesCompany && matchesEmployee && matchesSearch
      const matchesDate = true

      if (dateFilter === "this_quarter" || dateFilter === "last_quarter") {
        const q = getQuarterMonths(dateFilter)!
        return matchesCompany && matchesEmployee && matchesSearch &&
          q.months.includes(row.month) && row.year === q.year
      }

      const matchesMonth = dateFilter === "custom" ? true : monthFilter === "all" || row.month === monthFilter
      const matchesYear = dateFilter === "custom" ? true : yearFilter === "all" || row.year === yearFilter
      return matchesCompany && matchesEmployee && matchesSearch && matchesMonth && matchesYear && matchesDate
    })
  }, [baseRows, activeRange, monthFilter, yearFilter, companyFilter, employeeFilter, searchQuery, dateFilter])


  /* ─── filtered date groups (for collapsible table & dialer activity charts) ── */
  const filteredDateGroups = useMemo(() => {
    const now = new Date()
    const currentYear = now.getFullYear().toString()
    const currentQ = Math.floor(now.getMonth() / 3)
    const quarterInfo = dateFilter === "this_quarter"
      ? { months: MONTH_ORDER.slice(currentQ * 3, currentQ * 3 + 3), year: currentYear }
      : dateFilter === "last_quarter"
        ? {
            months: MONTH_ORDER.slice((currentQ === 0 ? 3 : currentQ - 1) * 3, (currentQ === 0 ? 3 : currentQ - 1) * 3 + 3),
            year: currentQ === 0 ? (now.getFullYear() - 1).toString() : currentYear,
          }
        : null

    return rangeGroups.filter(group => {
      const matchesQuarter = !quarterInfo || (quarterInfo.months.includes(group.month) && group.year === quarterInfo.year)
      const matchesMonth = activeRange || quarterInfo || monthFilter === "all" || group.month === monthFilter
      const matchesYear = activeRange || quarterInfo || yearFilter === "all" || group.year === yearFilter
      const matchesScopeEmp = group.employees.some(e => {
        const mc = companyFilter === "all" || e.company === companyFilter
        const me = matchesEmployeeSelection(e.empName, employeeFilter)
        const ms = searchQuery === "" ||
          e.empName.toLowerCase().includes(searchQuery.toLowerCase()) ||
          e.company.toLowerCase().includes(searchQuery.toLowerCase())
        return mc && me && ms && hasRowActivity(e)
      })
      return matchesQuarter && matchesMonth && matchesYear && matchesScopeEmp
    }).map(group => {
      const filteredEmps = group.employees.filter(e => {
        const mc = companyFilter === "all" || e.company === companyFilter
        const me = matchesEmployeeSelection(e.empName, employeeFilter)
        const ms = searchQuery === "" ||
          e.empName.toLowerCase().includes(searchQuery.toLowerCase()) ||
          e.company.toLowerCase().includes(searchQuery.toLowerCase())
        // Hide rows where every figure is zero.
        return mc && me && ms && hasRowActivity(e)
      })
      // Recompute totals from filtered employees only (deduplicating split Pushpanshu sessions per day)
      const tp = filteredEmps.reduce((s, e) => s + e.plannedCalls, 0)
      const ta = filteredEmps.reduce((s, e) => s + e.actualCalls, 0)
      const td = filteredEmps.reduce((s, e) => s + e.dialerCalls, 0)
      const tas = filteredEmps.reduce((s, e) => s + e.appsheetCalls, 0)
      const tActiveSec = filteredEmps.reduce((s, e) => s + e.dialerActiveSec, 0)
      const seenSessionBase = new Set<string>()
      const firstSecs: number[] = []
      const lastSecs: number[] = []
      for (const e of filteredEmps) {
        const base = getBaseEmployeeName(e.empName)
        const hasSession = e.firstLogin !== null || e.lastLogin !== null || e.dialerActiveSec > 0
        if (hasSession && !seenSessionBase.has(base)) {
          seenSessionBase.add(base)
          if (e.firstLoginSec !== null) firstSecs.push(e.firstLoginSec)
          if (e.lastLoginSec !== null) lastSecs.push(e.lastLoginSec)
        }
      }
      const loggedCount = seenSessionBase.size
      return {
        ...group,
        employees: filteredEmps,
        totalPlanned: tp,
        totalActual: ta,
        totalDialer: td,
        totalAppsheet: tas,
        totalVariance: ta - tp,
        totalNewPlanned: filteredEmps.reduce((s, e) => s + e.newClientsPlanned, 0),
        totalNewActual: filteredEmps.reduce((s, e) => s + e.newClientsActual, 0),
        totalOldPlanned: filteredEmps.reduce((s, e) => s + e.oldClientsPlanned, 0),
        totalOldActual: filteredEmps.reduce((s, e) => s + e.oldClientsActual, 0),
        totalDialerActiveSec: tActiveSec,
        dialerLoggedInCount: loggedCount,
        earliestFirstLogin: firstSecs.length ? secToClock12(Math.min(...firstSecs)) : null,
        latestLastLogin: lastSecs.length ? secToClock12(Math.max(...lastSecs)) : null,
      }
    }).filter(g => g.employees.length > 0)
  }, [rangeGroups, activeRange, monthFilter, yearFilter, companyFilter, employeeFilter, searchQuery])

  /* ─── paginated date groups ──────────────────────────────────────────────── */
  const totalDatePages = Math.max(1, Math.ceil(filteredDateGroups.length / itemsPerPage))
  const safeCurrentPage = Math.min(currentPage, totalDatePages)
  const paginatedDateGroups = useMemo(() => {
    const start = (safeCurrentPage - 1) * itemsPerPage
    return filteredDateGroups.slice(start, start + itemsPerPage)
  }, [filteredDateGroups, safeCurrentPage, itemsPerPage])

  /* ─── date group grand totals ────────────────────────────────────────────── */
  const dateGrandTotal = useMemo(() => {
    const allEmps = filteredDateGroups.flatMap(g => g.employees)
    const planned = allEmps.reduce((s, e) => s + e.plannedCalls, 0)
    const actual = allEmps.reduce((s, e) => s + e.actualCalls, 0)
    const dialer = allEmps.reduce((s, e) => s + e.dialerCalls, 0)
    const appsheet = allEmps.reduce((s, e) => s + e.appsheetCalls, 0)
    const activeSec = allEmps.reduce((s, e) => s + e.dialerActiveSec, 0)
    const sessions = filteredDateGroups.reduce((s, g) => s + g.dialerLoggedInCount, 0)
    const firstSecs: number[] = []
    const lastSecs: number[] = []
    for (const g of filteredDateGroups) {
      const seenBase = new Set<string>()
      for (const e of g.employees) {
        const base = getBaseEmployeeName(e.empName)
        if (seenBase.has(base)) continue
        if (e.firstLoginSec !== null || e.lastLoginSec !== null) {
          seenBase.add(base)
          if (e.firstLoginSec !== null) firstSecs.push(e.firstLoginSec)
          if (e.lastLoginSec !== null) lastSecs.push(e.lastLoginSec)
        }
      }
    }
    return {
      planned, actual, dialer, appsheet,
      activeSec, sessions,
      avgFirstLogin: firstSecs.length ? secToClock12(firstSecs.reduce((a, b) => a + b, 0) / firstSecs.length) : null,
      avgLastLogin: lastSecs.length ? secToClock12(lastSecs.reduce((a, b) => a + b, 0) / lastSecs.length) : null,
      earliestFirstLogin: firstSecs.length ? secToClock12(Math.min(...firstSecs)) : null,
      latestLastLogin: lastSecs.length ? secToClock12(Math.max(...lastSecs)) : null,
      variance: actual - planned,
      variancePercent: planned !== 0 ? ((actual - planned) / planned) * 100 : 0,
      newActual: allEmps.reduce((s, e) => s + e.newClientsActual, 0),
      oldActual: allEmps.reduce((s, e) => s + e.oldClientsActual, 0),
      newPlanned: allEmps.reduce((s, e) => s + e.newClientsPlanned, 0),
      oldPlanned: allEmps.reduce((s, e) => s + e.oldClientsPlanned, 0),
    }
  }, [filteredDateGroups])
  /* ─── sorting + rank assignment ─────────────────────────────────────────── */
  const sortedData = useMemo(() => {
    // Rank = based on actualCalls descending within selected year scope
    const scoped = yearFilter === "all" ? filteredData : filteredData.filter(r => r.year === yearFilter)
    const withRanks = [...scoped]
      .sort((a, b) => (b.actualCalls || 0) - (a.actualCalls || 0))
      .map((r, i) => ({ ...r, rank: i + 1 }))

    if (sortBy === "rank" || sortBy === "actualCalls")
      return sortOrder === "asc" ? withRanks : [...withRanks].reverse()

    let base: typeof withRanks

    if (sortBy === "year") {
      base = [...withRanks].sort((a, b) => {
        if (a.year !== b.year) return Number(b.year) - Number(a.year)
        return MONTH_ORDER.indexOf(b.month.toUpperCase()) - MONTH_ORDER.indexOf(a.month.toUpperCase())
      })
    } else {
      base = [...withRanks].sort((a, b) => {
        const av = (a as any)[sortBy], bv = (b as any)[sortBy]
        if (av == null) return 1; if (bv == null) return -1
        if (typeof av === "string" && typeof bv === "string")
          return sortOrder === "asc" ? av.localeCompare(bv) : bv.localeCompare(av)
        if (typeof av === "number" && typeof bv === "number")
          return sortOrder === "asc" ? av - bv : bv - av
        return 0
      })
    }
    return base
  }, [filteredData, sortBy, sortOrder, yearFilter])

  /* ─── grand totals ──────────────────────────────────────────────────────── */
  const grandTotal = useMemo(() => {
    if (!filteredData.length) return {
      plannedCalls: 0, actualCalls: 0, dialerCalls: 0, appsheetCalls: 0,
      varianceCalls: 0, variancePercent: 0, achievementPercent: 0,
      newClientsPlanned: 0, oldClientsPlanned: 0,
      newClientsActual: 0, oldClientsActual: 0,
      dialerActiveSec: 0, dialerLoginDays: 0,
      firstLogin: null as string | null, lastLogin: null as string | null,
    }
    const planned = filteredData.reduce((s, r) => s + (r.plannedCalls || 0), 0)
    const actual = filteredData.reduce((s, r) => s + (r.actualCalls || 0), 0)
    const dialer = filteredData.reduce((s, r) => s + (r.dialerCalls || 0), 0)
    const appsheet = filteredData.reduce((s, r) => s + (r.appsheetCalls || 0), 0)
    const newPlan = filteredData.reduce((s, r) => s + (r.newClientsPlanned || 0), 0)
    const oldPlan = filteredData.reduce((s, r) => s + (r.oldClientsPlanned || 0), 0)
    const newC = filteredData.reduce((s, r) => s + (r.newClientsActual || 0), 0)
    const oldC = filteredData.reduce((s, r) => s + (r.oldClientsActual || 0), 0)
    const activeSec = filteredData.reduce((s, r) => s + (r.dialerActiveSec || 0), 0)
    const loginDays = filteredData.reduce((s, r) => s + (r.dialerLoginDays || 0), 0)
    const fSum = filteredData.reduce((s, r) => s + (r.firstLoginSecSum || 0), 0)
    const fCnt = filteredData.reduce((s, r) => s + (r.firstLoginCount || 0), 0)
    const lSum = filteredData.reduce((s, r) => s + (r.lastLoginSecSum || 0), 0)
    const lCnt = filteredData.reduce((s, r) => s + (r.lastLoginCount || 0), 0)
    const variance = actual - planned
    return {
      plannedCalls: planned, actualCalls: actual,
      dialerCalls: dialer, appsheetCalls: appsheet,
      varianceCalls: variance,
      variancePercent: planned !== 0 ? (variance / planned) * 100 : 0,
      achievementPercent: planned !== 0 ? (actual / planned) * 100 : 0,
      newClientsPlanned: newPlan, oldClientsPlanned: oldPlan,
      newClientsActual: newC, oldClientsActual: oldC,
      dialerActiveSec: activeSec,
      dialerLoginDays: loginDays,
      firstLogin: fCnt > 0 ? secToClock12(fSum / fCnt) : null,
      lastLogin: lCnt > 0 ? secToClock12(lSum / lCnt) : null,
    }
  }, [filteredData])

  /* ─── active filter scope & comparison context for KPIs ─────────────────── */
  const filterScopeInfo = useMemo(() => {
    const prettyDate = (ymdStr: string) => {
      const [y, m, d] = ymdStr.split("-").map(Number)
      if (!y || !m || !d) return ymdStr
      return format(new Date(y, m - 1, d), "dd MMM yyyy")
    }
    const now = new Date()
    const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`

    let modeBadge = "ALL-TIME VIEW"
    let modeTone = "bg-slate-800 text-white border-slate-700"
    let periodLabel = "All Recorded Dates"
    let isDaily = false

    if (filterMode === "dateRange" && dateFilter !== "all") {
      if (dateFilter === "today") {
        isDaily = true
        modeBadge = "DAILY STATUS · TODAY"
        modeTone = "bg-emerald-600 text-white border-emerald-500"
        periodLabel = `Today (${prettyDate(ymd(now))})`
      } else if (dateFilter === "yesterday") {
        isDaily = true
        const yd = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
        modeBadge = "DAILY STATUS · YESTERDAY"
        modeTone = "bg-amber-600 text-white border-amber-500"
        periodLabel = `Yesterday (${prettyDate(ymd(yd))})`
      } else if (dateFilter === "this_week") {
        modeBadge = "WEEKLY STATUS"
        modeTone = "bg-indigo-600 text-white border-indigo-500"
        periodLabel = activeRange ? `This Week (${prettyDate(activeRange.from)} – ${prettyDate(activeRange.to)})` : "This Week"
      } else if (dateFilter === "this_month" || dateFilter === "last_month") {
        modeBadge = "MONTHLY STATUS"
        modeTone = "bg-blue-600 text-white border-blue-500"
        periodLabel = `${monthFilter} ${yearFilter}`
      } else if (dateFilter === "this_quarter" || dateFilter === "last_quarter") {
        modeBadge = "QUARTERLY STATUS"
        modeTone = "bg-violet-600 text-white border-violet-500"
        periodLabel = dateFilter === "this_quarter" ? `This Quarter (${yearFilter})` : `Last Quarter`
      } else if (dateFilter === "this_year" || dateFilter === "last_year") {
        modeBadge = "YEARLY STATUS"
        modeTone = "bg-purple-600 text-white border-purple-500"
        periodLabel = `Year ${yearFilter}`
      } else if (dateFilter === "custom") {
        if (customFromDate && customToDate) {
          isDaily = customFromDate === customToDate
          modeBadge = isDaily ? "DAILY STATUS · CUSTOM DATE" : "CUSTOM RANGE STATUS"
          modeTone = isDaily ? "bg-emerald-600 text-white border-emerald-500" : "bg-indigo-600 text-white border-indigo-500"
          periodLabel = isDaily ? prettyDate(customFromDate) : `${prettyDate(customFromDate)} – ${prettyDate(customToDate)}`
        } else {
          modeBadge = "CUSTOM RANGE"
          periodLabel = "Select Start & End Date"
        }
      }
    } else {
      if (monthFilter !== "all" && yearFilter !== "all") {
        modeBadge = "MONTHLY STATUS"
        modeTone = "bg-blue-600 text-white border-blue-500"
        periodLabel = `${monthFilter.charAt(0) + monthFilter.slice(1).toLowerCase()} ${yearFilter}`
      } else if (monthFilter === "all" && yearFilter !== "all") {
        modeBadge = "YEARLY STATUS"
        modeTone = "bg-purple-600 text-white border-purple-500"
        periodLabel = `Full Year ${yearFilter}`
      } else if (monthFilter !== "all") {
        modeBadge = "MONTH ACROSS YEARS"
        modeTone = "bg-blue-600 text-white border-blue-500"
        periodLabel = `${monthFilter} (All Years)`
      }
    }

    const activeDays = filteredDateGroups.length
    const activeEmployees = new Set(
      filteredData
        .filter(hasRowActivity)
        .map(r => getBaseEmployeeName(r.empName))
    ).size
    const callersWithCalls = new Set(
      filteredData.filter(r => r.actualCalls > 0).map(r => getBaseEmployeeName(r.empName))
    ).size

    // Period-over-period reference (scoped to same company / employee / search!)
    let prevLabel: string | null = null
    let prevActual: number | null = null
    const matchesScope = (co: string, emp: string) => {
      const mc = companyFilter === "all" || co === companyFilter
      const me = matchesEmployeeSelection(emp, employeeFilter)
      const ms = searchQuery === "" ||
        emp.toLowerCase().includes(searchQuery.toLowerCase()) ||
        co.toLowerCase().includes(searchQuery.toLowerCase())
      return mc && me && ms
    }

    if (dateFilter === "today" || dateFilter === "yesterday" || (dateFilter === "custom" && customFromDate && customFromDate === customToDate)) {
      const targetStr = dateFilter === "today"
        ? ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))
        : dateFilter === "yesterday"
          ? ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 2))
          : (() => {
              const [y, m, d] = customFromDate.split("-").map(Number)
              return ymd(new Date(y, m - 1, d - 1))
            })()
      const prevGroup = dateGroups.find(g => g.date === targetStr)
      if (prevGroup) {
        prevActual = prevGroup.employees
          .filter(e => matchesScope(e.company, e.empName))
          .reduce((s, e) => s + e.actualCalls, 0)
        prevLabel = dateFilter === "today" ? "vs Yesterday" : `vs ${prevGroup.displayDate}`
      }
    } else if (monthFilter !== "all" && yearFilter !== "all" && !activeRange) {
      const idx = MONTH_ORDER.indexOf(monthFilter)
      const prevMonth = idx > 0 ? MONTH_ORDER[idx - 1] : MONTH_ORDER[11]
      const prevYear = idx > 0 ? yearFilter : String(Number(yearFilter) - 1)
      const prevRows = callsData.filter(r => r.month === prevMonth && r.year === prevYear && matchesScope(r.company, r.empName))
      if (prevRows.length > 0) {
        prevActual = prevRows.reduce((s, r) => s + (r.actualCalls || 0), 0)
        prevLabel = `vs ${prevMonth.slice(0, 3)} ${prevYear}`
      }
    }

    const prevDeltaPct = prevActual !== null && prevActual > 0
      ? ((grandTotal.actualCalls - prevActual) / prevActual) * 100
      : null

    const empMatchedCompanies = employeeFilter !== "all"
      ? Array.from(
          new Set(
            callsData
              .filter(r => matchesEmployeeSelection(r.empName, employeeFilter) && r.company)
              .map(r => formatCompanyDisplay(r.company))
          )
        )
      : []

    const resolvedCompanyLabel = companyFilter !== "all"
      ? formatCompanyDisplay(companyFilter)
      : empMatchedCompanies.length > 0
        ? empMatchedCompanies.join(" + ")
        : "All Companies"

    return {
      modeBadge,
      modeTone,
      periodLabel,
      isDaily: isDaily || activeDays === 1,
      activeDays,
      activeEmployees,
      callersWithCalls,
      companyLabel: resolvedCompanyLabel,
      employeeLabel: employeeFilter === "all" ? "All Employees" : employeeFilter,
      prevLabel,
      prevActual,
      prevDeltaPct,
    }
  }, [
    filterMode, dateFilter, customFromDate, customToDate, activeRange,
    monthFilter, yearFilter, companyFilter, employeeFilter, searchQuery,
    filteredDateGroups, filteredData, dateGroups, callsData, grandTotal.actualCalls,
  ])

  /* ─── selected employee global availability (for helpful empty states) ───── */
  const selectedEmployeeAvailability = useMemo(() => {
    if (employeeFilter === "all") return null
    const now = new Date()
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`
    let totalDays = 0
    let hasToday = false
    let latestDisplayDate: string | null = null
    for (const g of dateGroups) {
      const hasEmp = g.employees.some(e => matchesEmployeeSelection(e.empName, employeeFilter) && hasRowActivity(e))
      if (hasEmp) {
        totalDays += 1
        latestDisplayDate = g.displayDate
        if (g.date === todayStr) hasToday = true
      }
    }
    return { totalDays, hasToday, latestDisplayDate }
  }, [employeeFilter, dateGroups])

  /* ─── pagination ─────────────────────────────────────────────────────────── */
  const totalPages = Math.ceil(sortedData.length / itemsPerPage)
  const resultsRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    // Scroll only when a filter really changed: not on mount (or its StrictMode re-run), and not for the first auto-selection.
    const key = [dateFilter, monthFilter, yearFilter, employeeFilter, companyFilter].join("|")
    const previous = scrollKey.current
    scrollKey.current = key
    if (!previous || previous === key) return
    if (skipNextScroll.current) { skipNextScroll.current = false; return }
    resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })
  }, [dateFilter, monthFilter, yearFilter, employeeFilter, companyFilter])

  const paginatedData = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage
    return sortedData.slice(start, start + itemsPerPage)
  }, [sortedData, currentPage, itemsPerPage])

  /* ─── helpers ────────────────────────────────────────────────────────────── */
  const formatNumber = (v: number | undefined | null) =>
    !v || isNaN(v) ? "0" : Math.round(v).toLocaleString("en-IN", { maximumFractionDigits: 0 })
  const formatPct = (v: number | undefined | null) =>
    !v || isNaN(v) ? "0.0" : v.toFixed(1)
  const splitPct = (part: number, total: number, decimals = 0) =>
    total > 0 ? `${((part / total) * 100).toFixed(decimals)}%` : decimals > 0 ? "0.0%" : "0%"

  const GT_CELL: React.CSSProperties = { backgroundColor: '#0f172a' }
  const GT_STICKY_NAME: React.CSSProperties = { ...GT_CELL, left: `${NAME_L}px`, boxShadow: SHADOW_R }

  const handleSort = (col: SortKey) => {
    if (sortBy === col) setSortOrder(sortOrder === "asc" ? "desc" : "asc")
    else { setSortBy(col); setSortOrder("asc") }
  }
  const SortIcon = ({ col }: { col: SortKey }) =>
    sortBy !== col
      ? <ChevronsUpDown className="ml-1 h-3 w-3 text-slate-400" />
      : sortOrder === "asc"
        ? <ChevronUp className="ml-1 h-3 w-3 text-white" />
        : <ChevronDown className="ml-1 h-3 w-3 text-white" />

  /* ─── Excel download ─────────────────────────────────────────────────────── */
  const handleExcelDownload = async () => {
    const ExcelJS = (await import("exceljs")).default
    const { saveAs } = await import("file-saver")

    const companyLabel = companyFilter === "all" ? "All Companies" : companyFilter
    const monthLabel = monthFilter === "all" ? "All Months" : monthFilter
    const yearLabel = yearFilter === "all" ? "All Years" : yearFilter
    const empLabel = employeeFilter === "all" ? "All Employees" : employeeFilter

    const wb = new ExcelJS.Workbook()
    wb.creator = "Kairali CRM"; wb.created = new Date()
    const ws = wb.addWorksheet(
      companyFilter === "all" ? "All Companies" : companyFilter.slice(0, 31),
      { pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1 } }
    )
    ws.columns = [
      { width: 6 }, { width: 22 }, { width: 12 }, { width: 12 }, { width: 7 },
      { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 12 }, { width: 14 }, { width: 14 },
    ]

    const titleFill: any = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E3A5F" } }
    const infoFill: any = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E293B" } }
    const headerFill: any = { type: "pattern", pattern: "solid", fgColor: { argb: "FF334155" } }
    const greenFill: any = { type: "pattern", pattern: "solid", fgColor: { argb: "FFD1FAE5" } }
    const redFill: any = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFEE2E2" } }
    const altFill: any = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } }
    const thin: any = { style: "thin", color: { argb: "FFE2E8F0" } }
    const borders = { top: thin, left: thin, bottom: thin, right: thin }

    ws.mergeCells("A1:M1")
    const titleRow = ws.getRow(1); titleRow.height = 28
    const titleCell = ws.getCell("A1")
    titleCell.value = "📞  Calls Performance Report"
    titleCell.font = { bold: true, size: 14, color: { argb: "FFFFFFFF" }, name: "Arial" }
    titleCell.fill = titleFill
    titleCell.alignment = { vertical: "middle", horizontal: "center" }

    ws.mergeCells("A2:M2")
    const infoRow = ws.getRow(2); infoRow.height = 20
    const infoCell = ws.getCell("A2")
    infoCell.value = `Company: ${companyLabel}  |  Month: ${monthLabel}  |  Year: ${yearLabel}  |  Employee: ${empLabel}  |  Records: ${sortedData.length}  |  Generated: ${format(new Date(), "dd MMM yyyy, hh:mm a")}`
    infoCell.font = { size: 10, color: { argb: "FFE2E8F0" }, name: "Arial" }
    infoCell.fill = infoFill
    infoCell.alignment = { vertical: "middle", horizontal: "center" }

    ws.getRow(3).height = 6

    const headers = ["Rank", "Employee Name", "Company", "Month", "Year",
      "Planned Calls", "Actual Calls", "Dialer Calls", "AppSheet Calls", "Variance", "Variance %", "NBD Clients", "CRR Clients"]
    const hRow = ws.getRow(4); hRow.height = 22
    headers.forEach((h, i) => {
      const cell = hRow.getCell(i + 1)
      cell.value = h
      cell.font = { bold: true, size: 10, color: { argb: "FFFFFFFF" }, name: "Arial" }
      cell.fill = headerFill
      cell.alignment = { vertical: "middle", horizontal: i < 2 ? "left" : "center" }
      cell.border = borders
    })

    sortedData.forEach((item, idx) => {
      const r = ws.getRow(5 + idx); r.height = 18
      const isAlt = idx % 2 === 1
      const values = [
        item.rank, item.empName, item.company, item.month, item.year,
        item.plannedCalls || 0,
        item.actualCalls || 0,
        item.dialerCalls || 0,
        item.appsheetCalls || 0,
        item.varianceCalls || 0,
        item.variancePercent || 0,
        item.newClientsActual || 0,
        item.oldClientsActual || 0,
      ]
      values.forEach((val, ci) => {
        const cell = r.getCell(ci + 1)
        cell.value = val
        cell.font = { size: 10, name: "Arial" }
        cell.border = borders
        cell.alignment = { vertical: "middle", horizontal: ci < 2 ? "left" : "center" }
        const colNum = ci + 1
        if (colNum === 11) {       // Variance %
          const v = Number(val)
          cell.font = { size: 10, name: "Arial", bold: true, color: { argb: v >= 0 ? "FF166534" : "FF991B1B" } }
          cell.fill = v >= 0 ? greenFill : redFill
          cell.numFmt = '0.00"%"'
        } else if (colNum === 10) { // Variance calls
          const v = Number(val)
          cell.font = { size: 10, name: "Arial", bold: true, color: { argb: v >= 0 ? "FF166534" : "FF991B1B" } }
          cell.fill = v >= 0 ? greenFill : redFill
        } else {
          cell.fill = isAlt ? altFill : { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFFFFF" } }
        }
      })
    })

    const buf = await wb.xlsx.writeBuffer()
    saveAs(
      new Blob([buf], { type: "application/octet-stream" }),
      `Calls_${companyLabel}_${monthLabel}_${yearLabel}_${format(new Date(), "yyyy-MM-dd")}.xlsx`
    )
  }

  /* ─── print ──────────────────────────────────────────────────────────────── */
  const handleTablePrint = () => {
    const companyLabel = companyFilter === "all" ? "All Companies" : companyFilter
    const monthLabel = monthFilter === "all" ? "All Months" : monthFilter
    const yearLabel = yearFilter === "all" ? "All Years" : yearFilter
    const employeeLabel = employeeFilter === "all" ? "All Employees" : employeeFilter

    const rows = sortedData.map(item => `
      <tr>
        <td>${item.rank}</td><td>${item.empName}</td><td>${item.company}</td>
        <td>${item.month}</td><td>${item.year}</td>
        <td>${item.plannedCalls || 0}</td>
        <td><strong>${item.actualCalls || 0}</strong><br/><span style="font-size:8.5px;color:#4338ca">Dialer: ${item.dialerCalls || 0}</span> · <span style="font-size:8.5px;color:#0e7490">AppSheet: ${item.appsheetCalls || 0}</span></td>
        <td style="color:${(item.varianceCalls || 0) >= 0 ? '#166534' : '#991b1b'}">${item.varianceCalls || 0}</td>
        <td style="color:${(item.variancePercent || 0) >= 0 ? '#166534' : '#991b1b'}">${(item.variancePercent || 0).toFixed(1)}%</td>
        <td>${item.newClientsActual || 0}</td>
        <td>${item.oldClientsActual || 0}</td>
      </tr>`).join("")

    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"/>
<title>Calls Report – ${companyLabel}</title>
<style>*{margin:0;padding:0;box-sizing:border-box}body{font-family:Arial,sans-serif;font-size:11px;color:#1e293b}.header{margin-bottom:12px;border-bottom:2px solid #1e293b;padding-bottom:8px}.title{font-size:18px;font-weight:bold;color:#1e293b}.company-badge{display:inline-block;margin-top:4px;background:#1e3a5f;color:white;padding:3px 12px;border-radius:4px;font-size:13px;font-weight:bold}.meta-row{margin-top:6px;font-size:10px;color:#475569}.meta-row span{margin-right:16px}.label{font-weight:600;color:#334155}table{width:100%;border-collapse:collapse;margin-top:8px}th{background:#1e293b;color:white;padding:6px 7px;text-align:left;font-size:9.5px;white-space:nowrap}td{padding:5px 7px;border-bottom:1px solid #e2e8f0;font-size:9.5px}tr:nth-child(even) td{background:#f8fafc}@page{margin:12mm 10mm;size:A4 landscape}</style>
</head><body>
<div class="header">
  <div class="title">Calls Performance Report</div>
  <div class="company-badge">🏢 ${companyLabel}</div>
  <div class="meta-row">
    <span><span class="label">Month:</span> ${monthLabel}</span>
    <span><span class="label">Year:</span> ${yearLabel}</span>
    <span><span class="label">Employee:</span> ${employeeLabel}</span>
    <span><span class="label">Records:</span> ${sortedData.length}</span>
    <span><span class="label">Printed:</span> ${format(new Date(), "dd MMM yyyy, hh:mm a")}</span>
  </div>
</div>
<table><thead><tr>
  <th>Rank</th><th>Employee Name</th><th>Company</th><th>Month</th><th>Year</th>
  <th>Planned Calls</th><th>Actual Calls</th><th>Variance</th><th>Variance %</th>
  <th>NBD Clients</th><th>CRR Clients</th>
</tr></thead><tbody>${rows}</tbody></table>
</body></html>`

    const win = window.open("", "_blank", "width=1200,height=800")
    if (!win) return
    win.document.write(html); win.document.close(); win.focus(); win.print(); win.close()
  }

  /* ════════════════════════════════════════════════════════════════════════════
     RENDER
  ════════════════════════════════════════════════════════════════════════════ */
  return (
    <div className="relative min-h-screen bg-gradient-to-br from-slate-50 via-blue-50 to-indigo-50 p-4 md:p-8">

      <div className="relative z-10">
        <div className="w-full space-y-8">

          {/* ── HERO HEADER WITH LIVE FILTER & DAILY STATUS ──────────────── */}
          <header className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-900 via-indigo-950 to-blue-950 text-white shadow-2xl border border-slate-800">
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_0%_0%,rgba(99,102,241,0.22),transparent_45%),radial-gradient(circle_at_100%_100%,rgba(14,165,233,0.16),transparent_45%)]" />
            <div className="relative px-5 py-6 md:px-7 md:py-7 space-y-5">
              {/* Top Row: Title + Quick Period Switcher + Refresh */}
              <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
                <div className="flex items-start sm:items-center gap-3.5">
                  <div className="p-3 bg-white/10 backdrop-blur-sm rounded-xl border border-white/15 shrink-0">
                    <Phone className="w-7 h-7 md:w-8 md:h-8 text-sky-300" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <h1 className="text-xl sm:text-2xl md:text-3xl font-extrabold tracking-tight">Calls Performance Dashboard</h1>
                      <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold uppercase tracking-wider border shadow-sm ${filterScopeInfo.modeTone}`}>
                        <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                        {filterScopeInfo.modeBadge}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs sm:text-sm text-slate-200">
                      <span className="inline-flex items-center gap-1 font-semibold text-white">
                        <Calendar className="w-3.5 h-3.5 text-sky-300" />
                        {filterScopeInfo.periodLabel}
                      </span>
                      <span className="text-white/30">|</span>
                      <span className="inline-flex items-center gap-1 font-semibold text-cyan-200">
                        <Building2 className="w-3.5 h-3.5 text-cyan-300" />
                        {filterScopeInfo.companyLabel}
                      </span>
                      <span className="text-white/30">|</span>
                      <span className="inline-flex items-center gap-1 text-slate-200">
                        <Users className="w-3.5 h-3.5 text-indigo-300" />
                        {filterScopeInfo.employeeLabel}
                      </span>
                      {!loading && (
                        <>
                          <span className="text-white/30">|</span>
                          <span className="text-xs font-semibold text-emerald-300">
                            {filterScopeInfo.activeDays} {filterScopeInfo.activeDays === 1 ? "Active Day" : "Active Days"} · {filterScopeInfo.callersWithCalls} Active Callers
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Quick 1-Click Period Presets + Live Sync Status */}
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex flex-wrap items-center gap-1 bg-white/10 backdrop-blur-sm p-1 rounded-xl border border-white/15">
                    {[
                      { id: "today", label: "Today" },
                      { id: "yesterday", label: "Yesterday" },
                      { id: "this_week", label: "This Week" },
                      { id: "this_month", label: "This Month" },
                      { id: "last_month", label: "Last Month" },
                    ].map(preset => {
                      const active = filterMode === "dateRange" && dateFilter === preset.id
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => { handleDateFilterChange(preset.id); setCurrentPage(1) }}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                            active
                              ? "bg-sky-500 text-white shadow-sm"
                              : "text-slate-200 hover:bg-white/10 hover:text-white"
                          }`}
                        >
                          {preset.label}
                        </button>
                      )
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={() => refetch()}
                    disabled={refreshing}
                    title="Refresh live SQL data"
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-xs font-bold text-white transition-all disabled:opacity-60"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin text-sky-300" : "text-sky-300"}`} />
                    <span>{refreshing ? "Syncing…" : lastUpdated ? format(lastUpdated, "hh:mm a") : "Refresh"}</span>
                  </button>
                </div>
              </div>

              {/* Header Inline Live KPI Status Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
                {/* 1. Filter Target Status */}
                <div className="rounded-xl bg-white/10 backdrop-blur-sm border border-white/15 px-4 py-3 flex flex-col justify-between">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                      {filterScopeInfo.isDaily ? "Daily Target Status" : "Filtered Target Status"}
                    </span>
                    <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                      grandTotal.plannedCalls === 0
                        ? "bg-slate-500/30 text-slate-200 border border-slate-400/30"
                        : grandTotal.varianceCalls >= 0
                          ? "bg-emerald-500/25 text-emerald-200 border border-emerald-400/40"
                          : "bg-amber-500/25 text-amber-200 border border-amber-400/40"
                    }`}>
                      {grandTotal.plannedCalls === 0
                        ? "NO TARGET SET"
                        : grandTotal.varianceCalls >= 0
                          ? "TARGET MET"
                          : "BELOW TARGET"}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-baseline justify-between gap-2 tabular-nums">
                    <span className="text-xl sm:text-2xl font-black text-white">
                      {grandTotal.plannedCalls > 0 ? `${formatPct(grandTotal.achievementPercent)}%` : `${formatNumber(grandTotal.actualCalls)} calls`}
                    </span>
                    <span className={`text-xs font-bold ${grandTotal.varianceCalls >= 0 ? "text-emerald-300" : "text-rose-300"}`}>
                      {grandTotal.plannedCalls > 0
                        ? `${grandTotal.varianceCalls >= 0 ? "+" : ""}${formatNumber(grandTotal.varianceCalls)} gap`
                        : "Target: 0"}
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 w-full rounded-full bg-white/15 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${grandTotal.varianceCalls >= 0 ? "bg-emerald-400" : "bg-sky-400"}`}
                      style={{ width: `${grandTotal.plannedCalls > 0 ? Math.min(100, Math.max(4, grandTotal.achievementPercent)) : (grandTotal.actualCalls > 0 ? 100 : 0)}%` }}
                    />
                  </div>
                </div>

                {/* 2. Total Calls + Channel Split */}
                <div className="rounded-xl bg-white/10 backdrop-blur-sm border border-white/15 px-4 py-3 flex flex-col justify-between tabular-nums">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                      {filterScopeInfo.isDaily ? "Today's Calls Done" : "Filtered Calls Done"}
                    </span>
                    {filterScopeInfo.prevDeltaPct !== null && (
                      <span className={`inline-flex items-center gap-0.5 text-[10px] font-extrabold px-1.5 py-0.5 rounded ${
                        filterScopeInfo.prevDeltaPct >= 0 ? "bg-emerald-500/25 text-emerald-200" : "bg-rose-500/25 text-rose-200"
                      }`}>
                        {filterScopeInfo.prevDeltaPct >= 0 ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                        {filterScopeInfo.prevDeltaPct >= 0 ? "+" : ""}{filterScopeInfo.prevDeltaPct.toFixed(1)}%
                      </span>
                    )}
                  </div>
                  <div className="mt-1 flex items-baseline justify-between gap-2">
                    <span className="text-xl sm:text-2xl font-black text-emerald-300">{formatNumber(grandTotal.actualCalls)}</span>
                    <span className="text-xs text-slate-300 font-semibold">
                      Target: <strong className="text-white">{formatNumber(grandTotal.plannedCalls)}</strong>
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-200 border-t border-white/10 pt-1">
                    <span>Dialer: <strong className="text-indigo-200">{formatNumber(grandTotal.dialerCalls)} ({splitPct(grandTotal.dialerCalls, grandTotal.actualCalls)})</strong></span>
                    <span>AppSheet: <strong className="text-cyan-200">{formatNumber(grandTotal.appsheetCalls)} ({splitPct(grandTotal.appsheetCalls, grandTotal.actualCalls)})</strong></span>
                  </div>
                </div>

                {/* 3. Dialer Active Work & Session Window */}
                <div className="rounded-xl bg-white/10 backdrop-blur-sm border border-white/15 px-4 py-3 flex flex-col justify-between tabular-nums">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300">Dialer Active Work</span>
                    <span className="text-[10px] font-bold text-teal-200 bg-teal-500/20 border border-teal-400/30 px-2 py-0.5 rounded-full">
                      {dateGrandTotal.sessions} {dateGrandTotal.sessions === 1 ? "Session" : "Sessions"}
                    </span>
                  </div>
                  <div className="mt-1 flex items-baseline justify-between gap-2">
                    <span className="text-xl sm:text-2xl font-black text-amber-300">{formatWorkDuration(dateGrandTotal.activeSec)}</span>
                    <span className="text-xs text-slate-300 font-semibold">
                      {dateGrandTotal.sessions > 0
                        ? `Avg ${formatWorkDuration(dateGrandTotal.activeSec / dateGrandTotal.sessions)}/sess`
                        : "No Dialer login"}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-200 border-t border-white/10 pt-1">
                    <span>1st: <strong className="text-white">{(filterScopeInfo.isDaily ? dateGrandTotal.earliestFirstLogin : dateGrandTotal.avgFirstLogin) ?? "—"}</strong></span>
                    <span>Last: <strong className="text-white">{(filterScopeInfo.isDaily ? dateGrandTotal.latestLastLogin : dateGrandTotal.avgLastLogin) ?? "—"}</strong></span>
                  </div>
                </div>

                {/* 4. Daily Pace & Client Mix */}
                <div className="rounded-xl bg-white/10 backdrop-blur-sm border border-white/15 px-4 py-3 flex flex-col justify-between tabular-nums">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                      {filterScopeInfo.isDaily ? "Single-Day Snapshot" : "Daily Run-Rate"}
                    </span>
                    <span className="text-[10px] font-bold text-sky-200">
                      {filterScopeInfo.activeDays} {filterScopeInfo.activeDays === 1 ? "Day" : "Days"}
                    </span>
                  </div>
                  <div className="mt-1 flex items-baseline justify-between gap-2">
                    <span className="text-xl sm:text-2xl font-black text-sky-200">
                      {filterScopeInfo.activeDays > 0
                        ? `${formatNumber(grandTotal.actualCalls / filterScopeInfo.activeDays)}/day`
                        : "0/day"}
                    </span>
                    <span className="text-xs text-slate-300 font-semibold">
                      Plan: {filterScopeInfo.activeDays > 0 ? `${formatNumber(grandTotal.plannedCalls / filterScopeInfo.activeDays)}/d` : "0/d"}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-200 border-t border-white/10 pt-1">
                    <span>NBD: <strong className="text-violet-200">{formatNumber(grandTotal.newClientsActual)}</strong></span>
                    <span>CRR: <strong className="text-amber-200">{formatNumber(grandTotal.oldClientsActual)}</strong></span>
                  </div>
                </div>
              </div>
            </div>
          </header>

          {/* ── LOAD FAILURE PANEL ─────────────────────────────────────────── */}
          {loadFailed && (
            <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 shadow-[0_8px_24px_rgba(15,23,42,0.08)] px-4 sm:px-6 py-5">
              <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                <div className="w-10 h-10 rounded-xl bg-red-100 border border-red-200 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5 text-red-600" />
                </div>
                <div className="flex-1">
                  <h3 className="text-sm sm:text-base font-semibold text-red-800 leading-tight">{callsData.length > 0 ? "Could not refresh calls report data" : "Could not load calls report data"}</h3>
                  <p className="text-xs sm:text-sm text-red-700/90 mt-1 break-words">{error}</p>
                  <p className="text-xs text-red-700/70 mt-1">{callsData.length > 0 ? "Showing the last data that loaded." : "Metrics and tables below may be empty or out of date."}</p>
                </div>
                <button
                  type="button"
                  onClick={() => refetch()}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold text-white bg-red-600 border border-red-600 shadow-sm hover:bg-red-700 active:scale-[0.98] transition-all duration-200"
                >
                  <RefreshCw className="w-4 h-4" />Retry
                </button>
              </div>
            </div>
          )}

          {/* ── FILTERS ────────────────────────────────────────────────────── */}
          <div className="rounded-2xl border border-slate-200 bg-white shadow-[0_8px_24px_rgba(15,23,42,0.08)] overflow-hidden">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 px-4 sm:px-6 py-4 sm:py-5 bg-gradient-to-r from-slate-50 via-slate-100 to-slate-50 border-b border-slate-200">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 flex items-center justify-center shadow-md">
                  <Filter className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-semibold text-slate-800 leading-tight">Filters & Search</h3>
                  <p className="text-xs text-slate-500">Narrow down results quickly</p>
                </div>
              </div>
              <button
                onClick={() => {
                  const now = new Date()
                  userChangedPeriod.current = true
                  setSearchQuery(""); setDateFilter("all"); setCustomFromDate(""); setCustomToDate("")
                  setMonthFilter(MONTH_ORDER[now.getMonth()]); setYearFilter(now.getFullYear().toString())
                  setFilterMode("monthYear"); setEmployeeFilter("all"); setCompanyFilter("all")
                  setSortBy("rank"); setSortOrder("asc"); setView("table"); setCurrentPage(1)
                }}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold text-slate-700 bg-white border border-slate-300 shadow-sm hover:bg-slate-100 hover:border-slate-400 active:scale-[0.98] transition-all duration-200"
              >
                Clear Filters
              </button>
            </div>

            <div className="px-4 sm:px-5 py-5">
              <form onSubmit={e => e.preventDefault()} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6 gap-4">

                {/* Search */}
                <div className="order-2 sm:order-none">
                  <label className="text-xs text-slate-500 mb-1 block uppercase font-semibold tracking-wide">Search</label>
                  <div className="relative">
                    <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <Input placeholder="Employee or company" value={searchQuery} onChange={e => { setSearchQuery(e.target.value); setCurrentPage(1) }} className="pl-9 h-11 sm:h-10 w-full rounded-md border-gray-300" />
                  </div>
                </div>

                {/* Date Range */}
                <div className="order-3 sm:order-none">
                  <label className={`text-xs mb-1 block uppercase font-semibold tracking-wide ${filterMode === "monthYear" ? "text-slate-300" : "text-slate-500"}`}>Date Range</label>
                  <Select value={dateFilter} onValueChange={handleDateFilterChange}>
                    <SelectTrigger className={`h-11 sm:h-10 w-full rounded-md border-gray-300 transition-opacity ${filterMode === "monthYear" ? "opacity-40" : ""}`}><SelectValue placeholder="All Dates" /></SelectTrigger>
                    <SelectContent>
                      {[["all", "All Dates"], ["today", "Today"], ["yesterday", "Yesterday"], ["this_week", "This Week"], ["this_month", "This Month"], ["this_quarter", "This Quarter"], ["this_year", "This Year"], ["last_month", "Last Month"], ["last_quarter", "Last Quarter"], ["last_year", "Last Year"], ["custom", "Custom Range"]].map(([v, l]) =>
                        <SelectItem key={v} value={v}>{l}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>

                {/* Month */}
                <div className="order-4 sm:order-none">
                  <label className={`text-xs mb-1 block uppercase font-semibold tracking-wide ${filterMode === "dateRange" ? "text-slate-300" : "text-slate-500"}`}>Month</label>
                  <Select value={monthFilter} onValueChange={handleMonthFilterChange}>
                    <SelectTrigger className={`h-11 sm:h-10 w-full rounded-md border-gray-300 transition-opacity ${filterMode === "dateRange" ? "opacity-40" : ""}`}><SelectValue placeholder="All Months" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Months</SelectItem>
                      {MONTH_ORDER.map(m => <SelectItem key={m} value={m}>{m}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>

                {/* Year */}
                <div className="order-5 sm:order-none">
                  <label className={`text-xs mb-1 block uppercase font-semibold tracking-wide ${filterMode === "dateRange" ? "text-slate-300" : "text-slate-500"}`}>Year</label>
                  <Select value={yearFilter} onValueChange={handleYearFilterChange}>
                    <SelectTrigger className={`h-11 sm:h-10 w-full rounded-md border-gray-300 transition-opacity ${filterMode === "dateRange" ? "opacity-40" : ""}`}><SelectValue placeholder="All Years" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Years</SelectItem>
                      {availableYears.map(y => <SelectItem key={y} value={y}>{y}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>

                {/* Employee */}
                <div className="order-6 sm:order-none">
                  <label className="text-xs text-slate-500 mb-1 block uppercase font-semibold tracking-wide">Employee</label>
                  <Select value={employeeFilter} onValueChange={handleEmployeeFilterChange}>
                    <SelectTrigger className="h-11 sm:h-10 w-full rounded-md border-gray-300"><SelectValue placeholder="All employees" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Employees</SelectItem>
                      {availableEmployees.map(e => <SelectItem key={e.value} value={e.value}>{e.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>

                {/* Company */}
                <div className="order-1 sm:order-none">
                  <label className="text-xs text-slate-500 mb-1 block uppercase font-semibold tracking-wide">Company</label>
                  {/* Mobile pill buttons (hidden on sm+) */}
                  <div className="flex sm:hidden w-full rounded-lg overflow-hidden border border-slate-300">
                    {[{ value: "all", label: "ALL" }, { value: "KTAHV", label: "KTAHV" }, { value: "KAPPL", label: "KAPPL" }, { value: "VILLARAAG", label: "VILLA RAAG" }]
                      .map(({ value, label }, idx, arr) => (
                        <button key={value} type="button"
                          onClick={() => handleCompanyFilterChange(value)}
                          className={`flex-1 py-2.5 text-xs font-bold transition-all duration-200 active:scale-95 ${idx !== arr.length - 1 ? "border-r border-slate-300" : ""} ${companyFilter === value ? "bg-teal-600 text-white" : "bg-white text-teal-700 hover:bg-teal-50"}`}>
                          {label}
                        </button>
                      ))}
                  </div>
                  {/* Desktop dropdown (hidden on mobile) */}
                  <div className="hidden sm:block">
                    <Select value={companyFilter} onValueChange={handleCompanyFilterChange}>
                      <SelectTrigger className="h-11 sm:h-10 w-full rounded-md border-gray-300"><SelectValue placeholder="All companies" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">ALL</SelectItem>
                        <SelectItem value="KTAHV">KTAHV</SelectItem>
                        <SelectItem value="KAPPL">KAPPL</SelectItem>
                        <SelectItem value="VILLARAAG">VILLA RAAG</SelectItem>
                        {availableCompanies.filter(c => !["KTAHV", "KAPPL", "VILLARAAG"].includes(c)).map(c =>
                          <SelectItem key={c} value={c}>{c}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

              </form>

              {/* Custom date range pickers */}
              {filterMode === "dateRange" && dateFilter === "custom" && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 mt-1 border-t border-slate-200">
                  <div>
                    <label className="text-xs text-slate-500 mb-1 block uppercase font-semibold tracking-wide">Start Date</label>
                    <Input type="date" value={customFromDate} onChange={e => { userChangedPeriod.current = true; setCustomFromDate(e.target.value); setCurrentPage(1) }} className="h-11 w-full rounded-md border-gray-300" />
                  </div>
                  <div>
                    <label className="text-xs text-slate-500 mb-1 block uppercase font-semibold tracking-wide">End Date</label>
                    <Input type="date" value={customToDate} onChange={e => { userChangedPeriod.current = true; setCustomToDate(e.target.value); setCurrentPage(1) }} className="h-11 w-full rounded-md border-gray-300" />
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* ── FILTER-AWARE KPI CARDS ─────────────────────────────────────── */}
          <div className="mt-8">
            <div className="rounded-2xl border border-slate-200 bg-white shadow-[0_8px_24px_rgba(15,23,42,0.08)] overflow-hidden">
              {/* KPI Header with Clear Active Filter & Daily/Period Status */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 px-4 sm:px-6 py-4 bg-gradient-to-r from-slate-50 via-blue-50/40 to-slate-50 border-b border-slate-200">
                <div className="flex items-start sm:items-center gap-3">
                  <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 flex items-center justify-center shadow-md shrink-0">
                    <BarChart3 className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm sm:text-base font-bold text-slate-900 leading-tight">
                        {filterScopeInfo.isDaily ? "Daily Calls KPI Summary" : "Filtered Period KPI Summary"}
                      </h3>
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wider border ${filterScopeInfo.modeTone}`}>
                        {filterScopeInfo.modeBadge}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Showing <strong className="text-slate-900">{filterScopeInfo.periodLabel}</strong> ·{" "}
                      <strong className="text-teal-700">{filterScopeInfo.companyLabel}</strong> ·{" "}
                      <strong className="text-indigo-700">{filterScopeInfo.employeeLabel}</strong>
                      {!loading && (
                        <span>
                          {" "}({filterScopeInfo.activeDays} {filterScopeInfo.activeDays === 1 ? "day" : "days"}, {filterScopeInfo.activeEmployees} {filterScopeInfo.activeEmployees === 1 ? "employee" : "employees"})
                        </span>
                      )}
                    </p>
                  </div>
                </div>

                {/* Clear Status Verdict Badge */}
                {!loading && (
                  <div className="flex flex-wrap items-center gap-2">
                    {filterScopeInfo.prevLabel && filterScopeInfo.prevDeltaPct !== null && (
                      <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold border tabular-nums ${
                        filterScopeInfo.prevDeltaPct >= 0
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : "bg-rose-50 text-rose-700 border-rose-200"
                      }`}>
                        {filterScopeInfo.prevDeltaPct >= 0 ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
                        {filterScopeInfo.prevDeltaPct >= 0 ? "+" : ""}{filterScopeInfo.prevDeltaPct.toFixed(1)}% {filterScopeInfo.prevLabel}
                      </span>
                    )}
                    <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-extrabold border tabular-nums ${
                      grandTotal.plannedCalls === 0
                        ? "bg-slate-100 text-slate-700 border-slate-300"
                        : grandTotal.varianceCalls >= 0
                          ? "bg-emerald-100 text-emerald-800 border-emerald-300"
                          : "bg-amber-50 text-amber-800 border-amber-300"
                    }`}>
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {grandTotal.plannedCalls === 0
                        ? `${formatNumber(grandTotal.actualCalls)} Calls Logged (No Target Set)`
                        : grandTotal.varianceCalls >= 0
                          ? `Target Achieved · ${formatPct(grandTotal.achievementPercent)}% (+${formatNumber(grandTotal.varianceCalls)} calls)`
                          : `${formatPct(grandTotal.achievementPercent)}% of Target · Shortfall ${formatNumber(Math.abs(grandTotal.varianceCalls))} calls`}
                    </span>
                  </div>
                )}
              </div>

              <div className="px-4 sm:px-5 py-5">
                {loading ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6 gap-3 md:gap-4" aria-busy="true" aria-label="Loading key performance indicators">
                    {Array.from({ length: 6 }).map((_, i) => <div key={i} className="min-h-[195px] rounded-2xl border border-slate-200 bg-slate-100/70 animate-pulse" />)}
                  </div>
                ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6 gap-3 md:gap-4">

                  {/* 1. Planned Calls */}
                  <div className="relative min-h-[195px] rounded-2xl border border-blue-200 bg-gradient-to-br from-white via-blue-50/70 to-blue-100/60 shadow-sm hover:shadow-lg transition-all duration-300">
                    <div className="flex h-full flex-col justify-between p-4 sm:p-5 tabular-nums">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-xs font-extrabold uppercase tracking-wider text-blue-800">Planned Calls</p>
                          <p className="text-[11px] font-medium text-slate-500 mt-0.5">
                            {filterScopeInfo.isDaily ? "Daily Target" : `Target · ${filterScopeInfo.activeDays} Days`}
                          </p>
                        </div>
                        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-200/70 shrink-0"><Target className="h-4 w-4 text-blue-700" /></div>
                      </div>
                      <div className="my-2">
                        <p className="text-2xl xl:text-[26px] font-black text-slate-900 leading-none">{formatNumber(grandTotal.plannedCalls)}</p>
                        <p className="text-[11px] font-semibold text-blue-700 mt-1.5">
                          {filterScopeInfo.isDaily
                            ? `${filterScopeInfo.activeEmployees} scheduled employees`
                            : filterScopeInfo.activeDays > 0
                              ? `Avg ${formatNumber(grandTotal.plannedCalls / filterScopeInfo.activeDays)} / day`
                              : "No active days"}
                        </p>
                      </div>
                      <div className="pt-2 border-t border-blue-200/70 space-y-0.5 text-[11px]">
                        {grandTotal.plannedCalls > 0 && grandTotal.newClientsPlanned === 0 && grandTotal.oldClientsPlanned === 0 ? (
                          <div className="text-[10.5px] font-semibold text-blue-700 leading-snug">
                            Default daily target active (auto-replaces when synced)
                          </div>
                        ) : (
                          <>
                            <div className="flex items-center justify-between">
                              <span className="font-semibold text-slate-600">NBD Target:</span>
                              <span className="font-bold text-slate-800">{formatNumber(grandTotal.newClientsPlanned)}</span>
                            </div>
                            <div className="flex items-center justify-between">
                              <span className="font-semibold text-slate-600">CRR Target:</span>
                              <span className="font-bold text-slate-800">{formatNumber(grandTotal.oldClientsPlanned)}</span>
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* 2. Actual Calls (Dialer + AppSheet) */}
                  <div className="relative min-h-[195px] rounded-2xl border border-emerald-200 bg-gradient-to-br from-white via-emerald-50/70 to-emerald-100/60 shadow-sm hover:shadow-lg transition-all duration-300">
                    <div className="flex h-full flex-col justify-between p-4 sm:p-5 tabular-nums">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-xs font-extrabold uppercase tracking-wider text-emerald-800">Actual Calls</p>
                          <p className="text-[11px] font-medium text-slate-500 mt-0.5">Dialer + AppSheet</p>
                        </div>
                        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-200/70 shrink-0"><Activity className="h-4 w-4 text-emerald-700" /></div>
                      </div>
                      <div className="my-2">
                        <div className="flex items-baseline gap-2 flex-wrap">
                          <p className="text-2xl xl:text-[26px] font-black text-emerald-800 leading-none">{formatNumber(grandTotal.actualCalls)}</p>
                          {grandTotal.plannedCalls > 0 && (
                            <span className="text-[11px] font-extrabold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-200">
                              {formatPct(grandTotal.achievementPercent)}%
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] font-semibold text-slate-600 mt-1.5">
                          {filterScopeInfo.isDaily
                            ? `${filterScopeInfo.callersWithCalls} active callers on this day`
                            : filterScopeInfo.activeDays > 0
                              ? `Avg ${formatNumber(grandTotal.actualCalls / filterScopeInfo.activeDays)} calls / day`
                              : "No calls recorded"}
                        </p>
                      </div>
                      <div className="pt-2 border-t border-emerald-200/80 space-y-0.5 text-[11px]">
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-semibold text-indigo-700">Dialer:</span>
                          <span className="font-bold text-indigo-900">{formatNumber(grandTotal.dialerCalls)} ({splitPct(grandTotal.dialerCalls, grandTotal.actualCalls, 1)})</span>
                        </div>
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-semibold text-cyan-700">AppSheet:</span>
                          <span className="font-bold text-cyan-900">{formatNumber(grandTotal.appsheetCalls)} ({splitPct(grandTotal.appsheetCalls, grandTotal.actualCalls, 1)})</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* 3. Target Variance & Achievement */}
                  <div className={`relative min-h-[195px] rounded-2xl border shadow-sm hover:shadow-lg transition-all duration-300 ${grandTotal.varianceCalls >= 0 ? "border-green-200 bg-gradient-to-br from-white via-green-50/70 to-green-100/60" : "border-rose-200 bg-gradient-to-br from-white via-rose-50/70 to-rose-100/60"}`}>
                    <div className="flex h-full flex-col justify-between p-4 sm:p-5 tabular-nums">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className={`text-xs font-extrabold uppercase tracking-wider ${grandTotal.varianceCalls >= 0 ? "text-green-800" : "text-rose-800"}`}>Target Gap</p>
                          <p className="text-[11px] font-medium text-slate-500 mt-0.5">
                            {grandTotal.varianceCalls >= 0 ? "Surplus Above Target" : "Shortfall vs Target"}
                          </p>
                        </div>
                        <div className={`flex h-9 w-9 items-center justify-center rounded-xl shrink-0 ${grandTotal.varianceCalls >= 0 ? "bg-green-200/70" : "bg-rose-200/70"}`}>
                          <Award className={`h-4 w-4 ${grandTotal.varianceCalls >= 0 ? "text-green-700" : "text-rose-700"}`} />
                        </div>
                      </div>
                      <div className="my-2">
                        <p className={`text-2xl xl:text-[26px] font-black leading-none ${grandTotal.varianceCalls >= 0 ? "text-green-700" : "text-rose-700"}`}>
                          {grandTotal.varianceCalls > 0 ? "+" : ""}{formatNumber(grandTotal.varianceCalls)}
                        </p>
                        <div className="mt-2 h-1.5 w-full rounded-full bg-slate-200/80 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${grandTotal.varianceCalls >= 0 ? "bg-green-600" : "bg-rose-500"}`}
                            style={{ width: `${grandTotal.plannedCalls > 0 ? Math.min(100, Math.max(4, grandTotal.achievementPercent)) : 0}%` }}
                          />
                        </div>
                      </div>
                      <div className={`pt-2 border-t space-y-0.5 text-[11px] ${grandTotal.varianceCalls >= 0 ? "border-green-200/80" : "border-rose-200/80"}`}>
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-600">Variance %:</span>
                          <span className={`font-bold ${grandTotal.variancePercent >= 0 ? "text-green-700" : "text-rose-700"}`}>
                            {grandTotal.variancePercent >= 0 ? "+" : ""}{formatPct(grandTotal.variancePercent)}%
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-600">{filterScopeInfo.isDaily ? "Achieved:" : "Daily Avg Gap:"}</span>
                          <span className="font-bold text-slate-800">
                            {filterScopeInfo.isDaily
                              ? `${formatPct(grandTotal.achievementPercent)}%`
                              : filterScopeInfo.activeDays > 0
                                ? `${grandTotal.varianceCalls >= 0 ? "+" : ""}${formatNumber(grandTotal.varianceCalls / filterScopeInfo.activeDays)}/d`
                                : "—"}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* 4. Dialer Active Work Time & Login Window */}
                  <div className="relative min-h-[195px] rounded-2xl border border-teal-200 bg-gradient-to-br from-white via-teal-50/70 to-cyan-100/50 shadow-sm hover:shadow-lg transition-all duration-300">
                    <div className="flex h-full flex-col justify-between p-4 sm:p-5 tabular-nums">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-xs font-extrabold uppercase tracking-wider text-teal-800">Dialer Work Time</p>
                          <p className="text-[11px] font-medium text-slate-500 mt-0.5">Active Talk + Wait + Dispo</p>
                        </div>
                        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-200/70 shrink-0"><Clock className="h-4 w-4 text-teal-700" /></div>
                      </div>
                      <div className="my-2">
                        <p className="text-2xl xl:text-[26px] font-black text-teal-900 leading-none">{formatWorkDuration(dateGrandTotal.activeSec)}</p>
                        <p className="text-[11px] font-semibold text-teal-700 mt-1.5">
                          {dateGrandTotal.sessions > 0
                            ? `Avg ${formatWorkDuration(dateGrandTotal.activeSec / dateGrandTotal.sessions)} / session (${dateGrandTotal.sessions})`
                            : "No Dialer sessions in filter"}
                        </p>
                      </div>
                      <div className="pt-2 border-t border-teal-200/80 space-y-0.5 text-[11px]">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-emerald-700">{filterScopeInfo.isDaily ? "1st Login:" : "Avg 1st Login:"}</span>
                          <span className="font-bold text-slate-800">
                            {(filterScopeInfo.isDaily ? dateGrandTotal.earliestFirstLogin : dateGrandTotal.avgFirstLogin) ?? "—"}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-rose-700">{filterScopeInfo.isDaily ? "Last Login:" : "Avg Last Login:"}</span>
                          <span className="font-bold text-slate-800">
                            {(filterScopeInfo.isDaily ? dateGrandTotal.latestLastLogin : dateGrandTotal.avgLastLogin) ?? "—"}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* 5. NBD Clients */}
                  <div className="relative min-h-[195px] rounded-2xl border border-violet-200 bg-gradient-to-br from-white via-violet-50/70 to-violet-100/60 shadow-sm hover:shadow-lg transition-all duration-300">
                    <div className="flex h-full flex-col justify-between p-4 sm:p-5 tabular-nums">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-xs font-extrabold uppercase tracking-wider text-violet-800">NBD Clients</p>
                          <p className="text-[11px] font-medium text-slate-500 mt-0.5">New Client Calls</p>
                        </div>
                        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-200/70 shrink-0"><UserPlus className="h-4 w-4 text-violet-700" /></div>
                      </div>
                      <div className="my-2">
                        <p className="text-2xl xl:text-[26px] font-black text-violet-800 leading-none">{formatNumber(grandTotal.newClientsActual)}</p>
                        <p className="text-[11px] font-semibold text-violet-700 mt-1.5">
                          {splitPct(grandTotal.newClientsActual, grandTotal.actualCalls, 1)} of Actual Calls
                        </p>
                      </div>
                      <div className="pt-2 border-t border-violet-200/80 space-y-0.5 text-[11px]">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-600">Planned NBD:</span>
                          <span className="font-bold text-slate-800">{formatNumber(grandTotal.newClientsPlanned)}</span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-600">Daily Avg:</span>
                          <span className="font-bold text-slate-800">
                            {filterScopeInfo.activeDays > 0 ? `${formatNumber(grandTotal.newClientsActual / filterScopeInfo.activeDays)}/d` : "0/d"}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* 6. CRR Clients */}
                  <div className="relative min-h-[195px] rounded-2xl border border-amber-200 bg-gradient-to-br from-white via-amber-50/70 to-amber-100/50 shadow-sm hover:shadow-lg transition-all duration-300">
                    <div className="flex h-full flex-col justify-between p-4 sm:p-5 tabular-nums">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-xs font-extrabold uppercase tracking-wider text-amber-800">CRR Clients</p>
                          <p className="text-[11px] font-medium text-slate-500 mt-0.5">Returning Client Calls</p>
                        </div>
                        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-200/70 shrink-0"><UserCheck className="h-4 w-4 text-amber-700" /></div>
                      </div>
                      <div className="my-2">
                        <p className="text-2xl xl:text-[26px] font-black text-amber-800 leading-none">{formatNumber(grandTotal.oldClientsActual)}</p>
                        <p className="text-[11px] font-semibold text-amber-700 mt-1.5">
                          {splitPct(grandTotal.oldClientsActual, grandTotal.actualCalls, 1)} of Actual Calls
                        </p>
                      </div>
                      <div className="pt-2 border-t border-amber-200/80 space-y-0.5 text-[11px]">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-600">Planned CRR:</span>
                          <span className="font-bold text-slate-800">{formatNumber(grandTotal.oldClientsPlanned)}</span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-600">Daily Avg:</span>
                          <span className="font-bold text-slate-800">
                            {filterScopeInfo.activeDays > 0 ? `${formatNumber(grandTotal.oldClientsActual / filterScopeInfo.activeDays)}/d` : "0/d"}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                </div>
                )}
              </div>
            </div>
          </div>

        </div>{/* end w-full space-y-8 */}

        {/* ── EMPLOYEE-WISE CALLS PERFORMANCE ────────────────────────────── */}
        {/* Employees whose planned, actual, new and old calls are all zero are left out of the rankings. */}
        <EmployeeCallsPerformance
          rows={filteredData.filter(r => r.plannedCalls !== 0 || r.actualCalls !== 0 || r.dialerActiveSec !== 0 || Boolean(r.firstLogin) || r.newClientsActual !== 0 || r.oldClientsActual !== 0)}
          loading={loading}
          headerRef={resultsRef}
        />

        {/* ── DIALER TIME & CAMPAIGN ACTIVITY GRAPHS ─────────────────────── */}
        <DialerActivityAnalytics
          dateGroups={filteredDateGroups}
          loading={loading}
          periodLabel={filterScopeInfo.periodLabel}
          employeeFilter={employeeFilter}
          companyFilter={companyFilter}
        />

        {/* ── MAIN TABLE CARD ────────────────────────────────────────────── */}
        <Card className="shadow-2xl border-0 rounded-2xl overflow-hidden bg-white mt-8">
          <div className="w-full -mt-2 sm:-mt-3 px-4 sm:px-6 py-2.5 bg-[#f5f9ff] border-b border-slate-200">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-0">
              <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3">
                <h2 className="text-lg sm:text-xl md:text-2xl font-bold text-slate-900">Calls Performance Analytics</h2>
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs sm:text-sm font-semibold bg-blue-100 text-blue-800 whitespace-nowrap">{filteredDateGroups.length} Dates · {filteredDateGroups.reduce((s, g) => s + g.employees.length, 0)} Records</span>
              </div>
              <div className="flex flex-wrap justify-center sm:justify-end gap-2">
                <button onClick={() => setView("table")} aria-pressed={view === "table"}
                  className={`flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-md border transition-all duration-200 ${view === "table" ? "bg-blue-600 text-white border-blue-600 shadow-sm" : "bg-white text-slate-700 border-slate-300 hover:bg-blue-50"}`}>
                  <TableIcon className="h-4 w-4" />Table View
                </button>
                <button onClick={() => setView("graph")} aria-pressed={view === "graph"}
                  className={`flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-md border transition-all duration-200 ${view === "graph" ? "bg-blue-600 text-white border-blue-600 shadow-sm" : "bg-white text-slate-700 border-slate-300 hover:bg-blue-50"}`}>
                  <BarChart3 className="h-4 w-4" />Graph View
                </button>
                {/* <button onClick={handleExcelDownload} title="Download Excel"
                  className="flex items-center gap-2 px-3 py-2 text-sm font-semibold rounded-md border bg-emerald-50 text-emerald-700 border-emerald-300 hover:bg-emerald-100 transition-all duration-200">
                  <Download className="h-4 w-4" /><span className="hidden sm:inline">Download</span>
                </button>
                <button onClick={handleTablePrint} title="Print Table"
                  className="flex items-center gap-2 px-3 py-2 text-sm font-semibold rounded-md border bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100 transition-all duration-200">
                  <Printer className="h-4 w-4" /><span className="hidden sm:inline">Print</span>
                </button> */}
              </div>
            </div>
          </div>

          <CardContent className="p-0">
            {view === "table" ? (
              <div className="space-y-0 p-0">

                {/* ── COLLAPSIBLE DATE-GROUPED TABLE (Adwords style) ───────── */}
                {loading ? (
                  <div className="space-y-2 p-4">
                    {[...Array(5)].map((_, i) => (
                      <div key={i} className="h-12 bg-slate-100 rounded-lg animate-pulse" />
                    ))}
                  </div>
                ) : filteredDateGroups.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-20">
                    {loadFailed && callsData.length === 0 ? (
                      <>
                        <AlertTriangle className="h-12 w-12 text-red-300 mb-4" />
                        <p className="text-base font-semibold text-slate-600 mb-1">Data could not be loaded</p>
                        <button
                          type="button"
                          onClick={() => refetch()}
                          className="mt-2 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold text-slate-700 bg-white border border-slate-300 shadow-sm hover:bg-slate-100 active:scale-[0.98] transition-all duration-200"
                        >
                          <RefreshCw className="w-4 h-4" />Retry
                        </button>
                      </>
                    ) : (
                      <div className="text-center px-4 max-w-md">
                        <Calendar className="h-12 w-12 text-slate-300 mb-4 mx-auto" />
                        <p className="text-base font-semibold text-slate-700 mb-1">
                          {employeeFilter !== "all"
                            ? `No calls or targets recorded for ${employeeFilter} in ${filterScopeInfo.periodLabel}`
                            : "No data found"}
                        </p>
                        <p className="text-sm text-slate-500">
                          {selectedEmployeeAvailability && selectedEmployeeAvailability.totalDays > 0
                            ? `${employeeFilter} has ${selectedEmployeeAvailability.totalDays} active ${selectedEmployeeAvailability.totalDays === 1 ? "day" : "days"} on record${selectedEmployeeAvailability.latestDisplayDate ? ` (latest: ${selectedEmployeeAvailability.latestDisplayDate})` : ""}.`
                            : "Try adjusting your date, company, or employee filters."}
                        </p>
                        {selectedEmployeeAvailability && selectedEmployeeAvailability.totalDays > 0 && (
                          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                            {selectedEmployeeAvailability.hasToday && dateFilter !== "today" && (
                              <button
                                type="button"
                                onClick={() => handleDateFilterChange("today")}
                                className="px-3.5 py-2 rounded-lg text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-700 transition-colors shadow-sm"
                              >
                                View Today&apos;s Status
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                userChangedPeriod.current = true
                                setDateFilter("all")
                                setFilterMode("monthYear")
                                setMonthFilter("all")
                                setYearFilter("all")
                                setCompanyFilter("all")
                                setCurrentPage(1)
                              }}
                              className="px-3.5 py-2 rounded-lg text-xs font-bold bg-blue-600 text-white hover:bg-blue-700 transition-colors shadow-sm"
                            >
                              View All Active Dates for {employeeFilter}
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <>
                    <div className="overflow-x-auto w-full" style={{ WebkitOverflowScrolling: "touch" }}>
                      <table className="border-collapse" style={{ minWidth: "1155px", width: "100%", tableLayout: "fixed" }}>
                        <colgroup>
                          <col style={{ width: "220px" }} />{/* Date / Employee */}
                          <col style={{ width: "105px" }} />{/* Company */}
                          <col style={{ width: "100px" }} />{/* Planned */}
                          <col style={{ width: "165px" }} />{/* Actual (Dialer + AppSheet) */}
                          <col style={{ width: "165px" }} />{/* Dialer Work Time (1st · Last · Active) */}
                          <col style={{ width: "95px" }} />{/* Variance */}
                          <col style={{ width: "85px" }} />{/* Var% */}
                          <col style={{ width: "110px" }} />{/* NBD Clients */}
                          <col style={{ width: "110px" }} />{/* CRR Clients */}
                        </colgroup>

                        {/* ── THEAD ───────────────────────────────────────── */}
                        <thead>
                          <tr style={{ background: "linear-gradient(to right, #1e293b, #334155, #1e293b)" }}>

                            <th
                              style={{ backgroundColor: "#1e293b", position: "sticky", left: 0, zIndex: 3, boxShadow: "4px 0 8px -2px rgba(0,0,0,0.4)" }}
                              className="px-4 py-3.5 text-left text-xs font-bold uppercase tracking-wider text-white border-r border-slate-600 min-w-[220px]"
                            >
                              <span className="flex items-center gap-2">
                                <Calendar className="h-3.5 w-3.5 text-slate-300" />
                                Date / Employee
                              </span>
                            </th>

                            <th
                              style={{ backgroundColor: "#1e293b" }}
                              className="px-3 py-3.5 text-center text-xs font-bold uppercase tracking-wider text-slate-300 border-r border-slate-600"
                            >
                              Company
                            </th>

                            <th style={{ backgroundColor: "#1e293b" }} className="px-3 py-3.5 text-center text-xs font-bold uppercase tracking-wider text-blue-300 border-r border-slate-600">
                              Planned
                            </th>

                            <th style={{ backgroundColor: "#1e293b" }} className="px-3 py-3 text-center text-xs font-bold uppercase tracking-wider text-green-300 border-r border-slate-600">
                              <div>Actual</div>
                              <div className="text-[9px] font-medium normal-case tracking-normal text-slate-300 mt-0.5">Dialer + AppSheet</div>
                            </th>

                            <th style={{ backgroundColor: "#1e293b" }} className="px-3 py-3 text-center text-xs font-bold uppercase tracking-wider text-teal-300 border-r border-slate-600">
                              <div>Dialer Work Time</div>
                              <div className="text-[9px] font-medium normal-case tracking-normal text-slate-300 mt-0.5">1st Login · Last · Active</div>
                            </th>

                            <th style={{ backgroundColor: "#1e293b" }} className="px-3 py-3.5 text-center text-xs font-bold uppercase tracking-wider text-white border-r border-slate-600">
                              Variance
                            </th>

                            <th style={{ backgroundColor: "#1e293b" }} className="px-3 py-3.5 text-center text-xs font-bold uppercase tracking-wider text-white border-r border-slate-600">
                              Var%
                            </th>

                            <th style={{ backgroundColor: "#4c1d95" }} className="px-3 py-3.5 text-center text-xs font-bold uppercase tracking-wider text-violet-200 border-r border-violet-700">
                              NBD Clients
                            </th>

                            <th style={{ backgroundColor: "#78350f" }} className="px-3 py-3.5 text-center text-xs font-bold uppercase tracking-wider text-amber-200 border-r border-amber-700">
                              CRR Clients
                            </th>

                          </tr>
                        </thead>

                        {/* ── TBODY — one tbody per date group ────────────── */}
                        {paginatedDateGroups.map((group) => {
                          const isExpanded = expandedDates.has(group.date)
                          const varPct = group.totalPlanned !== 0
                            ? ((group.totalVariance / group.totalPlanned) * 100) : 0
                          const dateRowBg = "#f1f5f9"
                          const dateRowHover = "#cbd5e1"
                          const groupCompanies = Array.from(new Set(group.employees.map(e => e.company).filter(Boolean)))
                          const singleEmpRow = employeeFilter !== "all" && group.employees.length === 1 ? group.employees[0] : null

                          return (
                            <tbody key={group.date}>
                              {/* ── Date summary row ─────────────────────── */}
                              <tr
                                className="cursor-pointer border-b-2 border-slate-300 transition-colors"
                                style={{ backgroundColor: dateRowBg }}
                                onMouseEnter={e => (e.currentTarget as HTMLElement).style.backgroundColor = dateRowHover}
                                onMouseLeave={e => (e.currentTarget as HTMLElement).style.backgroundColor = dateRowBg}
                                onClick={() => toggleDate(group.date)}
                              >
                                {/* Sticky date cell */}
                                <td
                                  style={{ backgroundColor: dateRowBg, position: "sticky", left: 0, zIndex: 2, boxShadow: "4px 0 8px -2px rgba(0,0,0,0.08), 2px 0 0 0 #e2e8f0", transition: "background-color 150ms" }}
                                  className="px-4 py-3 border-r border-slate-300 group-hover:!bg-slate-300"
                                  onMouseEnter={e => (e.currentTarget as HTMLElement).style.backgroundColor = dateRowHover}
                                  onMouseLeave={e => (e.currentTarget as HTMLElement).style.backgroundColor = dateRowBg}
                                >
                                  <div className="flex items-center justify-between gap-2 w-full">
                                    <div className="flex items-center gap-2 min-w-0">
                                      <div className={`flex items-center justify-center w-5 h-5 rounded-md shrink-0 transition-all duration-200 ${isExpanded ? "bg-blue-600 text-white shadow-sm" : "bg-slate-300 text-slate-600"}`}>
                                        {isExpanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                                      </div>
                                      <Calendar className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                                      <span className="font-bold text-slate-900 text-xs tabular-nums">{group.displayDate}</span>
                                      <Badge variant="outline" className="text-[9px] px-1.5 py-0 bg-slate-200 text-slate-600 border-slate-300 font-medium shrink-0">{group.employees.length}</Badge>
                                    </div>
                                    {/* Download & Print inline buttons — Google Ads style */}
                                    <div className="flex items-center gap-1 shrink-0" onClick={e => e.stopPropagation()}>
                                      <button
                                        title={`Download ${group.displayDate}`}
                                        onClick={async () => {
                                          const ExcelJS = (await import("exceljs")).default
                                          const { saveAs } = await import("file-saver")
                                          const wb = new ExcelJS.Workbook()
                                          wb.creator = "Kairali CRM"; wb.created = new Date()
                                          const ws = wb.addWorksheet(group.displayDate)
                                          const COL_COUNT = 14

                                          // ── Row 1: Title ──────────────────────────────
                                          ws.mergeCells(1, 1, 1, COL_COUNT)
                                          const titleCell = ws.getCell("A1")
                                          titleCell.value = "📞  Calls Performance Report"
                                          titleCell.font = { bold: true, size: 14, color: { argb: "FFFFFFFF" }, name: "Arial" }
                                          titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E3A5F" } }
                                          titleCell.alignment = { vertical: "middle", horizontal: "center" }
                                          ws.getRow(1).height = 28

                                          // ── Row 2: Date info ──────────────────────────
                                          ws.mergeCells(2, 1, 2, COL_COUNT)
                                          const infoCell = ws.getCell("A2")
                                          infoCell.value = `Date: ${group.displayDate}  |  Company: ${companyFilter === "all" ? "All Companies" : companyFilter}  |  Employees: ${group.employees.length}  |  Generated: ${new Date().toLocaleString("en-IN")}`
                                          infoCell.font = { size: 10, color: { argb: "FFE2E8F0" }, name: "Arial" }
                                          infoCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E293B" } }
                                          infoCell.alignment = { vertical: "middle", horizontal: "center" }
                                          ws.getRow(2).height = 20

                                          // ── Row 3: Spacer ─────────────────────────────
                                          ws.getRow(3).height = 6

                                          // ── Row 4: Column headers ─────────────────────
                                          ws.columns = [
                                            { key: "dt", width: 14 },
                                            { key: "emp", width: 26 },
                                            { key: "co", width: 12 },
                                            { key: "pl", width: 12 },
                                            { key: "ac", width: 12 },
                                            { key: "dl", width: 12 },
                                            { key: "as", width: 14 },
                                            { key: "fl", width: 13 },
                                            { key: "ll", width: 13 },
                                            { key: "aw", width: 15 },
                                            { key: "va", width: 12 },
                                            { key: "vp", width: 10 },
                                            { key: "nc", width: 10 },
                                            { key: "oc", width: 10 },
                                          ]
                                          const headerLabels = ["Date", "Employee", "Company", "Planned", "Actual", "Dialer", "AppSheet", "1st Login", "Last Login", "Dialer Active", "Variance", "Var%", "NBD Clients", "CRR Clients"]
                                          const hRow = ws.getRow(4)
                                          hRow.height = 22
                                          headerLabels.forEach((lbl, i) => {
                                            const cell = hRow.getCell(i + 1)
                                            cell.value = lbl
                                            cell.font = { bold: true, size: 10, color: { argb: "FFFFFFFF" }, name: "Arial" }
                                            cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF334155" } }
                                            cell.alignment = { vertical: "middle", horizontal: i < 2 ? "left" : "center" }
                                            cell.border = { top: { style: "thin", color: { argb: "FFE2E8F0" } }, left: { style: "thin", color: { argb: "FFE2E8F0" } }, bottom: { style: "thin", color: { argb: "FFE2E8F0" } }, right: { style: "thin", color: { argb: "FFE2E8F0" } } }
                                          })

                                          // ── Rows 5+: Data ─────────────────────────────
                                          const thin = { style: "thin" as const, color: { argb: "FFE2E8F0" } }
                                          const borders = { top: thin, left: thin, bottom: thin, right: thin }
                                          const greenFill: any = { type: "pattern", pattern: "solid", fgColor: { argb: "FFD1FAE5" } }
                                          const redFill: any = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFEE2E2" } }

                                          group.employees.forEach((emp, i) => {
                                            const vp = emp.plannedCalls !== 0 ? (emp.varianceCalls / emp.plannedCalls) * 100 : 0
                                            const r = ws.getRow(5 + i)
                                            r.height = 18
                                            const altFill: any = i % 2 === 1
                                              ? { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } }
                                              : { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFFFFF" } }
                                            const vals = [
                                              group.displayDate, emp.empName, emp.company, emp.plannedCalls,
                                              emp.actualCalls, emp.dialerCalls, emp.appsheetCalls,
                                              emp.firstLogin ?? "—", emp.lastLogin ?? "—",
                                              emp.dialerActiveSec > 0 ? formatWorkDuration(emp.dialerActiveSec) : "—",
                                              emp.varianceCalls, Number(vp.toFixed(1)), emp.newClientsActual, emp.oldClientsActual,
                                            ]
                                            vals.forEach((val, ci) => {
                                              const cell = r.getCell(ci + 1)
                                              cell.value = val
                                              cell.font = { size: 10, name: "Arial" }
                                              cell.border = borders
                                              cell.alignment = { vertical: "middle", horizontal: ci < 2 ? "left" : "center" }
                                              if (ci === 11) { // Var%
                                                cell.font = { size: 10, name: "Arial", bold: true, color: { argb: Number(val) >= 0 ? "FF166534" : "FF991B1B" } }
                                                cell.fill = Number(val) >= 0 ? greenFill : redFill
                                                cell.numFmt = '0.00"%"'
                                              } else if (ci === 10) { // Variance
                                                cell.font = { size: 10, name: "Arial", bold: true, color: { argb: Number(val) >= 0 ? "FF166534" : "FF991B1B" } }
                                                cell.fill = Number(val) >= 0 ? greenFill : redFill
                                              } else {
                                                cell.fill = altFill
                                              }
                                            })
                                          })

                                          const buf = await wb.xlsx.writeBuffer()
                                          saveAs(new Blob([buf], { type: "application/octet-stream" }), `Calls_${group.date}.xlsx`)
                                        }}
                                        className="w-6 h-6 flex items-center justify-center rounded border border-slate-300 bg-white text-emerald-600 hover:bg-emerald-50 hover:border-emerald-400 transition-all"
                                      >
                                        <Download className="h-3 w-3" />
                                      </button>
                                      <button
                                        title={`Print ${group.displayDate}`}
                                        onClick={() => {
                                          const rows = group.employees.map(emp => {
                                            const vp = emp.plannedCalls !== 0 ? (emp.varianceCalls / emp.plannedCalls * 100).toFixed(1) : "0.0"
                                            const workStr = emp.dialerActiveSec > 0 || emp.firstLogin
                                              ? `<strong>${formatWorkDuration(emp.dialerActiveSec)}</strong><br/><span style="font-size:8.5px;color:#0f766e">1st: ${emp.firstLogin ?? "—"} · Last: ${emp.lastLogin ?? "—"}</span>`
                                              : "—"
                                            return `<tr><td>${emp.empName}</td><td>${emp.company}</td><td>${emp.plannedCalls}</td><td><strong>${emp.actualCalls}</strong><br/><span style="font-size:8.5px;color:#4338ca">Dialer: ${emp.dialerCalls}</span> · <span style="font-size:8.5px;color:#0e7490">AppSheet: ${emp.appsheetCalls}</span></td><td>${workStr}</td><td style="color:${emp.varianceCalls >= 0 ? "#166534" : "#991b1b"}">${emp.varianceCalls}</td><td style="color:${Number(vp) >= 0 ? "#166534" : "#991b1b"}">${vp}%</td><td>${emp.newClientsActual}</td><td>${emp.oldClientsActual}</td></tr>`
                                          }).join("")
                                          const html = `<!DOCTYPE html><html><head><meta charset="utf-8"/><title>Calls – ${group.displayDate}</title><style>*{margin:0;padding:0;box-sizing:border-box}body{font-family:Arial,sans-serif;font-size:11px;color:#1e293b;padding:16px}.title{font-size:16px;font-weight:bold;margin-bottom:4px}.date{font-size:12px;color:#475569;margin-bottom:12px}table{width:100%;border-collapse:collapse}th{background:#1e293b;color:white;padding:6px 8px;text-align:left;font-size:10px}td{padding:5px 8px;border-bottom:1px solid #e2e8f0;font-size:10px}tr:nth-child(even) td{background:#f8fafc}@page{margin:10mm;size:A4 landscape}</style></head><body><div class="title">Calls Report — ${group.displayDate}</div><div class="date">Company: ${companyFilter === "all" ? "All" : companyFilter} · ${group.employees.length} employees</div><table><thead><tr><th>Employee</th><th>Company</th><th>Planned</th><th>Actual (Dialer + AppSheet)</th><th>Dialer Work (1st · Last · Active)</th><th>Variance</th><th>Var%</th><th>NBD</th><th>CRR</th></tr></thead><tbody>${rows}</tbody></table></body></html>`
                                          const win = window.open("", "_blank", "width=1000,height=700")
                                          if (!win) return
                                          win.document.write(html); win.document.close(); win.focus(); win.print(); win.close()
                                        }}
                                        className="w-6 h-6 flex items-center justify-center rounded border border-slate-300 bg-white text-slate-600 hover:bg-slate-100 hover:border-slate-400 transition-all"
                                      >
                                        <Printer className="h-3 w-3" />
                                      </button>
                                    </div>
                                  </div>
                                </td>
                                {/* Company column: show badge when scoped to a single company or single employee */}
                                <td className="text-center px-3 py-3 text-xs text-slate-400">
                                  {groupCompanies.length === 1 ? (
                                    <Badge
                                      variant="outline"
                                      className={`font-bold px-1.5 py-0 text-[10px] ${
                                        groupCompanies[0] === "KTAHV"
                                          ? "bg-blue-100 text-blue-800 border-blue-300"
                                          : groupCompanies[0] === "KAPPL"
                                            ? "bg-green-100 text-green-800 border-green-300"
                                            : "bg-purple-100 text-purple-800 border-purple-300"
                                      }`}
                                    >
                                      {formatCompanyDisplay(groupCompanies[0])}
                                    </Badge>
                                  ) : employeeFilter !== "all" && groupCompanies.length > 1 ? (
                                    <Badge variant="outline" className="font-bold px-1.5 py-0 text-[10px] bg-indigo-100 text-indigo-800 border-indigo-300">
                                      {groupCompanies.map(formatCompanyDisplay).join("+")}
                                    </Badge>
                                  ) : (
                                    "—"
                                  )}
                                </td>
                                <td className="text-center px-3 py-3 font-bold text-xs text-blue-700 bg-blue-50/60">{formatNumber(group.totalPlanned)}</td>
                                <td className="px-2.5 py-2 bg-green-50/60 tabular-nums">
                                  <div className="text-center font-extrabold text-xs text-green-700">
                                    {singleEmpRow && singleEmpRow.actualCalls > 0 ? (
                                      <a
                                        onClick={e => e.stopPropagation()}
                                        href={
                                          "https://script.google.com/macros/s/AKfycbwN81e5Do-rMD8etSgOu7QE9ZUn61zABmQQJP2pAsHzerT6dHKecbXVANS8Cot5aWs5Kg/exec" +
                                          `?company=${encodeURIComponent(singleEmpRow.company)}&employee=${encodeURIComponent(normalizeEmployeeForApi(singleEmpRow.empName))}&month=${encodeURIComponent(group.month)}&year=${encodeURIComponent(group.year)}`
                                        }
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="text-green-700 underline font-extrabold hover:text-green-900 transition-colors"
                                        title="Click for detailed call report"
                                      >
                                        {formatNumber(group.totalActual)}
                                      </a>
                                    ) : (
                                      formatNumber(group.totalActual)
                                    )}
                                  </div>
                                  <div className="mt-1 pt-1 border-t border-emerald-200/80 text-[10px] leading-tight space-y-0.5">
                                    <div className="flex items-center justify-between gap-1">
                                      <span className="font-semibold text-indigo-700">Dialer:</span>
                                      <span className="font-bold text-indigo-900">{formatNumber(group.totalDialer)} ({splitPct(group.totalDialer, group.totalActual)})</span>
                                    </div>
                                    <div className="flex items-center justify-between gap-1">
                                      <span className="font-semibold text-cyan-700">AppSheet:</span>
                                      <span className="font-bold text-cyan-900">{formatNumber(group.totalAppsheet)} ({splitPct(group.totalAppsheet, group.totalActual)})</span>
                                    </div>
                                  </div>
                                </td>
                                {/* Date summary: Dialer Work Time & Login Window */}
                                <td className="px-2.5 py-2 bg-teal-50/50 tabular-nums">
                                  {group.totalDialerActiveSec > 0 || group.earliestFirstLogin ? (
                                    <>
                                      <div className="flex items-center justify-center gap-1 font-extrabold text-xs text-teal-800">
                                        <Clock className="w-3 h-3 text-teal-600 shrink-0" />
                                        <span>{formatWorkDuration(group.totalDialerActiveSec)}</span>
                                      </div>
                                      <div className="mt-1 pt-1 border-t border-teal-200/80 text-[10px] leading-tight space-y-0.5">
                                        <div className="flex items-center justify-between gap-1">
                                          <span className="font-semibold text-emerald-700">1st:</span>
                                          <span className="font-bold text-slate-800">{group.earliestFirstLogin ?? "—"}</span>
                                        </div>
                                        <div className="flex items-center justify-between gap-1">
                                          <span className="font-semibold text-rose-700">Last:</span>
                                          <span className="font-bold text-slate-800">{group.latestLastLogin ?? "—"}</span>
                                        </div>
                                      </div>
                                    </>
                                  ) : (
                                    <div className="text-center text-xs text-slate-400">—</div>
                                  )}
                                </td>
                                <td className={`text-center px-3 py-3 font-bold text-xs ${group.totalVariance >= 0 ? "text-green-700 bg-green-50/40" : "text-red-700 bg-red-50/40"}`}>{formatNumber(group.totalVariance)}</td>
                                <td className="text-center px-3 py-3">
                                  <Badge variant="outline" className={`font-bold px-1.5 py-0 text-xs ${varPct >= 0 ? "bg-green-100 text-green-800 border-green-300" : "bg-red-100 text-red-800 border-red-300"}`}>
                                    {varPct >= 0 ? "+" : ""}{varPct.toFixed(1)}%
                                  </Badge>
                                </td>
                                <td className="text-center px-3 py-3 font-bold text-xs text-violet-700 bg-violet-50/60">{formatNumber(group.totalNewActual)}</td>
                                <td className="text-center px-3 py-3 font-bold text-xs text-amber-700 bg-amber-50/60">{formatNumber(group.totalOldActual)}</td>
                                {/* <td className="text-center px-3 py-3 text-xs text-slate-400">—</td> */}
                              </tr>

                              {/* ── Expanded employee rows ────────────────── */}
                              {isExpanded && group.employees.map((emp, ri) => {
                                const evenRow = ri % 2 === 0
                                const rowBg = evenRow ? "#ffffff" : "#f8fafc"
                                const empVarPct = emp.plannedCalls !== 0
                                  ? (emp.varianceCalls / emp.plannedCalls) * 100 : 0

                                return (
                                  <tr
                                    key={`${group.date}-${emp.empName}-${ri}`}
                                    className="border-b border-slate-100 transition-colors"
                                    style={{ backgroundColor: rowBg }}
                                    onMouseEnter={e => (e.currentTarget as HTMLElement).style.backgroundColor = "#e2e8f0"}
                                    onMouseLeave={e => (e.currentTarget as HTMLElement).style.backgroundColor = rowBg}
                                  >

                                    {/* Employee */}
                                    <td
                                      style={{
                                        backgroundColor: rowBg,
                                        position: "sticky",
                                        left: 0,
                                        zIndex: 2,
                                        boxShadow: "4px 0 8px -2px rgba(0,0,0,0.06), 2px 0 0 0 #f1f5f9",
                                        transition: "background-color 150ms"
                                      }}
                                      className="px-4 py-2.5 border-r border-slate-100"
                                      onMouseEnter={e => (e.currentTarget as HTMLElement).style.backgroundColor = "#e2e8f0"}
                                      onMouseLeave={e => (e.currentTarget as HTMLElement).style.backgroundColor = rowBg}
                                    >
                                      <div className="flex items-center gap-2 pl-8">
                                        <span className="w-5 h-5 rounded bg-slate-100 text-slate-500 text-[9px] font-bold flex items-center justify-center shrink-0 border border-slate-200">
                                          {ri + 1}
                                        </span>
                                        <span className="text-xs font-semibold text-slate-700 truncate max-w-[140px]" title={emp.empName}>
                                          {emp.empName}
                                        </span>
                                      </div>
                                    </td>

                                    {/* Company (SHIFTED HERE) */}
                                    <td className="text-center px-3 py-2.5">
                                      <Badge
                                        variant="outline"
                                        className={`font-bold px-1 py-0 text-xs ${emp.company === "KTAHV"
                                          ? "bg-gradient-to-r from-blue-100 to-blue-200 text-blue-800 border-blue-300"
                                          : emp.company === "KAPPL"
                                            ? "bg-gradient-to-r from-green-100 to-green-200 text-green-800 border-green-300"
                                            : "bg-gradient-to-r from-purple-100 to-purple-200 text-purple-800 border-purple-300"
                                          }`}
                                      >
                                        {emp.company}
                                      </Badge>
                                    </td>

                                    {/* Planned */}
                                    <td className="text-center px-3 py-2.5 text-xs font-bold text-blue-700">
                                      {formatNumber(emp.plannedCalls)}
                                    </td>

                                    {/* Actual */}
                                    <td className="px-2.5 py-2 text-xs font-bold text-green-700 tabular-nums">
                                      <div className="text-center">
                                        {Number(emp.actualCalls) > 0 ? (
                                          <span className="relative group/tip">
                                            <a
                                              href={
                                                "https://script.google.com/macros/s/AKfycbwN81e5Do-rMD8etSgOu7QE9ZUn61zABmQQJP2pAsHzerT6dHKecbXVANS8Cot5aWs5Kg/exec" +
                                                `?company=${encodeURIComponent(emp.company)}&employee=${encodeURIComponent(normalizeEmployeeForApi(emp.empName))}&month=${encodeURIComponent(group.month)}&year=${encodeURIComponent(group.year)}`
                                              }
                                              target="_blank"
                                              rel="noopener noreferrer"
                                              className="text-green-700 underline font-extrabold hover:text-green-900 transition-colors"
                                            >
                                              {formatNumber(emp.actualCalls)}
                                            </a>

                                            <span className="absolute left-1/2 -translate-x-1/2 -top-8 hidden group-hover/tip:block bg-black text-white text-xs px-2 py-1 rounded shadow-lg whitespace-nowrap z-30">
                                              Click for detailed call report
                                            </span>
                                          </span>
                                        ) : (
                                          <span className="text-green-700 font-medium">0</span>
                                        )}
                                      </div>
                                      <div className="mt-1 pt-1 border-t border-slate-200/80 text-[10px] leading-tight space-y-0.5 font-normal">
                                        <div className="flex items-center justify-between gap-1">
                                          <span className="font-semibold text-indigo-700">Dialer:</span>
                                          <span className="font-bold text-indigo-800">{formatNumber(emp.dialerCalls)} ({splitPct(emp.dialerCalls, emp.actualCalls)})</span>
                                        </div>
                                        <div className="flex items-center justify-between gap-1">
                                          <span className="font-semibold text-cyan-700">AppSheet:</span>
                                          <span className="font-bold text-cyan-800">{formatNumber(emp.appsheetCalls)} ({splitPct(emp.appsheetCalls, emp.actualCalls)})</span>
                                        </div>
                                      </div>
                                    </td>

                                    {/* Dialer Session: First Login, Last Login & Active Work Time */}
                                    <td className="px-2.5 py-2 tabular-nums">
                                      {emp.dialerActiveSec > 0 || emp.firstLogin || emp.lastLogin ? (
                                        <>
                                          <div className="flex items-center justify-center gap-1 text-xs font-extrabold text-teal-800">
                                            <Clock className="w-3 h-3 text-teal-600 shrink-0" />
                                            <span>{formatWorkDuration(emp.dialerActiveSec)}</span>
                                          </div>
                                          <div className="mt-1 pt-1 border-t border-slate-200/80 text-[10px] leading-tight space-y-0.5">
                                            <div className="flex items-center justify-between gap-1">
                                              <span className="font-semibold text-emerald-700">1st Login:</span>
                                              <span className="font-bold text-slate-800">{emp.firstLogin ?? "—"}</span>
                                            </div>
                                            <div className="flex items-center justify-between gap-1">
                                              <span className="font-semibold text-rose-700">Last Login:</span>
                                              <span className="font-bold text-slate-800">{emp.lastLogin ?? "—"}</span>
                                            </div>
                                          </div>
                                        </>
                                      ) : (
                                        <div className="text-center text-xs text-slate-400">—</div>
                                      )}
                                    </td>

                                    {/* Variance */}
                                    <td className={`text-center px-3 py-2.5 text-xs font-bold ${emp.varianceCalls >= 0 ? "text-green-700" : "text-red-700"
                                      }`}>
                                      {formatNumber(emp.varianceCalls)}
                                    </td>

                                    {/* Variance % */}
                                    <td className="text-center px-3 py-2.5">
                                      <Badge
                                        variant="outline"
                                        className={`font-bold px-1 py-0 text-xs ${empVarPct >= 0
                                          ? "bg-gradient-to-r from-green-100 to-green-200 text-green-800 border-green-300"
                                          : "bg-gradient-to-r from-red-100 to-red-200 text-red-800 border-red-300"
                                          }`}
                                      >
                                        {empVarPct >= 0 ? "+" : ""}
                                        {empVarPct.toFixed(1)}%
                                      </Badge>
                                    </td>

                                    {/* NBD */}
                                    <td className="text-center px-3 py-2.5 text-xs font-semibold text-violet-700">
                                      {formatNumber(emp.newClientsActual)}
                                    </td>

                                    {/* CRR */}
                                    <td className="text-center px-3 py-2.5 text-xs font-semibold text-amber-700">
                                      {formatNumber(emp.oldClientsActual)}
                                    </td>

                                  </tr>
                                )
                              })}
                            </tbody>
                          )
                        })}

                        {/* ── GRAND TOTAL ──────────────────────────────── */}
                        {filteredDateGroups.length > 1 && (
                          <tfoot>
                            <tr style={{ borderTop: "4px solid #f59e0b" }}>

                              <td
                                style={{
                                  backgroundColor: "#0f172a",
                                  position: "sticky",
                                  left: 0,
                                  zIndex: 2,
                                  boxShadow: "4px 0 8px -2px rgba(0,0,0,0.5)"
                                }}
                                className="font-extrabold text-xs text-white text-left px-4 py-4 border-r border-slate-700"
                              >
                                GRAND TOTAL
                              </td>

                              <td
                                className="text-center px-3 py-4 border-r border-slate-700 text-slate-400"
                                style={{ backgroundColor: "#0f172a" }}
                              >
                                —
                              </td>

                              <td
                                className="font-bold text-sm text-blue-400 text-center px-3 py-4 border-r border-slate-700"
                                style={{ backgroundColor: "#0f172a" }}
                              >
                                {formatNumber(dateGrandTotal.planned)}
                              </td>

                              <td
                                className="px-2.5 py-3 border-r border-slate-700 tabular-nums"
                                style={{ backgroundColor: "#0f172a" }}
                              >
                                <div className="font-extrabold text-sm text-green-400 text-center">{formatNumber(dateGrandTotal.actual)}</div>
                                <div className="mt-1 pt-1 border-t border-slate-700/80 text-[10px] leading-tight space-y-0.5">
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="font-semibold text-indigo-300">Dialer:</span>
                                    <span className="font-bold text-indigo-200">{formatNumber(dateGrandTotal.dialer)} ({splitPct(dateGrandTotal.dialer, dateGrandTotal.actual)})</span>
                                  </div>
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="font-semibold text-cyan-300">AppSheet:</span>
                                    <span className="font-bold text-cyan-200">{formatNumber(dateGrandTotal.appsheet)} ({splitPct(dateGrandTotal.appsheet, dateGrandTotal.actual)})</span>
                                  </div>
                                </div>
                              </td>

                              <td
                                className="px-2.5 py-3 border-r border-slate-700 tabular-nums"
                                style={{ backgroundColor: "#0f172a" }}
                              >
                                <div className="flex items-center justify-center gap-1 font-extrabold text-sm text-amber-300">
                                  <Clock className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                                  <span>{formatWorkDuration(dateGrandTotal.activeSec)}</span>
                                </div>
                                <div className="mt-1 pt-1 border-t border-slate-700/80 text-[10px] leading-tight space-y-0.5">
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="font-semibold text-emerald-300">Avg 1st:</span>
                                    <span className="font-bold text-slate-100">{dateGrandTotal.avgFirstLogin ?? "—"}</span>
                                  </div>
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="font-semibold text-rose-300">Avg Last:</span>
                                    <span className="font-bold text-slate-100">{dateGrandTotal.avgLastLogin ?? "—"}</span>
                                  </div>
                                </div>
                              </td>

                              <td
                                className={`font-bold text-sm text-center px-3 py-4 border-r border-slate-700 ${dateGrandTotal.variance >= 0 ? "text-green-400" : "text-red-400"
                                  }`}
                                style={{ backgroundColor: "#0f172a" }}
                              >
                                {formatNumber(dateGrandTotal.variance)}
                              </td>

                              <td
                                className={`font-bold text-sm text-center px-3 py-4 border-r border-slate-700 ${dateGrandTotal.variancePercent >= 0 ? "text-green-400" : "text-red-400"
                                  }`}
                                style={{ backgroundColor: "#0f172a" }}
                              >
                                {dateGrandTotal.variancePercent >= 0 ? "+" : ""}
                                {formatPct(dateGrandTotal.variancePercent)}%
                              </td>

                              <td
                                className="font-bold text-sm text-violet-400 text-center px-3 py-4 border-r border-slate-700"
                                style={{ backgroundColor: "#0f172a" }}
                              >
                                {formatNumber(dateGrandTotal.newActual)}
                              </td>

                              <td
                                className="font-bold text-sm text-amber-400 text-center px-3 py-4 border-r border-slate-700"
                                style={{ backgroundColor: "#0f172a" }}
                              >
                                {formatNumber(dateGrandTotal.oldActual)}
                              </td>

                            </tr>
                          </tfoot>
                        )}
                      </table>
                    </div>

                    {/* ── PAGINATION ──────────────────────────────────────── */}
                    <div className="sticky bottom-0 z-20 sm:static border-t border-slate-200 bg-white px-4 py-3">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-center justify-center sm:justify-start gap-2 text-sm text-slate-600">
                          <span className="font-medium">Rows</span>
                          <select aria-label="Rows per page" value={itemsPerPage} onChange={e => { setItemsPerPage(Number(e.target.value)); setCurrentPage(1) }} className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500">
                            <option value={5}>5</option><option value={10}>10</option><option value={20}>20</option><option value={50}>50</option>
                          </select>
                          <span className="text-xs text-slate-500">
                            Showing <span className="font-semibold text-slate-700">{Math.min((safeCurrentPage - 1) * itemsPerPage + 1, filteredDateGroups.length)}–{Math.min(safeCurrentPage * itemsPerPage, filteredDateGroups.length)}</span> of <span className="font-semibold text-slate-700">{filteredDateGroups.length}</span> dates
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center justify-center gap-2 text-sm text-slate-600">
                          <span>Page <span className="font-semibold">{safeCurrentPage}</span> of <span className="font-semibold">{totalDatePages}</span></span>
                          <div className="flex items-center gap-1">
                            <input aria-label="Go to page" type="number" min={1} max={totalDatePages} value={goToPage} onChange={e => setGoToPage(e.target.value)} placeholder="Go" className="w-16 h-9 rounded-md border border-slate-300 px-2 text-sm text-center focus:outline-none focus:ring-2 focus:ring-blue-500" />
                            <button onClick={() => { const p = Number(goToPage); if (p >= 1 && p <= totalDatePages) { setCurrentPage(p); setGoToPage("") } }} className="h-9 px-3 rounded-md bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 transition">Go</button>
                          </div>
                        </div>
                        <div className="flex items-center justify-center sm:justify-end gap-2">
                          <button onClick={() => setCurrentPage(() => Math.max(safeCurrentPage - 1, 1))} disabled={safeCurrentPage === 1} className="px-4 py-2 text-sm font-semibold rounded-md border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-50 disabled:cursor-not-allowed transition">Previous</button>
                          <button onClick={() => setCurrentPage(() => Math.min(safeCurrentPage + 1, totalDatePages))} disabled={safeCurrentPage === totalDatePages} className="px-4 py-2 text-sm font-semibold rounded-md border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-50 disabled:cursor-not-allowed transition">Next</button>
                        </div>
                      </div>
                    </div>
                  </>
                )}
              </div>) : (

              /* ── GRAPH VIEW ──────────────────────────────────────────────── */
              <CallsGraphView
                rows={filteredData}
                monthFilter={monthFilter}
                yearFilter={yearFilter}
                periodLabel={filterScopeInfo.periodLabel}
                hasActiveDateRange={Boolean(activeRange)}
              />
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
