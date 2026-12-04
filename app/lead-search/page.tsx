"use client"

import { useState, useRef, useMemo } from "react"
import { DashboardLayout } from "@/components/dashboard-layout"
import {
  LeadConversionFunnel,
  computeClientFunnelSummary,
  getLeadStoppedFunnelPosition,
  type FunnelStageKey,
  type LeadFunnelSummary,
} from "@/components/lead-conversion-funnel"
import { useAuth } from "@/hooks/use-auth"
import { useRouter } from "next/navigation"
import { useEffect } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Search,
  Upload,
  Download,
  Eye,
  X,
  CheckCircle,
  XCircle,
  Clock,
  ArrowRight,
  PhoneCall,
  User,
  TrendingUp,
  TrendingDown,
  AlertCircle,
  FileText,
  RefreshCcw,
  Bot,
  Zap,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Activity,
  Sparkles,
  Phone,
  Mail,
  Building2,
  Database,
  Users,
  UserCheck,
  Hourglass,
  Volume2,
  Calendar,
  ShieldCheck,
  ChevronRight,
  ChevronLeft,
  ChevronsLeft,
  ChevronsRight,
  Share2,
  Tag,
  Info,
  CheckCircle2,
  Plus,
  Minus,
  Copy,
  Check,
  ExternalLink,
  MessageSquare,
  Layers,
} from "lucide-react"

interface FollowUp {
  callDate: string
  agentName: string
  agentId?: string
  disposition: string
  callNotes: string
  callCount?: number
  callType?: string
  hangupReason?: string
  recordingUrl?: string
  duration?: string
  priority?: string
  plannedDate?: string
  transferTo?: string
  source?: string
}

interface KserveAttempt {
  id: string
  kserveLeadId: string
  callSubId?: string
  callDate?: string
  duration?: string
  callStatus?: string
  endReason?: string
  disposition?: string
  qualification?: string
  summary?: string
  remarks?: string
  nextAction?: string
  recordingUrl?: string
}

interface LeadJourney {
  leadId: string
  clientName: string
  mobile: string
  altMobile: string
  email: string
  enquiryDate?: string
  bufferArrival: string
  dataSource?: string
  verifiedSource?: string
  leadSource: string
  category: string
  company: string
  companyRaw?: string
  enquirySubject?: string
  enquiryNotes?: string
  enquiryIvrUrl?: string
  conversationSummary?: string
  leadOutcome?: string
  duplicateFlag?: string
  websiteName?: string
  preferredContact?: string
  preferredContactTime?: string
  enquiryCountry?: string
  enquiryPriority?: string
  bufferSheetName?: string
  sentStatus?: string
  orderTakenBy?: string
  orderSavedStatus?: string
  assignedTo: string
  salesPerson?: string
  currentHolder?: string
  assignedDate?: string
  assignReason?: string
  isDeleted?: boolean
  isDeletedBeforeAssign?: boolean
  isKserveOnly?: boolean
  isKserveNotQualified?: boolean
  isDirectRoute?: boolean
  routingType?: string
  kserveStatus: string
  kserveRoute: string
  kserveRecordId?: string
  kserveLeadId?: string
  kserveCallSubId?: string
  kserveAgentName: string
  kserveDisposition: string
  kserveSummary?: string
  kserveRemarks?: string
  kserveNextAction?: string
  kserveCallDuration?: string
  kserveCallStartTime?: string
  kserveCallEndTime?: string
  kserveCallStatus?: string
  kserveCallEndReason?: string
  kserveFinalOutcome?: string
  kserveCustomerIntent?: string
  kserveEngagement?: string
  kserveServiceCategory?: string
  kserveNextAssigned?: string
  kserveTargetChannel?: string
  kserveRecordingUrl?: string
  kserveTranscriptUrl?: string
  kserveTranscript?: string
  kserveAttemptCount?: number
  kserveAttempts?: KserveAttempt[]
  qualificationStatus: string
  stagingDate: string
  finalStatus: string
  leadStatus?: "Converted" | "Cold" | "Followup" | "New"
  latestDisposition?: string
  latestRemarks?: string
  tatMinutes?: number | null
  tatLabel?: string
  tatStage?: "1st Call" | "Assigned" | "Waiting" | ""
  conversionAmount?: number
  convertedDate?: string
  lastFollowupDate: string
  totalFollowups: number
  followups: FollowUp[]
  // Stuck alert
  stuckAlert?: {
    isStuck: boolean
    stuckStage: string
    reason: string
    severity: "high" | "medium" | "low"
  }
}

interface KpiMetric {
  current: number
  previous: number
  delta: number
  pctChange: number
}

interface LeadKpiSummary {
  comparisonLabel: string
  totalLeads: KpiMetric
  deletedLeadsCount: number
  unassignedLeads: KpiMetric
  assignedLeads: KpiMetric
  assignedSplit: {
    kserve: number
    salesTeam: number
  }
  untouchedLeads: KpiMetric
  untouchedSplit: {
    kserve: number
    salesTeam: number
  }
  contactedLeads: KpiMetric
  contactedSplit: {
    converted: number
    cold: number
    underFollowup: number
  }
  convertedLeads: KpiMetric
}

type CompanyFilter = "ALL" | "KAPPL" | "KTAHV" | "VILLARAAG" | "KAC"
type SortField =
  | "leadId"
  | "clientName"
  | "company"
  | "dataSource"
  | "enquiryDate"
  | "bufferArrival"
  | "kserveStatus"
  | "assignedTo"
  | "totalFollowups"
  | "tatMinutes"
  | "leadStatus"
  | "finalStatus"
  | "salesPerson"
type SortDir = "asc" | "desc"

function getCompanyBadgeStyle(company?: string) {
  const c = (company || "").trim().toUpperCase()
  if (c === "KAPPL") return "bg-blue-50 text-blue-700 border-blue-200"
  if (c === "KTAHV" || c === "KATAHV") return "bg-emerald-50 text-emerald-700 border-emerald-200"
  if (c === "VILLARAAG" || c === "VILARAAG") return "bg-purple-50 text-purple-700 border-purple-200"
  if (c === "KAC") return "bg-amber-50 text-amber-800 border-amber-200"
  return "bg-slate-50 text-slate-600 border-slate-200"
}

function getLeadStatusBadgeStyle(status?: string) {
  switch (status) {
    case "Converted":
      return "bg-emerald-100 text-emerald-800 border-emerald-200 font-bold"
    case "Followup":
      return "bg-blue-50 text-blue-700 border-blue-200 font-semibold"
    case "Cold":
      return "bg-rose-50 text-rose-700 border-rose-200 font-semibold"
    case "New":
      return "bg-amber-50 text-amber-800 border-amber-200 font-semibold"
    default:
      return "bg-slate-50 text-slate-600 border-slate-200"
  }
}

function getTatBadgeStyle(mins?: number | null, stage?: string) {
  if (mins === null || mins === undefined) return "bg-slate-50 text-slate-500 border-slate-200"
  if (stage === "Waiting") {
    if (mins >= 120) return "bg-rose-50 text-rose-700 border-rose-200"
    return "bg-amber-50 text-amber-800 border-amber-200"
  }
  if (mins <= 30) return "bg-emerald-50 text-emerald-700 border-emerald-200"
  if (mins <= 240) return "bg-blue-50 text-blue-700 border-blue-200"
  return "bg-amber-50 text-amber-800 border-amber-200"
}

function formatDate(iso?: string | null) {
  if (!iso) return "—"
  try {
    return new Date(iso).toLocaleString("en-IN", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Asia/Kolkata",
    })
  } catch {
    return iso
  }
}

function formatDuration(diffMs: number): string {
  if (isNaN(diffMs)) return "—"
  const absMs = Math.abs(diffMs)
  const diffSec = Math.floor(absMs / 1000)
  if (diffSec < 60) return `${diffSec}s`
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin}m`
  const diffHours = Math.floor(diffMin / 60)
  const remMin = diffMin % 60
  if (diffHours < 24) return remMin > 0 ? `${diffHours}h ${remMin}m` : `${diffHours}h`
  const diffDays = Math.floor(diffHours / 24)
  const remHours = diffHours % 24
  return remHours > 0 ? `${diffDays}d ${remHours}h` : `${diffDays}d`
}

function calculateTat(startDate?: string, endDate?: string): string {
  if (!startDate || !endDate) return "—"
  try {
    const t1 = new Date(startDate).getTime()
    const t2 = new Date(endDate).getTime()
    if (isNaN(t1) || isNaN(t2)) return "—"
    if (t2 < t1) return "< 1m"
    return formatDuration(t2 - t1)
  } catch {
    return "—"
  }
}

function getFinalStatusColor(status: string) {
  const s = status?.toLowerCase() || ""
  if (s.includes("convert") || s.includes("order") || s.includes("won") || s.includes("close")) {
    return "bg-emerald-100 text-emerald-800 border-emerald-300 font-semibold"
  }
  if (s.includes("meet") || s.includes("visit") || s.includes("pitch")) {
    return "bg-purple-100 text-purple-800 border-purple-300 font-semibold"
  }
  if (
    s.includes("cold") ||
    s.includes("lost") ||
    s.includes("not interest") ||
    s.includes("junk") ||
    s.includes("wrong") ||
    s.includes("non-qualified") ||
    s.includes("not qualified") ||
    s.includes("disqualif") ||
    s.includes("did not enquire")
  ) {
    return "bg-red-100 text-red-800 border-red-300"
  }
  if (s.includes("follow") || s.includes("future") || s.includes("interest") || s.includes("call back") || s.includes("callback")) {
    return "bg-blue-100 text-blue-800 border-blue-300 font-semibold"
  }
  if (s.includes("not connect") || s.includes("no answer") || s.includes("rnr") || s.includes("busy") || s.includes("switch off")) {
    return "bg-amber-100 text-amber-800 border-amber-300"
  }
  if (s.includes("qualified")) {
    return "bg-teal-100 text-teal-800 border-teal-300 font-semibold"
  }
  return "bg-slate-100 text-slate-800 border-slate-200 font-medium"
}

function getKserveStatusBadge(kserveStatus: string, kserveRoute: string) {
  if (!kserveStatus && /deleted/i.test(kserveRoute || "")) {
    return <Badge variant="outline" className="text-xs text-rose-700 bg-rose-50 border-rose-200">Deleted (Not Routed)</Badge>
  }
  if (!kserveStatus && (!kserveRoute || kserveRoute.toLowerCase().includes("direct"))) {
    return <Badge variant="outline" className="text-xs text-slate-600 bg-slate-50 border-slate-200">Direct Route</Badge>
  }
  const s = (kserveStatus || "").toLowerCase()
  // Negatives first: "Non-Qualified" / "Not Qualified" also contain "qualified".
  if (/\b(non|not)\b|un-?qualified|rejected/.test(s)) {
    return <Badge className="text-xs bg-red-100 text-red-700 border-red-200">KServe ✗ Not Qualified</Badge>
  }
  if (s.includes("qualified") || s.includes("verified")) {
    return <Badge className="text-xs bg-emerald-100 text-emerald-700 border-emerald-200">KServe ✓ Qualified</Badge>
  }
  if (s.includes("pending") || s.includes("sent to kserve")) {
    return <Badge className="text-xs bg-purple-100 text-purple-700 border-purple-200">KServe: {kserveStatus}</Badge>
  }
  return <Badge className="text-xs bg-blue-100 text-blue-700 border-blue-200">KServe: {kserveStatus || kserveRoute}</Badge>
}

function renderJourneyCallCard(fu: FollowUp, idx: number, prevCall: FollowUp | null) {
  const callGap = prevCall ? calculateTat(prevCall.callDate, fu.callDate) : null
  const dispLower = (fu.disposition || "").toLowerCase()
  const isEvalDisp = /meeting|followup|follow-up|negoti|doctor\s*consult/.test(dispLower)
  const isPitchDisp = /first\s*contact|sales\s*pitch/.test(dispLower)

  return (
    <div key={idx} className="space-y-2">
      {callGap && (
        <div className="flex items-center justify-center my-1.5">
          <span className="text-[10px] font-bold text-red-700 bg-red-50 border border-red-300 px-3 py-0.5 rounded-full flex items-center gap-1.5 shadow-xs">
            <Clock className="h-3 w-3 text-red-600" />
            Time Gap / TAT Delay from Previous Call: <strong className="text-red-900 font-extrabold">{callGap}</strong>
          </span>
        </div>
      )}

      <div className="bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-4 shadow-xs transition-all">
        <div className="flex items-center justify-between flex-wrap gap-2 mb-2 pb-2 border-b border-slate-100">
          <div className="flex items-center gap-2 flex-wrap">
            <Badge className="bg-slate-900 text-white font-bold text-xs px-2 py-0.5">
              Call #{fu.callCount || idx + 1}
            </Badge>
            <span className="text-sm font-bold text-slate-800 flex items-center gap-1">
              <User className="h-3.5 w-3.5 text-slate-400" />
              {fu.agentName || "Agent"}
              {fu.agentId && (
                <span className="text-[10px] font-normal text-slate-500 bg-slate-100 px-1.5 py-0.2 rounded">
                  ID: {fu.agentId}
                </span>
              )}
            </span>
            {fu.callType && (
              <Badge variant="outline" className="text-[11px] font-medium bg-slate-50 text-slate-600 border-slate-200">
                {fu.callType}
              </Badge>
            )}
            {fu.source && <span className="text-[10px] text-slate-400">via {fu.source}</span>}
          </div>

          <span className="text-xs font-semibold text-slate-600 flex items-center gap-1 bg-slate-50 px-2 py-0.5 rounded border border-slate-100">
            <Calendar className="h-3 w-3 text-slate-400" />
            {formatDate(fu.callDate)}
          </span>
        </div>

        <div className="flex items-center gap-2 flex-wrap my-2">
          <Badge
            className={`text-xs font-bold ${
              dispLower.includes("cold")
                ? "bg-red-100 text-red-800 border-red-200"
                : dispLower.includes("convert")
                ? "bg-purple-100 text-purple-800 border-purple-200"
                : isEvalDisp
                ? "bg-sky-100 text-sky-800 border-sky-200"
                : isPitchDisp
                ? "bg-emerald-100 text-emerald-800 border-emerald-200"
                : "bg-slate-100 text-slate-800 border-slate-200"
            }`}
          >
            {fu.disposition || "No disposition"}
          </Badge>

          {fu.hangupReason && (
            <Badge variant="outline" className="text-[11px] text-slate-600 border-slate-200">
              Hangup by: <strong className="ml-1 text-slate-800">{fu.hangupReason}</strong>
            </Badge>
          )}

          {fu.duration && fu.duration !== "00:00:00" && (
            <Badge variant="outline" className="text-[11px] text-slate-600 border-slate-200 flex items-center gap-1">
              <Clock className="h-3 w-3 text-slate-400" /> Duration: {fu.duration}
            </Badge>
          )}

          {fu.priority && (
            <Badge variant="outline" className="text-[11px] text-slate-600 border-slate-200">
              Priority: {fu.priority}
            </Badge>
          )}

          {fu.plannedDate && formatDate(fu.plannedDate) !== "—" && (
            <Badge variant="outline" className="text-[11px] font-semibold text-amber-800 bg-amber-50 border-amber-200 flex items-center gap-1">
              <Calendar className="h-3 w-3 text-amber-600" /> Next Follow-up: {formatDate(fu.plannedDate)}
            </Badge>
          )}

          {fu.source && (
            <Badge variant="outline" className="text-[10px] text-slate-500 border-slate-200 bg-slate-50">
              {fu.source === "fms" ? "DialShree / Sales FMS" : fu.source === "activity" ? "AppSheet Activity" : fu.source}
            </Badge>
          )}

          {fu.transferTo && (
            <Badge className="text-xs font-bold bg-purple-100 text-purple-800 border-purple-200 flex items-center gap-1 shadow-xs">
              <Share2 className="h-3 w-3 text-purple-600" />
              Transferred to: {fu.transferTo}
            </Badge>
          )}

          {fu.recordingUrl && (
            <a
              href={
                fu.recordingUrl.startsWith("http://")
                  ? `/api/recording?url=${encodeURIComponent(fu.recordingUrl)}`
                  : fu.recordingUrl
              }
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 px-2.5 py-0.5 rounded-full transition-colors ml-auto shadow-xs"
            >
              <Volume2 className="h-3 w-3 text-indigo-600" /> Listen Recording
            </a>
          )}
        </div>

        {fu.callNotes && (
          <div className="mt-2.5 bg-slate-50 rounded-lg p-2.5 border border-slate-100">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-0.5">
              Agent Call Remarks &amp; Conversation Notes:
            </span>
            <p className="text-xs text-slate-700 whitespace-pre-line leading-relaxed font-normal">{fu.callNotes}</p>
          </div>
        )}
      </div>
    </div>
  )
}

function TimelineModal({ lead, onClose, onViewEnquiry }: { lead: LeadJourney; onClose: () => void; onViewEnquiry?: () => void }) {
  const isDirect = lead.isDirectRoute ?? (!lead.stagingDate && !lead.kserveAgentName && !lead.kserveStatus)
  const isDeleted = Boolean(lead.isDeleted) || /data\s*backup.*delete|deleted/i.test(lead.assignedTo || "")
  // Deleted straight from Buffer (Awareness) before any KServe / Sales assignment (Junk / Duplicate / Spam)
  const isDeletedBeforeAssign =
    isDeleted &&
    (lead.isDeletedBeforeAssign ??
      (!lead.kserveLeadId && !lead.stagingDate && !lead.kserveAgentName && !/kserve/i.test(lead.kserveStatus || "")))
  const isKserveOnly = Boolean(lead.isKserveOnly)
  const hasAnyHumanCalls = (lead.followups?.length || 0) > 0 || (lead.totalFollowups || 0) > 0
  const isKserveNotQualified =
    !isDeleted &&
    !hasAnyHumanCalls &&
    (Boolean(lead.isKserveNotQualified) ||
      (!isDirect &&
        /\b(non|not)\b|un-?qualified|disqualified|rejected/i.test(lead.kserveStatus || "") &&
        (!lead.assignedTo || lead.assignedTo.toLowerCase() === "kserve")))

  // Compute key TATs
  const tatBufferToAssign = calculateTat(lead.bufferArrival, lead.assignedDate)
  const tatBufferToStaging = calculateTat(lead.bufferArrival, lead.stagingDate || lead.assignedDate)

  const allFollowups = !isDeleted && !isKserveNotQualified ? lead.followups || [] : []
  const isEvalDisposition = (d?: string) => /meeting|followup|follow-up|negoti|doctor\s*consult/i.test(d || "")
  const intentFollowups = allFollowups.filter(fu => !isEvalDisposition(fu.disposition))
  const evalFollowups = allFollowups.filter(fu => isEvalDisposition(fu.disposition))

  const firstCall = allFollowups[0]
  const lastCall = allFollowups[allFollowups.length - 1]

  const tatAssignToFirstCall = calculateTat(
    lead.assignedDate || lead.bufferArrival,
    firstCall?.callDate
  )

  const combinedStatusText = `${lead.finalStatus || ""} ${lead.latestDisposition || ""}`.toLowerCase()
  const isConverted =
    !isDeleted &&
    !isKserveNotQualified &&
    (lead.leadStatus === "Converted" ||
      Boolean(lead.conversionAmount && lead.conversionAmount > 0) ||
      Boolean(lead.convertedDate) ||
      /convert|order|book|won|paid|enrolled|admission/.test(combinedStatusText))

  const isColdOrRejected =
    isDeleted ||
    isKserveNotQualified ||
    lead.leadStatus === "Cold" ||
    /not interested|cold|lost|invalid|junk|wrong|spam|dnd|duplicate|cancel|disqualif|non-?qualified|not qualified|did not enquire|irrelevant|\bdead\b(?!\s*call\s*max)|closed lost|fake/.test(
      combinedStatusText
    )

  const isClosed =
    !isDeleted &&
    !isKserveNotQualified &&
    (isConverted || isColdOrRejected)

  // Last Call -> Final Outcome Delay
  const nowIso = new Date().toISOString()
  let tatLastCallToOutcome = "—"
  if (
    lead.convertedDate &&
    lastCall?.callDate &&
    new Date(lead.convertedDate).getTime() >= new Date(lastCall.callDate).getTime()
  ) {
    tatLastCallToOutcome = calculateTat(lastCall.callDate, lead.convertedDate)
  } else if (isClosed) {
    if (lead.convertedDate) {
      tatLastCallToOutcome = calculateTat(lastCall?.callDate || lead.assignedDate || lead.bufferArrival, lead.convertedDate)
    } else if (allFollowups.length > 1 && firstCall?.callDate && lastCall?.callDate) {
      tatLastCallToOutcome = calculateTat(firstCall.callDate, lastCall.callDate)
    } else if (lastCall?.callDate) {
      tatLastCallToOutcome = calculateTat(lead.assignedDate || lead.bufferArrival, lastCall.callDate)
    } else {
      tatLastCallToOutcome = calculateTat(lead.bufferArrival, lead.assignedDate || nowIso)
    }
  } else {
    if (lastCall?.callDate) {
      tatLastCallToOutcome = calculateTat(lastCall.callDate, nowIso)
    } else {
      tatLastCallToOutcome = calculateTat(lead.assignedDate || lead.bufferArrival, nowIso)
    }
  }

  const totalJourneyTat = isKserveNotQualified
    ? calculateTat(lead.bufferArrival, lead.stagingDate || lead.assignedDate || nowIso)
    : isDeleted
    ? calculateTat(lead.bufferArrival, lead.assignedDate || nowIso)
    : calculateTat(lead.bufferArrival, lead.convertedDate || lastCall?.callDate || lead.assignedDate || nowIso)

  // Current Ownership
  const currentOwner = isDeleted
    ? "Data Backup - Deleted"
    : isKserveNotQualified
    ? "KServe (Not Qualified)"
    : lead.currentHolder || lastCall?.agentName || lead.assignedTo || "Unassigned"
  const currentOwnerId = lastCall?.agentId || ""
  const totalCallCount = isDeleted || isKserveNotQualified ? 0 : Math.max(lead.totalFollowups, allFollowups.length)

  // Time elapsed since last call
  const timeSinceLastCall = lastCall?.callDate ? calculateTat(lastCall.callDate, nowIso) : "—"

  // Per-stage clear TAT delays (always resolved so every stage A..F shows its exact delay in red)
  const tatStageA = lead.assignedDate
    ? tatBufferToAssign
    : calculateTat(lead.bufferArrival, nowIso)
  const tatStageB =
    !isDirect && tatBufferToStaging !== "—"
      ? tatBufferToStaging
      : tatStageA
  const tatStageC = firstCall?.callDate
    ? tatAssignToFirstCall
    : isDeleted
    ? tatStageA
    : calculateTat(lead.assignedDate || lead.bufferArrival, nowIso)
  const tatStageD =
    intentFollowups.length > 0
      ? evalFollowups.length > 0
        ? calculateTat(intentFollowups[intentFollowups.length - 1].callDate, evalFollowups[0].callDate)
        : isClosed
        ? tatLastCallToOutcome
        : timeSinceLastCall
      : tatAssignToFirstCall !== "—"
      ? tatAssignToFirstCall
      : tatStageC
  const tatStageE =
    evalFollowups.length > 0
      ? isConverted && lead.convertedDate
        ? calculateTat(evalFollowups[evalFollowups.length - 1].callDate, lead.convertedDate)
        : isClosed
        ? tatLastCallToOutcome
        : calculateTat(evalFollowups[evalFollowups.length - 1].callDate, nowIso)
      : tatLastCallToOutcome !== "—"
      ? tatLastCallToOutcome
      : tatStageC
  const tatStageF = totalJourneyTat

  const hasEvaluation =
    !isDeleted &&
    !isKserveNotQualified &&
    (evalFollowups.length > 0 || isEvalDisposition(combinedStatusText))
  const hasIntent =
    !isDeleted &&
    !isKserveNotQualified &&
    (hasEvaluation || totalCallCount > 0 || /first\s*contact|sales\s*pitch|call\s*back|callback/.test(combinedStatusText))
  const isAssigned = !isDeleted && !isKserveNotQualified && !isKserveOnly && Boolean(lead.assignedTo) && !hasIntent && !isClosed
  const isRouting = !isDeleted && !isKserveNotQualified && (isKserveOnly || (!lead.assignedTo && Boolean(lead.bufferArrival))) && !isClosed

  // Current 6-Stage Funnel Number (1=A Awareness, 2=B Interest, 3=C Consideration, 4=D Intent, 5=E Evaluation, 6=F Purchase, 7=Deleted before assignment)
  const currentStageNumber = isDeletedBeforeAssign
    ? 7
    : isKserveNotQualified
    ? 2
    : isDeleted
    ? 3
    : isClosed
    ? 6
    : hasEvaluation
    ? 5
    : hasIntent
    ? 4
    : isAssigned
    ? 3
    : isRouting
    ? 2
    : 1

  // Accordion state: open Deleted card immediately for pre-assignment deleted leads, otherwise minimized by default
  const [activeStage, setActiveStage] = useState<number | null>(isDeletedBeforeAssign ? 7 : null)
  const [copiedKserveKey, setCopiedKserveKey] = useState<string>("")
  const [showKserveTranscript, setShowKserveTranscript] = useState<boolean>(false)

  const handleCopyValue = (val: string, key: string) => {
    if (!val) return
    navigator.clipboard?.writeText(val).catch(() => {})
    setCopiedKserveKey(key)
    setTimeout(() => {
      setCopiedKserveKey(prev => (prev === key ? "" : prev))
    }, 1800)
  }

  const toggleStage = (stageNum: number, fromTopBar = false) => {
    if (isDeletedBeforeAssign && stageNum !== 1 && stageNum !== 7) return
    if (isKserveNotQualified && stageNum > 2) return
    if (isDeleted && stageNum > 3) return
    setActiveStage(prev => {
      const next = prev === stageNum ? null : stageNum
      if (next !== null && fromTopBar && typeof document !== "undefined") {
        requestAnimationFrame(() => {
          document.getElementById(`journey-stage-card-${stageNum}`)?.scrollIntoView({
            behavior: "smooth",
            block: "nearest",
          })
        })
      }
      return next
    })
  }

  const renderTopBoxLiveOverlay = (stageNum: number, isDarkText = false) => {
    if (currentStageNumber !== stageNum) return null
    const isWonHere = isConverted && stageNum === 6
    const isEndedHere =
      (isDeletedBeforeAssign && stageNum === 7) ||
      (isKserveNotQualified && stageNum === 2) ||
      (isDeleted && stageNum === 3) ||
      (isClosed && !isConverted && stageNum === 6)
    return (
      <>
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/35 to-transparent animate-journey-box-sheen"
        />
        <span
          className={`mt-1 inline-flex items-center justify-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider shadow-xs animate-journey-live-badge ${
            isDarkText
              ? "bg-slate-950 text-amber-300 border border-slate-800"
              : "bg-black/35 text-amber-200 border border-white/40"
          }`}
        >
          <span className="relative flex h-1.5 w-1.5">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-300 opacity-90" />
            <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-amber-300" />
          </span>
          {isWonHere ? "WON HERE" : isEndedHere ? "ENDED HERE" : "LIVE HERE"}
        </span>
      </>
    )
  }

  const renderLiveStageCardBadge = (stageNum: number) => {
    if (currentStageNumber !== stageNum) return null
    const isWonHere = isConverted && stageNum === 6
    const isEndedHere =
      (isDeletedBeforeAssign && stageNum === 7) ||
      (isKserveNotQualified && stageNum === 2) ||
      (isDeleted && stageNum === 3) ||
      (isClosed && !isConverted && stageNum === 6)
    return (
      <span
        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wide border shadow-xs animate-journey-live-badge ${
          isWonHere
            ? "bg-emerald-600 text-white border-emerald-700"
            : isEndedHere
            ? "bg-rose-600 text-white border-rose-700"
            : "bg-red-600 text-white border-red-700"
        }`}
      >
        <span className="relative flex h-2 w-2">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-90" />
          <span className="relative inline-flex rounded-full h-2 w-2 bg-white" />
        </span>
        {isWonHere
          ? "Converted Here"
          : isEndedHere
          ? "Stopped / Ended Here"
          : "Live · Lead Stopped Here"}
      </span>
    )
  }

  const renderStageRedTatBadge = (label: string, tatValue: string) => (
    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-50 border border-red-300 text-[11px] font-extrabold text-red-700 shadow-2xs whitespace-nowrap">
      <Clock className="h-3 w-3 text-red-600 flex-shrink-0" />
      <span>{label}:</span>
      <strong className="text-red-800 underline decoration-red-400">{tatValue}</strong>
    </span>
  )

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent
        showCloseButton={false}
        className="w-[96vw] max-w-6xl sm:max-w-6xl lg:max-w-7xl h-[92vh] max-h-[92vh] flex flex-col p-0 rounded-2xl shadow-2xl border border-slate-700 bg-white overflow-hidden"
      >
        {/* Modal Fixed Header */}
        <div className="flex-shrink-0 bg-gradient-to-r from-[#130b2e] via-[#1c1142] to-[#231649] text-white p-4 sm:p-5 border-b border-white/10 shadow-md">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1.5 flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-xl sm:text-2xl font-black tracking-tight text-white truncate">
                  Lead Journey — {lead.clientName || lead.leadId}
                </h3>
                {isDeletedBeforeAssign ? (
                  <Badge className="bg-rose-500/20 text-rose-200 border border-rose-400/50 text-xs px-2.5 py-0.5 flex items-center gap-1.5 shadow-sm">
                    <XCircle className="h-3.5 w-3.5 text-rose-300" /> Data Backup - Deleted (Awareness → Deleted · Never Assigned)
                  </Badge>
                ) : isDeleted ? (
                  <Badge className="bg-rose-500/20 text-rose-200 border border-rose-400/50 text-xs px-2.5 py-0.5 flex items-center gap-1.5 shadow-sm">
                    <XCircle className="h-3.5 w-3.5 text-rose-300" /> Data Backup - Deleted (Ended at C · Consideration)
                  </Badge>
                ) : isKserveNotQualified ? (
                  <Badge className="bg-rose-500/20 text-rose-200 border border-rose-400/50 text-xs px-2.5 py-0.5 flex items-center gap-1.5 shadow-sm">
                    <XCircle className="h-3.5 w-3.5 text-rose-300" /> KServe Not Qualified (Ended at B · Interest)
                  </Badge>
                ) : isDirect ? (
                  <Badge className="bg-orange-500/25 text-orange-200 border border-orange-400/50 text-xs px-2.5 py-0.5 flex items-center gap-1.5 shadow-sm">
                    <Zap className="h-3.5 w-3.5 fill-orange-400 text-orange-400" /> Direct Route (Bypassed KServe)
                  </Badge>
                ) : (
                  <Badge className="bg-purple-500/20 text-purple-200 border border-purple-400/50 text-xs px-2.5 py-0.5 flex items-center gap-1.5">
                    <Bot className="h-3.5 w-3.5 text-purple-300" /> {isKserveOnly ? "KServe AI Voice Queue" : "KServe Voice Qualified"}
                  </Badge>
                )}
                {lead.finalStatus && !isDeleted && !isKserveNotQualified && (
                  <Badge className={`text-xs font-bold px-2.5 py-0.5 ${getFinalStatusColor(lead.finalStatus)}`}>
                    {lead.finalStatus}
                  </Badge>
                )}
              </div>
              <p className="text-xs text-slate-200 flex items-center gap-2 sm:gap-2.5 flex-wrap">
                <span><strong className="text-white">ID:</strong> {lead.leadId}</span>
                <span className="text-slate-400 font-light">|</span>
                <span><strong className="text-white">Phone:</strong> {lead.mobile || "—"}</span>
                {lead.category && (
                  <>
                    <span className="text-slate-400 font-light">|</span>
                    <span><strong className="text-white">Category:</strong> {lead.category}</span>
                  </>
                )}
                {lead.company && (
                  <>
                    <span className="text-slate-400 font-light">|</span>
                    <span><strong className="text-white">Company:</strong> {lead.company}</span>
                  </>
                )}
              </p>
            </div>

            <div className="flex items-center gap-2 flex-shrink-0">
              {onViewEnquiry && (
                <button
                  type="button"
                  onClick={onViewEnquiry}
                  className="px-3 py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/35 text-emerald-200 border border-emerald-400/40 text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-xs"
                  title="View full incoming enquiry details"
                >
                  <FileText className="h-3.5 w-3.5 text-emerald-300" />
                  <span>View Enquiry</span>
                </button>
              )}
              <button
                onClick={onClose}
                className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
                title="Close modal (Esc)"
                aria-label="Close"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          {/* Connected A -> F Funnel Color-Coded Lifecycle Pipeline */}
          <div className="mt-4 pt-3 border-t border-white/10">
            <div className="flex items-center justify-between text-xs mb-2.5 px-0.5 flex-wrap gap-2">
              <span className="font-bold text-white tracking-wide text-xs flex items-center gap-1.5">
                <Activity className="h-4 w-4 text-amber-300" />{" "}
                {isDeletedBeforeAssign ? "Funnel Lifecycle Pipeline (Awareness → Deleted)" : "Funnel Lifecycle Pipeline (Awareness → Purchase)"}
              </span>
              <span className={`text-xs font-bold ${isDeleted || isKserveNotQualified ? "text-rose-300" : "text-amber-300"}`}>
                Current:{" "}
                {isDeletedBeforeAssign
                  ? `A · Awareness → Deleted (${lead.leadOutcome || "Junk / Duplicate / Spam"} — Before Assignment)`
                  : isKserveNotQualified
                  ? "B · Interest — Ended (KServe Not Qualified)"
                  : isDeleted
                  ? "C · Consideration — Ended (Data Backup - Deleted)"
                  : isClosed
                  ? `F · Purchase (${isConverted ? "Converted" : lead.finalStatus || "Closed"})`
                  : hasEvaluation
                  ? `E · Evaluation — Meeting / Negotiation (${evalFollowups.length || totalCallCount} Calls)`
                  : hasIntent
                  ? `D · Intent — First Contact / Sales Pitch (${intentFollowups.length || totalCallCount} Calls)`
                  : isKserveOnly
                  ? "B · Interest — KServe AI Voice Queue"
                  : isAssigned
                  ? "C · Consideration — Sales Assigned"
                  : "A · Awareness — Buffer Arrival"}
              </span>
            </div>

            {/* 6 Color-Coded Funnel Stage Boxes: A (Red) -> B (Orange) -> C (Yellow) -> D (Green) -> E (Blue) -> F (Purple) */}
            <div className="flex items-center overflow-x-auto py-1.5 px-1 journey-scroll">
              {/* Box A: Awareness (Red #d61f26) */}
              <div
                onClick={() => toggleStage(1, true)}
                style={{
                  background: activeStage === 1
                    ? "linear-gradient(135deg, #ef4444, #991b1b)"
                    : "linear-gradient(135deg, #dc2626, #991b1b)",
                }}
                className={`relative overflow-hidden flex-1 min-w-[125px] px-2.5 py-2 rounded-xl text-center transition-all cursor-pointer select-none hover:brightness-110 active:scale-[0.98] text-white ${
                  currentStageNumber === 1
                    ? "animate-journey-current-box border-2 border-white"
                    : activeStage === 1
                    ? "border-2 border-white shadow-[0_0_18px_rgba(239,68,68,0.65)] scale-[1.02]"
                    : "border border-red-300/80 shadow-xs"
                }`}
              >
                <div className="flex items-center justify-center gap-1">
                  <span className="w-4 h-4 rounded-full bg-white text-[#b91c1c] text-[10px] font-black flex items-center justify-center flex-shrink-0">
                    A
                  </span>
                  <span className="font-extrabold text-xs">Awareness</span>
                </div>
                <span className="text-[10px] text-red-100 block truncate mt-0.5 font-medium">
                  Buffer Arrival
                </span>
                {renderTopBoxLiveOverlay(1)}
              </div>

              {/* Pre-assignment deleted leads: Awareness -> Deleted (no Interest / Consideration) */}
              {isDeletedBeforeAssign && (
                <>
                  <div
                    style={{ backgroundImage: "linear-gradient(90deg, #dc2626, #ffffff, #be123c, #dc2626)" }}
                    className="h-[4px] w-3 sm:w-6 flex-shrink-0 rounded-full animate-journey-connector"
                  />
                  <div
                    onClick={() => toggleStage(7, true)}
                    style={{ background: "linear-gradient(135deg, #be123c, #4c0519)" }}
                    className={`relative overflow-hidden flex-1 min-w-[170px] px-2.5 py-2 rounded-xl text-center transition-all cursor-pointer select-none hover:brightness-110 active:scale-[0.98] text-white ${
                      currentStageNumber === 7
                        ? "animate-journey-current-box border-2 border-white"
                        : "border-2 border-rose-300 shadow-[0_0_16px_rgba(251,113,133,0.5)]"
                    }`}
                  >
                    <div className="flex items-center justify-center gap-1">
                      <XCircle className="h-4 w-4 text-white flex-shrink-0" />
                      <span className="font-extrabold text-xs">Deleted (End)</span>
                    </div>
                    <span className="text-[10px] text-rose-100 block truncate mt-0.5 font-semibold">
                      Data Backup · {lead.leadOutcome || "Junk / Duplicate / Spam"}
                    </span>
                    {renderTopBoxLiveOverlay(7)}
                  </div>
                </>
              )}

              {!isDeletedBeforeAssign && (
              <>
              {/* Connector A -> B */}
              <div
                style={
                  currentStageNumber >= 2
                    ? { backgroundImage: "linear-gradient(90deg, #dc2626, #fde047, #f97316, #dc2626)" }
                    : undefined
                }
                className={`h-[4px] w-3 sm:w-4 flex-shrink-0 rounded-full ${
                  currentStageNumber >= 2 ? "animate-journey-connector" : "bg-orange-400/35"
                }`}
              />

              {/* Box B: Interest (Orange #f5821f) */}
              <div
                onClick={() => toggleStage(2, true)}
                style={{
                  background: isKserveNotQualified
                    ? "linear-gradient(135deg, #be123c, #881337)"
                    : currentStageNumber >= 2 || activeStage === 2
                    ? "linear-gradient(135deg, #fb923c, #c2410c)"
                    : "linear-gradient(135deg, rgba(249,115,22,0.35), rgba(194,65,12,0.35))",
                }}
                className={`relative overflow-hidden flex-1 min-w-[125px] px-2.5 py-2 rounded-xl text-center transition-all cursor-pointer select-none hover:brightness-110 active:scale-[0.98] text-white ${
                  currentStageNumber === 2
                    ? "animate-journey-current-box border-2 border-white"
                    : activeStage === 2
                    ? "border-2 border-white shadow-[0_0_18px_rgba(251,146,60,0.65)] scale-[1.02]"
                    : isKserveNotQualified
                    ? "border-2 border-rose-300 shadow-[0_0_16px_rgba(251,113,133,0.5)]"
                    : "border border-orange-300/80 shadow-xs"
                }`}
              >
                <div className="flex items-center justify-center gap-1">
                  <span className="w-4 h-4 rounded-full bg-white text-[#c2410c] text-[10px] font-black flex items-center justify-center flex-shrink-0">
                    B
                  </span>
                  <span className="font-extrabold text-xs">
                    {isKserveNotQualified ? "Not Qual. (End)" : "Interest"}
                  </span>
                </div>
                <span className="text-[10px] text-orange-50 block truncate mt-0.5 font-medium">
                  {isKserveNotQualified ? "KServe Ended" : isDirect ? "Direct Bypass" : "KServe AI"}
                </span>
                {renderTopBoxLiveOverlay(2)}
              </div>
              </>
              )}

              {/* Stage C ONLY appears when NOT KServe Not Qualified */}
              {!isKserveNotQualified && !isDeletedBeforeAssign && (
                <>
                  {/* Connector B -> C */}
                  <div
                    style={
                      currentStageNumber >= 3
                        ? { backgroundImage: "linear-gradient(90deg, #f97316, #ffffff, #facc15, #f97316)" }
                        : undefined
                    }
                    className={`h-[4px] w-3 sm:w-4 flex-shrink-0 rounded-full ${
                      currentStageNumber >= 3 ? "animate-journey-connector" : "bg-yellow-400/35"
                    }`}
                  />

                  {/* Box C: Consideration (Yellow / Gold #facc15) */}
                  <div
                    onClick={() => toggleStage(3, true)}
                    style={{
                      background: isDeleted
                        ? "linear-gradient(135deg, #be123c, #881337)"
                        : currentStageNumber >= 3 || activeStage === 3
                        ? "linear-gradient(135deg, #fde047, #eab308)"
                        : "linear-gradient(135deg, rgba(250,204,21,0.32), rgba(202,138,4,0.32))",
                    }}
                    className={`relative overflow-hidden flex-1 min-w-[130px] px-2.5 py-2 rounded-xl text-center transition-all cursor-pointer select-none hover:brightness-105 active:scale-[0.98] ${
                      isDeleted
                        ? "text-white border-2 border-rose-300 shadow-[0_0_16px_rgba(251,113,133,0.5)]"
                        : currentStageNumber >= 3 || activeStage === 3
                        ? "text-slate-950"
                        : "text-yellow-100"
                    } ${
                      currentStageNumber === 3
                        ? "animate-journey-current-box border-2 border-white"
                        : activeStage === 3
                        ? "border-2 border-white shadow-[0_0_18px_rgba(250,204,21,0.65)] scale-[1.02]"
                        : !isDeleted
                        ? "border border-yellow-300/85 shadow-xs"
                        : ""
                    }`}
                  >
                    <div className="flex items-center justify-center gap-1">
                      <span
                        className={`w-4 h-4 rounded-full text-[10px] font-black flex items-center justify-center flex-shrink-0 ${
                          isDeleted ? "bg-white text-rose-700" : "bg-slate-900 text-[#fde047]"
                        }`}
                      >
                        C
                      </span>
                      <span className="font-extrabold text-xs">
                        {isDeleted ? "Deleted (End)" : "Consideration"}
                      </span>
                    </div>
                    <span
                      className={`text-[10px] block truncate mt-0.5 font-semibold ${
                        isDeleted
                          ? "text-rose-100"
                          : currentStageNumber >= 3 || activeStage === 3
                          ? "text-slate-800"
                          : "text-yellow-100/85"
                      }`}
                    >
                      {isDeleted ? "Data Backup" : lead.assignedTo || "Sales Pending"}
                    </span>
                    {renderTopBoxLiveOverlay(3, !isDeleted)}
                  </div>
                </>
              )}

              {/* Stages D, E, F ONLY appear when NOT KServe Not Qualified AND NOT Data Backup - Deleted */}
              {!isKserveNotQualified && !isDeleted && (
                <>
                  {/* Connector C -> D */}
                  <div
                    style={
                      currentStageNumber >= 4
                        ? { backgroundImage: "linear-gradient(90deg, #facc15, #ffffff, #22c55e, #facc15)" }
                        : undefined
                    }
                    className={`h-[4px] w-3 sm:w-4 flex-shrink-0 rounded-full ${
                      currentStageNumber >= 4 ? "animate-journey-connector" : "bg-emerald-400/35"
                    }`}
                  />

                  {/* Box D: Intent (Green #2ea44f — First Contact - Sales Pitch) */}
                  <div
                    onClick={() => toggleStage(4, true)}
                    style={{
                      background:
                        currentStageNumber >= 4 || activeStage === 4
                          ? "linear-gradient(135deg, #22c55e, #15803d)"
                          : "linear-gradient(135deg, rgba(34,197,94,0.34), rgba(21,128,61,0.34))",
                    }}
                    className={`relative overflow-hidden flex-1 min-w-[130px] px-2.5 py-2 rounded-xl text-center transition-all cursor-pointer select-none hover:brightness-110 active:scale-[0.98] text-white ${
                      currentStageNumber === 4
                        ? "animate-journey-current-box border-2 border-white"
                        : activeStage === 4
                        ? "border-2 border-white shadow-[0_0_18px_rgba(34,197,94,0.65)] scale-[1.02]"
                        : "border border-emerald-300/80 shadow-xs"
                    }`}
                  >
                    <div className="flex items-center justify-center gap-1">
                      <span className="w-4 h-4 rounded-full bg-white text-[#15803d] text-[10px] font-black flex items-center justify-center flex-shrink-0">
                        D
                      </span>
                      <span className="font-extrabold text-xs">Intent</span>
                    </div>
                    <span className="text-[10px] text-emerald-50 block truncate mt-0.5 font-medium">
                      First Contact · {intentFollowups.length} Call{intentFollowups.length === 1 ? "" : "s"}
                    </span>
                    {renderTopBoxLiveOverlay(4)}
                  </div>

                  {/* Connector D -> E */}
                  <div
                    style={
                      currentStageNumber >= 5
                        ? { backgroundImage: "linear-gradient(90deg, #22c55e, #ffffff, #0284c7, #22c55e)" }
                        : undefined
                    }
                    className={`h-[4px] w-3 sm:w-4 flex-shrink-0 rounded-full ${
                      currentStageNumber >= 5 ? "animate-journey-connector" : "bg-sky-400/35"
                    }`}
                  />

                  {/* Box E: Evaluation (Blue #0284c7 — Meeting - Followup - Negotiation) */}
                  <div
                    onClick={() => toggleStage(5, true)}
                    style={{
                      background:
                        currentStageNumber >= 5 || activeStage === 5
                          ? "linear-gradient(135deg, #0ea5e9, #0369a1)"
                          : "linear-gradient(135deg, rgba(14,165,233,0.34), rgba(3,105,161,0.34))",
                    }}
                    className={`relative overflow-hidden flex-1 min-w-[132px] px-2.5 py-2 rounded-xl text-center transition-all cursor-pointer select-none hover:brightness-110 active:scale-[0.98] text-white ${
                      currentStageNumber === 5
                        ? "animate-journey-current-box border-2 border-white"
                        : activeStage === 5
                        ? "border-2 border-white shadow-[0_0_18px_rgba(56,189,248,0.65)] scale-[1.02]"
                        : "border border-sky-300/80 shadow-xs"
                    }`}
                  >
                    <div className="flex items-center justify-center gap-1">
                      <span className="w-4 h-4 rounded-full bg-white text-[#0369a1] text-[10px] font-black flex items-center justify-center flex-shrink-0">
                        E
                      </span>
                      <span className="font-extrabold text-xs">Evaluation</span>
                    </div>
                    <span className="text-[10px] text-sky-50 block truncate mt-0.5 font-medium">
                      Meeting/Followup · {evalFollowups.length}
                    </span>
                    {renderTopBoxLiveOverlay(5)}
                  </div>

                  {/* Connector E -> F */}
                  <div
                    style={
                      currentStageNumber >= 6
                        ? { backgroundImage: "linear-gradient(90deg, #0284c7, #ffffff, #a855f7, #0284c7)" }
                        : undefined
                    }
                    className={`h-[4px] w-3 sm:w-4 flex-shrink-0 rounded-full ${
                      currentStageNumber >= 6 ? "animate-journey-connector" : "bg-purple-400/35"
                    }`}
                  />

                  {/* Box F: Purchase (Purple #6d3b9e — Converted / Closing) */}
                  <div
                    onClick={() => toggleStage(6, true)}
                    style={{
                      background:
                        currentStageNumber >= 6 || activeStage === 6
                          ? "linear-gradient(135deg, #9333ea, #581c87)"
                          : "linear-gradient(135deg, rgba(147,51,234,0.36), rgba(88,28,135,0.36))",
                    }}
                    className={`relative overflow-hidden flex-1 min-w-[125px] px-2.5 py-2 rounded-xl text-center transition-all cursor-pointer select-none hover:brightness-110 active:scale-[0.98] text-white ${
                      currentStageNumber === 6
                        ? "animate-journey-current-box border-2 border-white"
                        : activeStage === 6
                        ? "border-2 border-white shadow-[0_0_18px_rgba(168,85,247,0.65)] scale-[1.02]"
                        : "border border-purple-300/80 shadow-xs"
                    }`}
                  >
                    <div className="flex items-center justify-center gap-1">
                      <span className="w-4 h-4 rounded-full bg-white text-[#6b21a8] text-[10px] font-black flex items-center justify-center flex-shrink-0">
                        F
                      </span>
                      <span className="font-extrabold text-xs">Purchase</span>
                    </div>
                    <span className="text-[10px] text-purple-100 block truncate mt-0.5 font-medium">
                      {isConverted ? "Converted ✓" : isClosed ? lead.finalStatus : "In Progress"}
                    </span>
                    {renderTopBoxLiveOverlay(6)}
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Single-Line Inline Metrics Bar */}
          <div className="mt-3 rounded-xl bg-white/[0.07] border border-white/15 px-3.5 py-2.5 flex flex-wrap lg:flex-nowrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-7 h-7 rounded-full bg-red-500/25 border border-red-400/40 flex items-center justify-center flex-shrink-0">
                <Clock className="h-3.5 w-3.5 text-red-300" />
              </span>
              <span className="text-xs text-slate-200 whitespace-nowrap">
                Total Journey TAT: <strong className="text-sm font-extrabold text-red-300 bg-red-500/20 border border-red-400/40 px-2 py-0.5 rounded-md ml-0.5">{totalJourneyTat}</strong>
              </span>
            </div>

            <div className="hidden lg:block w-px h-5 bg-white/15 flex-shrink-0" />

            <div className="flex items-center gap-2 min-w-0">
              <span className="w-7 h-7 rounded-full bg-indigo-500/25 border border-indigo-400/30 flex items-center justify-center flex-shrink-0">
                <User className="h-3.5 w-3.5 text-indigo-200" />
              </span>
              <span className="text-xs text-slate-200 truncate">
                Current Owner: <strong className="text-sm font-extrabold text-white ml-0.5">{currentOwner}</strong>
              </span>
            </div>

            <div className="hidden lg:block w-px h-5 bg-white/15 flex-shrink-0" />

            <div className="flex items-center gap-2 min-w-0">
              <span className="w-7 h-7 rounded-full bg-indigo-500/25 border border-indigo-400/30 flex items-center justify-center flex-shrink-0">
                <PhoneCall className="h-3.5 w-3.5 text-indigo-200" />
              </span>
              <span className="text-xs text-slate-200 whitespace-nowrap">
                Follow-up Calls: <strong className="text-sm font-extrabold text-white ml-0.5">{totalCallCount} calls</strong>
              </span>
            </div>

            <div className="hidden lg:block w-px h-5 bg-white/15 flex-shrink-0" />

            <div className="flex items-center gap-2 min-w-0">
              <span className="w-7 h-7 rounded-full bg-purple-500/25 border border-purple-400/30 flex items-center justify-center flex-shrink-0">
                <TrendingUp className="h-3.5 w-3.5 text-purple-300" />
              </span>
              <span className="text-xs text-slate-200 truncate">
                Final Outcome:{" "}
                <strong className={`text-sm font-extrabold ml-0.5 ${isDeleted || isKserveNotQualified ? "text-rose-300" : "text-emerald-300"}`}>
                  {isDeletedBeforeAssign
                    ? `Data Backup - Deleted (${lead.leadOutcome || "Filtered Before Assignment"})`
                    : isKserveNotQualified
                    ? "Not Qualified (Ended at B · Interest)"
                    : lead.finalStatus || (isKserveOnly ? "KServe Pending" : "Follow-up Open")}
                </strong>
              </span>
            </div>
          </div>
        </div>

        {/* Modal Scrollable Body — 6 Color-Coded Accordion Stages (A -> F) */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-50/70 journey-scroll">
          {lead.stuckAlert?.isStuck && (
            <div className={`mb-4 p-4 rounded-xl flex gap-3 items-start border shadow-sm ${
              lead.stuckAlert.severity === "high"
                ? "bg-red-50 border-red-200 text-red-900"
                : "bg-amber-50 border-amber-200 text-amber-900"
            }`}>
              <AlertCircle className={`h-5 w-5 mt-0.5 flex-shrink-0 ${lead.stuckAlert.severity === "high" ? "text-red-600" : "text-amber-600"}`} />
              <div>
                <p className="text-sm font-bold flex items-center gap-2">
                  <span>Journey Stuck Alert:</span>
                  <Badge className={lead.stuckAlert.severity === "high" ? "bg-red-200 text-red-800" : "bg-amber-200 text-amber-800"}>
                    {lead.stuckAlert.stuckStage}
                  </Badge>
                </p>
                <p className="text-xs text-slate-700 mt-1">{lead.stuckAlert.reason}</p>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between text-xs text-slate-500 mb-3 px-1 flex-wrap gap-2">
            <span className="font-semibold flex items-center gap-1.5 text-slate-600">
              <Info className="h-4 w-4 text-indigo-500" />
              {isDeletedBeforeAssign ? (
                <span>Yeh lead assign hone se pehle hi <strong>Data Backup - Deleted</strong> sheet mein gaya (Awareness → Deleted) — koi Interest/Consideration stage nahi hai.</span>
              ) : (
                <span>By default sabhi stages minimized hain. Kisi bhi stage ya <strong className="text-slate-800">[+]</strong> par click karke maximize karein (Awareness → Purchase).</span>
              )}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveStage(null)}
                disabled={activeStage === null}
                className={`text-xs font-bold px-3 py-1 rounded-lg border transition-all ${
                  activeStage !== null 
                    ? "bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-300 cursor-pointer shadow-xs" 
                    : "bg-slate-50 text-slate-400 border-slate-200 cursor-not-allowed"
                }`}
              >
                Minimize All
              </button>
            </div>
          </div>

          <div className="space-y-3">
            {/* ========================================================= */}
            {/* STAGE A: AWARENESS — BUFFER ARRIVAL (RED #d61f26)         */}
            {/* ========================================================= */}
            <div
              id="journey-stage-card-1"
              className={`rounded-xl border-l-4 border transition-all duration-200 overflow-hidden shadow-xs border-l-[#d61f26] ${
              currentStageNumber === 1
                ? "bg-white border-red-500 animate-journey-current-card"
                : activeStage === 1
                ? "bg-white border-red-400 ring-2 ring-red-100 shadow-md"
                : "bg-white border-red-200/80 hover:border-red-300"
            }`}>
              <div 
                onClick={() => toggleStage(1)}
                className={`p-3.5 sm:p-4 flex items-center justify-between gap-3 cursor-pointer select-none transition-colors ${
                  currentStageNumber === 1 ? "bg-red-50/75 hover:bg-red-100/75" : "bg-red-50/35 hover:bg-red-50/65"
                }`}
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <div className="relative w-9 h-9 rounded-full flex items-center justify-center text-white flex-shrink-0 font-black text-sm shadow-xs bg-[#d61f26]">
                    {currentStageNumber === 1 && (
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-65" />
                    )}
                    <span className="relative">A</span>
                  </div>
                  <Badge className="bg-[#d61f26] text-white border-red-700 text-[11px] font-extrabold px-2.5 justify-center py-0.5 mt-0.5 flex-shrink-0">
                    Awareness
                  </Badge>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className="text-sm font-bold text-slate-900">
                        Awareness — Buffer Arrival (Lead Ingestion)
                      </h4>
                      {renderLiveStageCardBadge(1)}
                      <span className="text-slate-300">|</span>
                      <span className="text-xs text-slate-600 inline-flex items-center gap-1 font-medium">
                        <Calendar className="h-3.5 w-3.5 text-red-500" />
                        {formatDate(lead.bufferArrival)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 truncate mt-1">
                      Source: <strong className="text-slate-800">{lead.dataSource || lead.leadSource || "Website"}</strong>
                      <span className="mx-2 text-slate-300">|</span>
                      Category: <strong className="text-slate-800">{lead.category || "—"}</strong>
                      <span className="mx-2 text-slate-300">|</span>
                      Company: <strong className="text-slate-800">{lead.company || "—"}</strong>
                      <span className="mx-2 text-slate-300">|</span>
                      <span className="text-red-600 font-bold">TAT Delay: <strong className="text-red-700 font-extrabold">{tatStageA}</strong></span>
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-shrink-0 flex-wrap justify-end">
                  {renderStageRedTatBadge("TAT Delay", tatStageA)}
                  <button 
                    type="button"
                    onClick={(e) => { e.stopPropagation(); toggleStage(1) }}
                    className={`flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-lg border transition-all ${
                      activeStage === 1
                        ? "bg-slate-100 text-slate-700 border-slate-300"
                        : "bg-red-50 text-red-700 border-red-200 hover:bg-red-100 shadow-xs"
                    }`}
                  >
                    {activeStage === 1 ? (
                      <>
                        <Minus className="h-3.5 w-3.5" />
                        <span>Minimize</span>
                      </>
                    ) : (
                      <>
                        <Plus className="h-3.5 w-3.5" />
                        <span>Maximize</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {activeStage === 1 && (
                <div className="p-4 sm:p-5 border-t border-red-100 bg-gradient-to-b from-red-50/30 to-white space-y-4">
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 text-xs">
                    <div className="bg-white p-3 rounded-lg border border-slate-200 shadow-xs">
                      <span className="text-slate-400 font-medium block mb-0.5">Buffer Arrival Date &amp; Time:</span>
                      <span className="font-bold text-slate-800">{formatDate(lead.bufferArrival)}</span>
                    </div>
                    {lead.enquiryDate && lead.enquiryDate !== lead.bufferArrival && (
                      <div className="bg-white p-3 rounded-lg border border-slate-200 shadow-xs">
                        <span className="text-slate-400 font-medium block mb-0.5">Enquiry Captured Time:</span>
                        <span className="font-bold text-slate-800">{formatDate(lead.enquiryDate)}</span>
                      </div>
                    )}
                    <div className="bg-white p-3 rounded-lg border border-slate-200 shadow-xs">
                      <span className="text-slate-400 font-medium block mb-0.5">Verified Lead Source:</span>
                      <span className="font-bold text-slate-800">{lead.verifiedSource || lead.leadSource || "Website / Organic"}</span>
                    </div>
                    {lead.dataSource && lead.dataSource !== (lead.verifiedSource || lead.leadSource) && (
                      <div className="bg-white p-3 rounded-lg border border-slate-200 shadow-xs">
                        <span className="text-slate-400 font-medium block mb-0.5">Raw Data Source:</span>
                        <span className="font-bold text-slate-800">{lead.dataSource}</span>
                      </div>
                    )}
                    <div className="bg-white p-3 rounded-lg border border-slate-200 shadow-xs">
                      <span className="text-slate-400 font-medium block mb-0.5">Lead Category:</span>
                      <span className="font-bold text-slate-800">{lead.category || "General"}</span>
                    </div>
                    <div className="bg-white p-3 rounded-lg border border-slate-200 shadow-xs">
                      <span className="text-slate-400 font-medium block mb-0.5">Company:</span>
                      <span className="font-bold text-slate-800">{lead.company || "—"}</span>
                    </div>
                    {lead.mobile && (
                      <div className="bg-white p-3 rounded-lg border border-slate-200 shadow-xs">
                        <span className="text-slate-400 font-medium block mb-0.5">Primary Contact:</span>
                        <span className="font-bold text-slate-800">{lead.mobile}</span>
                      </div>
                    )}
                    {lead.altMobile && (
                      <div className="bg-white p-3 rounded-lg border border-slate-200 shadow-xs">
                        <span className="text-slate-400 font-medium block mb-0.5">Alternate Mobile:</span>
                        <span className="font-bold text-slate-800">{lead.altMobile}</span>
                      </div>
                    )}
                    {lead.email && (
                      <div className="bg-white p-3 rounded-lg border border-slate-200 shadow-xs sm:col-span-2">
                        <span className="text-slate-400 font-medium block mb-0.5">Email ID:</span>
                        <span className="font-bold text-slate-800 break-all">{lead.email}</span>
                      </div>
                    )}
                    {lead.websiteName && (
                      <div className="bg-white p-3 rounded-lg border border-slate-200 shadow-xs">
                        <span className="text-slate-400 font-medium block mb-0.5">Website / Landing Source:</span>
                        <span className="font-bold text-slate-800 break-all">{lead.websiteName}</span>
                      </div>
                    )}
                    {(lead.preferredContact || lead.preferredContactTime) && (
                      <div className="bg-white p-3 rounded-lg border border-slate-200 shadow-xs">
                        <span className="text-slate-400 font-medium block mb-0.5">Preferred Contact / Time:</span>
                        <span className="font-bold text-slate-800">
                          {[lead.preferredContact, lead.preferredContactTime].filter(Boolean).join(" · ")}
                        </span>
                      </div>
                    )}
                    {(lead.enquiryCountry || lead.enquiryPriority) && (
                      <div className="bg-white p-3 rounded-lg border border-slate-200 shadow-xs">
                        <span className="text-slate-400 font-medium block mb-0.5">Country / Priority:</span>
                        <span className="font-bold text-slate-800">
                          {[lead.enquiryCountry, lead.enquiryPriority].filter(Boolean).join(" · ")}
                        </span>
                      </div>
                    )}
                  </div>

                  {(lead.enquirySubject || lead.conversationSummary || lead.enquiryNotes) && (
                    <div className="bg-white p-3.5 rounded-xl border border-red-200/80 shadow-xs space-y-2 text-xs">
                      {lead.enquirySubject && (
                        <div>
                          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                            Enquiry Subject:
                          </span>
                          <p className="font-bold text-slate-800 mt-0.5">{lead.enquirySubject}</p>
                        </div>
                      )}
                      {lead.conversationSummary && (
                        <div>
                          <span className="text-[10px] font-bold uppercase tracking-wider text-red-700 block">
                            Initial Enquiry / Conversation Summary:
                          </span>
                          <p className="text-slate-700 whitespace-pre-line leading-relaxed mt-0.5">{lead.conversationSummary}</p>
                        </div>
                      )}
                      {lead.enquiryNotes && (
                        <div>
                          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                            Raw Enquiry Notes:
                          </span>
                          <p className="text-slate-600 whitespace-pre-line leading-relaxed mt-0.5">{lead.enquiryNotes}</p>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex items-center justify-center pt-2">
                    <span className="text-xs font-bold text-red-700 bg-red-50 border border-red-300 px-3 py-1 rounded-full flex items-center gap-1.5 shadow-xs">
                      <Clock className="h-3.5 w-3.5 text-red-600" />
                      {isDeletedBeforeAssign
                        ? "Delay from Buffer Arrival to Deletion:"
                        : lead.assignedDate
                        ? "Delay from Ingestion to Sales Assignment:"
                        : "Unassigned Waiting TAT Delay:"}{" "}
                      <strong className="text-red-900 font-extrabold underline">{tatStageA}</strong>
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* ========================================================= */}
            {/* DELETED BEFORE ASSIGNMENT: AWARENESS -> DATA BACKUP       */}
            {/* ========================================================= */}
            {isDeletedBeforeAssign && (
            <div
              id="journey-stage-card-7"
              className={`rounded-xl border-l-4 border transition-all duration-200 overflow-hidden shadow-xs border-l-rose-700 ${
                currentStageNumber === 7
                  ? "bg-white border-rose-500 animate-journey-current-card"
                  : "bg-white border-rose-300"
              }`}
            >
              <div
                onClick={() => toggleStage(7)}
                className="p-3.5 sm:p-4 flex items-center justify-between gap-3 cursor-pointer select-none transition-colors bg-rose-50/70 hover:bg-rose-100/70"
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <div className="relative w-9 h-9 rounded-full flex items-center justify-center text-white flex-shrink-0 font-black text-sm shadow-xs bg-rose-700">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-65" />
                    <XCircle className="relative h-4 w-4" />
                  </div>
                  <Badge className="bg-rose-700 text-white border-rose-800 text-[11px] font-extrabold px-2.5 justify-center py-0.5 mt-0.5 flex-shrink-0">
                    Deleted
                  </Badge>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className="text-sm font-bold text-slate-900">
                        Deleted — Data Backup (Removed from Buffer Before Assignment)
                      </h4>
                      {renderLiveStageCardBadge(7)}
                      {lead.leadOutcome && (
                        <Badge className="bg-rose-100 text-rose-800 border border-rose-300 text-[10px] font-bold">
                          Outcome: {lead.leadOutcome}
                        </Badge>
                      )}
                      {lead.duplicateFlag && (
                        <Badge className="bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-bold">
                          Duplicate: {lead.duplicateFlag}
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 truncate mt-1">
                      Delete Reason: <strong className="text-rose-700">{lead.assignReason || "No actionable enquiry details"}</strong>
                      {" · "}
                      <span className="text-red-600 font-bold">Arrival → Deleted TAT: <strong className="text-red-700 font-extrabold">{tatStageA}</strong></span>
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-shrink-0 flex-wrap justify-end">
                  {renderStageRedTatBadge("Deletion TAT", tatStageA)}
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); toggleStage(7) }}
                    className={`flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-lg border transition-all ${
                      activeStage === 7
                        ? "bg-slate-100 text-slate-700 border-slate-300"
                        : "bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100 shadow-xs"
                    }`}
                  >
                    {activeStage === 7 ? (
                      <>
                        <Minus className="h-3.5 w-3.5" />
                        <span>Minimize</span>
                      </>
                    ) : (
                      <>
                        <Plus className="h-3.5 w-3.5" />
                        <span>Maximize</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {activeStage === 7 && (
                <div className="p-4 sm:p-5 border-t border-rose-100 bg-gradient-to-b from-rose-50/40 to-white space-y-4">
                  <div className="p-3.5 rounded-xl border border-rose-300 bg-rose-50/80 text-xs text-rose-900 flex items-start gap-2">
                    <AlertCircle className="h-4 w-4 text-rose-600 flex-shrink-0 mt-0.5" />
                    <p className="leading-relaxed">
                      Yeh lead Buffer (<strong>Awareness</strong>) se seedha <strong>Data Backup - Deleted</strong> sheet mein gaya hai.
                      Isse kabhi <strong>KServe (Interest)</strong> ya <strong>Sales (Consideration)</strong> ko assign nahi kiya gaya —
                      isliye aage ke stages (B → F) is journey mein nahi dikhaye gaye hain.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                    <div className="bg-white p-3 rounded-lg border border-slate-200 shadow-xs">
                      <span className="text-slate-400 font-medium block mb-0.5">Buffer Arrival:</span>
                      <span className="font-bold text-slate-800">{formatDate(lead.bufferArrival)}</span>
                    </div>
                    <div className="bg-white p-3 rounded-lg border border-slate-200 shadow-xs">
                      <span className="text-slate-400 font-medium block mb-0.5">Deleted On:</span>
                      <span className="font-bold text-slate-800">{formatDate(lead.assignedDate)}</span>
                    </div>
                    <div className="bg-white p-3 rounded-lg border border-slate-200 shadow-xs">
                      <span className="text-slate-400 font-medium block mb-0.5">AI Lead Outcome:</span>
                      <span className="font-bold text-rose-700">{lead.leadOutcome || "—"}</span>
                    </div>
                    <div className="bg-red-50/60 p-3 rounded-lg border border-red-200 shadow-xs">
                      <span className="text-red-600 font-semibold block mb-0.5">Arrival → Deletion TAT:</span>
                      <span className="font-extrabold text-red-700 text-sm">{tatStageA}</span>
                    </div>
                    {lead.duplicateFlag && (
                      <div className="bg-white p-3 rounded-lg border border-amber-200 shadow-xs">
                        <span className="text-slate-400 font-medium block mb-0.5">Duplicate Flag:</span>
                        <span className="font-bold text-amber-800">{lead.duplicateFlag}</span>
                      </div>
                    )}
                    <div className="bg-white p-3 rounded-lg border border-slate-200 shadow-xs">
                      <span className="text-slate-400 font-medium block mb-0.5">Moved To Sheet:</span>
                      <span className="font-bold text-slate-800">{lead.assignedTo || "Data Backup - Deleted"}</span>
                    </div>
                    <div className="bg-white p-3 rounded-lg border border-slate-200 shadow-xs">
                      <span className="text-slate-400 font-medium block mb-0.5">Source / Company:</span>
                      <span className="font-bold text-slate-800">
                        {[lead.dataSource || lead.leadSource, lead.company].filter(Boolean).join(" · ") || "—"}
                      </span>
                    </div>
                    {lead.enquiryIvrUrl && (
                      <div className="bg-white p-3 rounded-lg border border-slate-200 shadow-xs">
                        <span className="text-slate-400 font-medium block mb-0.5">IVR / Voicemail:</span>
                        <a
                          href={
                            lead.enquiryIvrUrl.startsWith("http://")
                              ? `/api/recording?url=${encodeURIComponent(lead.enquiryIvrUrl)}`
                              : lead.enquiryIvrUrl
                          }
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-700 hover:underline"
                        >
                          <Volume2 className="h-3 w-3" /> Listen Recording
                        </a>
                      </div>
                    )}
                  </div>

                  <div className="p-3.5 rounded-xl bg-white border border-rose-200 shadow-xs text-xs space-y-2">
                    <div>
                      <span className="text-[10px] font-extrabold uppercase tracking-wider text-rose-800 block">
                        Reason for Deletion:
                      </span>
                      <p className="text-slate-800 font-semibold leading-relaxed mt-0.5">
                        {lead.assignReason || "Deleted in Buffer (No actionable enquiry details)"}
                      </p>
                    </div>
                    {lead.conversationSummary && (
                      <div className="pt-2 border-t border-rose-100">
                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 block">
                          Enquiry / AI Conversation Summary:
                        </span>
                        <p className="text-slate-700 whitespace-pre-line leading-relaxed mt-0.5">{lead.conversationSummary}</p>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-center pt-1">
                    <span className="text-xs font-bold text-red-800 bg-red-50 border border-red-300 px-3 py-1 rounded-full flex items-center gap-1.5 shadow-xs">
                      <XCircle className="h-3.5 w-3.5 text-red-600" />
                      Journey Ended: Awareness → Data Backup - Deleted (TAT: <strong className="text-red-950 underline">{tatStageA}</strong>)
                    </span>
                  </div>
                </div>
              )}
            </div>
            )}

            {!isDeletedBeforeAssign && (
            <>
            {/* ========================================================= */}
            {/* STAGE B: INTEREST — ROUTING & QUALIFICATION (ORANGE)      */}
            {/* ========================================================= */}
            <div
              id="journey-stage-card-2"
              className={`rounded-xl border-l-4 border transition-all duration-200 overflow-hidden shadow-xs border-l-[#f5821f] ${
              currentStageNumber === 2
                ? "bg-white border-red-500 animate-journey-current-card"
                : activeStage === 2
                ? isKserveNotQualified
                  ? "bg-white border-rose-400 ring-2 ring-rose-100 shadow-md"
                  : "bg-white border-orange-400 ring-2 ring-orange-100 shadow-md"
                : "bg-white border-orange-200/85 hover:border-orange-300"
            }`}>
              <div 
                onClick={() => toggleStage(2)}
                className={`p-3.5 sm:p-4 flex items-center justify-between gap-3 cursor-pointer select-none transition-colors ${
                  isKserveNotQualified
                    ? "bg-rose-50/60 hover:bg-rose-50/80"
                    : currentStageNumber === 2
                    ? "bg-orange-100/65 hover:bg-orange-100/85"
                    : "bg-orange-50/40 hover:bg-orange-50/70"
                }`}
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <div className={`relative w-9 h-9 rounded-full flex items-center justify-center text-white flex-shrink-0 font-black text-sm shadow-xs ${
                    isKserveNotQualified ? "bg-rose-600" : "bg-[#f5821f]"
                  }`}>
                    {currentStageNumber === 2 && (
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-orange-400 opacity-65" />
                    )}
                    <span className="relative">B</span>
                  </div>
                  <Badge className={`text-[11px] font-extrabold px-2.5 justify-center py-0.5 mt-0.5 flex-shrink-0 ${
                    isKserveNotQualified
                      ? "bg-rose-600 text-white border-rose-700"
                      : "bg-[#f5821f] text-white border-orange-600"
                  }`}>
                    Interest
                  </Badge>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className="text-sm font-bold text-slate-900">
                        {isKserveNotQualified
                          ? "Interest — KServe AI Voice Not Qualified (Journey Ended)"
                          : `Interest — Routing Decision (${isDirect ? "Direct Route" : "KServe AI Voice"})`}
                      </h4>
                      {renderLiveStageCardBadge(2)}
                      {isDirect ? (
                        <Badge className="bg-orange-100 text-orange-900 border border-orange-300 text-[10px] font-bold">
                          ⚡ Skipped AI Calling
                        </Badge>
                      ) : (
                        getKserveStatusBadge(lead.kserveStatus, lead.kserveRoute)
                      )}
                    </div>
                    <p className="text-xs text-slate-500 truncate mt-1">
                      <span className="text-red-600 font-bold">Routing TAT Delay: <strong className="text-red-700 font-extrabold">{tatStageB}</strong></span>
                      {" · "}
                      {isDirect
                        ? "Directly forwarded to sales dialer"
                        : `KServe ID: ${lead.kserveLeadId || "Pending Dial"} · Agent: ${lead.kserveAgentName || "KServe AI Bot"}${lead.kserveDisposition ? ` · Outcome: ${lead.kserveDisposition}` : ""}`}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-shrink-0 flex-wrap justify-end">
                  {renderStageRedTatBadge("TAT Delay", tatStageB)}
                  <button 
                    type="button"
                    onClick={(e) => { e.stopPropagation(); toggleStage(2) }}
                    className={`flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-lg border transition-all ${
                      activeStage === 2
                        ? "bg-slate-100 text-slate-700 border-slate-300"
                        : "bg-orange-50 text-orange-800 border-orange-200 hover:bg-orange-100 shadow-xs"
                    }`}
                  >
                    {activeStage === 2 ? (
                      <>
                        <Minus className="h-3.5 w-3.5" />
                        <span>Minimize</span>
                      </>
                    ) : (
                      <>
                        <Plus className="h-3.5 w-3.5" />
                        <span>Maximize</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {activeStage === 2 && (
                <div className="p-4 sm:p-5 border-t border-orange-100 bg-gradient-to-b from-orange-50/30 to-white space-y-4">
                  {isDirect ? (
                    <div className="p-4 rounded-xl border border-orange-300 bg-gradient-to-br from-orange-50/80 via-amber-50/50 to-orange-50/60 shadow-xs space-y-3">
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <div className="flex items-center gap-2">
                          <span className="flex h-2.5 w-2.5 relative">
                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-orange-400 opacity-75" />
                            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-orange-500" />
                          </span>
                          <span className="text-xs font-extrabold uppercase tracking-wider text-orange-900">
                            Direct Route Highway (AI Queue Bypassed)
                          </span>
                        </div>
                        <Badge className="bg-[#f5821f] text-white font-bold text-xs shadow-xs flex items-center gap-1">
                          <Zap className="h-3 w-3 fill-white" /> Bypassed KServe AI Voice
                        </Badge>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center py-1">
                        <div className="md:col-span-4 border-2 border-dashed border-slate-300 bg-white/90 rounded-xl p-3 text-center opacity-75">
                          <Badge variant="outline" className="text-[10px] font-bold bg-slate-100 text-slate-600 border-slate-300 mb-1">
                            🚫 SKIPPED / NOT VISITED
                          </Badge>
                          <div className="flex items-center justify-center gap-1.5 text-slate-600 font-semibold text-xs mt-1">
                            <Bot className="h-4 w-4 text-slate-400" /> KServe Voice Queue
                          </div>
                          <p className="text-[11px] text-slate-500 mt-1">
                            0 AI calls triggered (KServe ID: Not Applicable — Direct Route).
                          </p>
                        </div>

                        <div className="md:col-span-4 flex flex-col items-center justify-center px-1">
                          <div className="w-full relative flex items-center justify-center">
                            <svg className="w-full h-18 overflow-visible" viewBox="0 0 160 70" fill="none">
                              <defs>
                                <linearGradient id="curveGradient2" x1="0%" y1="0%" x2="100%" y2="0%">
                                  <stop offset="0%" stopColor="#d61f26" />
                                  <stop offset="50%" stopColor="#f5821f" />
                                  <stop offset="100%" stopColor="#eab308" />
                                </linearGradient>
                              </defs>
                              <path
                                d="M 10 15 C 60 5, 80 65, 145 35"
                                stroke="url(#curveGradient2)"
                                strokeWidth="3.5"
                                strokeLinecap="round"
                                className="animate-dash-flow"
                              />
                              <polygon points="144,28 156,36 142,42" fill="#eab308" />
                            </svg>
                          </div>
                          <div className="bg-red-50 border border-red-300 px-3 py-1 rounded-full shadow-xs text-center -mt-2">
                            <span className="text-[11px] font-extrabold text-red-700 flex items-center justify-center gap-1">
                              <Clock className="h-3 w-3 text-red-600" />
                              Routing Delay TAT: <span className="underline decoration-red-500 text-red-900">{tatStageB}</span>
                            </span>
                          </div>
                        </div>

                        <div className="md:col-span-4 bg-white border border-emerald-300 rounded-xl p-3 shadow-xs">
                          <div className="flex items-center gap-1.5 text-emerald-800 font-bold text-xs mb-1">
                            <Sparkles className="h-4 w-4 text-emerald-600" /> Direct to Sales Agent / Queue
                          </div>
                          <p className="text-[11px] text-slate-700 font-semibold mb-1">
                            Target: <span className="text-emerald-900 font-extrabold">{lead.assignedTo || "Pending Assignment"}</span>
                          </p>
                          <p className="text-[11px] text-slate-600 leading-snug">
                            <span className="font-semibold text-slate-800">Reason:</span>{" "}
                            {lead.assignReason || "Sent directly to sales dialer (Mobile Available & Call Preferred)"}
                          </p>
                        </div>
                      </div>

                      {lead.conversationSummary && (
                        <div className="bg-white/95 p-3 rounded-xl border border-orange-200 text-xs">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-orange-800 block mb-0.5">
                            Enquiry / Routing Summary:
                          </span>
                          <p className="text-slate-700 whitespace-pre-line leading-relaxed">{lead.conversationSummary}</p>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="bg-white border border-orange-200 rounded-xl p-4 shadow-xs space-y-3.5">
                      {/* Header Row */}
                      <div className="flex items-center justify-between flex-wrap gap-2 pb-2 border-b border-orange-100">
                        <div className="flex items-center gap-2 flex-wrap">
                          <Bot className="h-4 w-4 text-orange-600" />
                          <span className="font-extrabold text-xs sm:text-sm text-orange-950">
                            KServe AI Voice Call, Summary &amp; Remarks
                          </span>
                          {(lead.kserveAttemptCount || 0) > 0 && (
                            <Badge variant="outline" className="text-[10px] font-bold text-orange-800 bg-orange-50 border-orange-200">
                              {lead.kserveAttemptCount} AI Call Attempt{lead.kserveAttemptCount === 1 ? "" : "s"}
                            </Badge>
                          )}
                        </div>
                        <div className="flex items-center gap-2 flex-wrap">
                          {lead.kserveRecordingUrl && (
                            <a
                              href={
                                lead.kserveRecordingUrl.startsWith("http://")
                                  ? `/api/recording?url=${encodeURIComponent(lead.kserveRecordingUrl)}`
                                  : lead.kserveRecordingUrl
                              }
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 px-2.5 py-1 rounded-full transition-colors shadow-2xs"
                            >
                              <Volume2 className="h-3 w-3 text-indigo-600" /> Listen KServe Audio
                            </a>
                          )}
                          {lead.kserveTranscriptUrl && (
                            <a
                              href={lead.kserveTranscriptUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 px-2.5 py-1 rounded-full transition-colors shadow-2xs"
                            >
                              <ExternalLink className="h-3 w-3 text-slate-600" /> Transcript Sheet
                            </a>
                          )}
                          {getKserveStatusBadge(lead.kserveStatus, lead.kserveRoute)}
                        </div>
                      </div>

                      {/* Prominent KServe ID + Call Sub ID Row */}
                      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 text-xs">
                        <div className="lg:col-span-8 bg-orange-50/60 p-3 rounded-xl border border-orange-200/90 flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <span className="text-[10px] font-extrabold uppercase tracking-wider text-orange-800 block mb-0.5">
                              KServe ID (AI Voice Lead ID):
                            </span>
                            {lead.kserveLeadId ? (
                              <span className="font-mono font-bold text-slate-900 text-xs break-all select-all">
                                {lead.kserveLeadId}
                              </span>
                            ) : (
                              <span className="font-semibold text-amber-800 text-xs">
                                Awaiting KServe Dial Generation (Initial Lead ID: <span className="font-mono">{lead.leadId}</span>)
                              </span>
                            )}
                          </div>
                          {lead.kserveLeadId && (
                            <button
                              type="button"
                              onClick={() => handleCopyValue(lead.kserveLeadId || "", "kserve-id")}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white hover:bg-orange-100 text-orange-900 border border-orange-300 text-[10px] font-bold transition-colors flex-shrink-0 cursor-pointer shadow-2xs"
                              title="Copy KServe ID"
                            >
                              {copiedKserveKey === "kserve-id" ? (
                                <>
                                  <Check className="h-3 w-3 text-emerald-600" />
                                  <span className="text-emerald-700">Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3 w-3 text-orange-700" />
                                  <span>Copy ID</span>
                                </>
                              )}
                            </button>
                          )}
                        </div>

                        <div className="lg:col-span-4 bg-slate-50 p-3 rounded-xl border border-slate-200 flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 block mb-0.5">
                              KServe Call Sub ID / Record:
                            </span>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-mono font-extrabold text-slate-900 text-xs">
                                {lead.kserveCallSubId || "—"}
                              </span>
                              {lead.kserveRecordId && (
                                <Badge variant="outline" className="text-[10px] font-mono text-slate-600 border-slate-300 bg-white">
                                  #{lead.kserveRecordId}
                                </Badge>
                              )}
                            </div>
                          </div>
                          {lead.kserveCallSubId && (
                            <button
                              type="button"
                              onClick={() => handleCopyValue(lead.kserveCallSubId || "", "kserve-sub")}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-[10px] font-bold transition-colors flex-shrink-0 cursor-pointer"
                              title="Copy Call Sub ID"
                            >
                              {copiedKserveKey === "kserve-sub" ? (
                                <Check className="h-3 w-3 text-emerald-600" />
                              ) : (
                                <Copy className="h-3 w-3 text-slate-500" />
                              )}
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Metadata Grid */}
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 text-xs">
                        <div className="bg-slate-50/80 p-2.5 rounded-lg border border-slate-200/80">
                          <span className="text-slate-400 font-medium block mb-0.5">KServe Agent:</span>
                          <span className="font-bold text-slate-800">{lead.kserveAgentName || "Automated AI Bot"}</span>
                        </div>
                        <div className="bg-slate-50/80 p-2.5 rounded-lg border border-slate-200/80">
                          <span className="text-slate-400 font-medium block mb-0.5">KServe Call Date &amp; Time:</span>
                          <span className="font-bold text-slate-800">
                            {formatDate(lead.kserveCallStartTime || lead.stagingDate)}
                          </span>
                        </div>
                        <div className="bg-slate-50/80 p-2.5 rounded-lg border border-slate-200/80">
                          <span className="text-slate-400 font-medium block mb-0.5">Call Status &amp; Duration:</span>
                          <span className="font-bold text-slate-800 capitalize">
                            {lead.kserveCallStatus || "Queued"}
                            {lead.kserveCallDuration ? ` · ${lead.kserveCallDuration}` : ""}
                          </span>
                        </div>
                        <div className="bg-red-50/70 p-2.5 rounded-lg border border-red-200">
                          <span className="text-red-600 font-semibold block mb-0.5">Processing TAT Delay:</span>
                          <span className="font-extrabold text-red-700">{tatStageB}</span>
                        </div>
                        <div className="bg-slate-50/80 p-2.5 rounded-lg border border-slate-200/80">
                          <span className="text-slate-400 font-medium block mb-0.5">KServe Disposition / Outcome:</span>
                          <span className="font-bold text-slate-800">
                            {lead.kserveFinalOutcome || lead.kserveDisposition || "—"}
                          </span>
                        </div>
                        {lead.kserveCallEndReason && (
                          <div className="bg-slate-50/80 p-2.5 rounded-lg border border-slate-200/80">
                            <span className="text-slate-400 font-medium block mb-0.5">Call End Reason:</span>
                            <span className="font-bold text-slate-800">{lead.kserveCallEndReason}</span>
                          </div>
                        )}
                        {(lead.kserveCustomerIntent || lead.kserveEngagement) && (
                          <div className="bg-slate-50/80 p-2.5 rounded-lg border border-slate-200/80">
                            <span className="text-slate-400 font-medium block mb-0.5">Intent / Engagement:</span>
                            <span className="font-bold text-slate-800 capitalize">
                              {[
                                lead.kserveCustomerIntent ? `Intent: ${lead.kserveCustomerIntent}` : "",
                                lead.kserveEngagement ? `Engagement: ${lead.kserveEngagement}` : "",
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </span>
                          </div>
                        )}
                        {(lead.kserveNextAssigned || lead.kserveTargetChannel || lead.kserveServiceCategory) && (
                          <div className="bg-slate-50/80 p-2.5 rounded-lg border border-slate-200/80">
                            <span className="text-slate-400 font-medium block mb-0.5">KServe Routed To:</span>
                            <span className="font-bold text-slate-800">
                              {[lead.kserveNextAssigned, lead.kserveTargetChannel, lead.kserveServiceCategory]
                                .filter(Boolean)
                                .join(" · ")}
                            </span>
                          </div>
                        )}
                      </div>

                      {/* KServe AI Call Summary + KServe Remarks / Additional Notes */}
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs pt-0.5">
                        <div className="p-3.5 rounded-xl bg-orange-50/55 border border-orange-200/90 space-y-1.5">
                          <div className="flex items-center gap-1.5 text-orange-900 font-extrabold text-[11px] uppercase tracking-wider">
                            <Sparkles className="h-3.5 w-3.5 text-orange-600 flex-shrink-0" />
                            <span>KServe AI Call Summary</span>
                          </div>
                          {lead.kserveSummary ? (
                            <p className="text-slate-800 whitespace-pre-line leading-relaxed font-medium">
                              {lead.kserveSummary}
                            </p>
                          ) : lead.conversationSummary ? (
                            <div>
                              <p className="text-slate-700 whitespace-pre-line leading-relaxed">
                                {lead.conversationSummary}
                              </p>
                              <span className="text-[10px] text-slate-400 italic block mt-1">
                                (Showing initial enquiry summary — KServe AI voice summary not yet generated)
                              </span>
                            </div>
                          ) : (
                            <p className="text-slate-400 italic">
                              No KServe AI call summary generated yet (call pending or unanswered).
                            </p>
                          )}
                        </div>

                        <div className="p-3.5 rounded-xl bg-amber-50/55 border border-amber-200/90 space-y-2">
                          <div className="flex items-center gap-1.5 text-amber-950 font-extrabold text-[11px] uppercase tracking-wider">
                            <MessageSquare className="h-3.5 w-3.5 text-amber-600 flex-shrink-0" />
                            <span>KServe Remarks &amp; Customer Notes</span>
                          </div>
                          {lead.kserveRemarks ? (
                            <p className="text-slate-800 whitespace-pre-line leading-relaxed font-medium">
                              {lead.kserveRemarks}
                            </p>
                          ) : (
                            <p className="text-slate-500 italic">
                              {lead.kserveSummary
                                ? "No separate manual remarks — full context captured in KServe AI Call Summary."
                                : lead.assignReason || "No KServe remarks recorded yet."}
                            </p>
                          )}
                          {lead.kserveNextAction && (
                            <div className="pt-1.5 border-t border-amber-200/80">
                              <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-800 block">
                                KServe Recommended Next Action:
                              </span>
                              <p className="text-slate-800 font-semibold mt-0.5 leading-snug">
                                {lead.kserveNextAction}
                              </p>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Collapsible KServe Call Transcript Snippet */}
                      {lead.kserveTranscript && (
                        <div className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50/70">
                          <button
                            type="button"
                            onClick={() => setShowKserveTranscript(prev => !prev)}
                            className="w-full px-3.5 py-2 flex items-center justify-between text-xs font-bold text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                          >
                            <span className="flex items-center gap-1.5">
                              <FileText className="h-3.5 w-3.5 text-orange-600" />
                              KServe Voice Call Transcript
                            </span>
                            <span className="text-[11px] text-orange-700 font-extrabold">
                              {showKserveTranscript ? "Hide Transcript ▲" : "View Transcript ▼"}
                            </span>
                          </button>
                          {showKserveTranscript && (
                            <div className="p-3.5 border-t border-slate-200 bg-white max-h-52 overflow-y-auto text-xs text-slate-700 whitespace-pre-line leading-relaxed font-normal">
                              {lead.kserveTranscript}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Multi-attempt KServe Dial History when > 1 attempt exists */}
                      {lead.kserveAttempts && lead.kserveAttempts.length > 1 && (
                        <div className="pt-1 space-y-2">
                          <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 block">
                            All KServe AI Dial Attempts ({lead.kserveAttempts.length}):
                          </span>
                          <div className="space-y-2">
                            {lead.kserveAttempts.map((att, idx) => (
                              <div
                                key={att.id || `${att.kserveLeadId}-${idx}`}
                                className="p-2.5 rounded-lg border border-slate-200 bg-slate-50/75 text-xs space-y-1"
                              >
                                <div className="flex items-center justify-between flex-wrap gap-2">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <Badge variant="outline" className="text-[10px] font-bold bg-white border-orange-200 text-orange-800">
                                      Attempt #{lead.kserveAttempts!.length - idx}
                                    </Badge>
                                    <span className="font-mono text-[11px] font-bold text-slate-800 break-all">
                                      KServe ID: {att.kserveLeadId || "—"}
                                    </span>
                                    {att.callSubId && (
                                      <Badge variant="outline" className="text-[10px] font-mono bg-white text-slate-600 border-slate-300">
                                        Sub: {att.callSubId}
                                      </Badge>
                                    )}
                                  </div>
                                  <span className="text-[11px] text-slate-500 font-medium">
                                    {formatDate(att.callDate)}{att.duration ? ` · ${att.duration}` : ""}
                                  </span>
                                </div>
                                <div className="text-[11px] text-slate-600">
                                  Outcome: <strong className="text-slate-800">{att.disposition || att.callStatus || "—"}</strong>
                                  {att.qualification ? ` · Qualification: ${att.qualification}` : ""}
                                </div>
                                {(att.remarks || att.summary) && (
                                  <p className="text-[11px] text-slate-700 whitespace-pre-line pt-0.5">
                                    {att.remarks || att.summary}
                                  </p>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex items-center justify-center pt-1">
                    {isKserveNotQualified ? (
                      <span className="text-xs font-bold text-red-800 bg-red-50 border border-red-300 px-3 py-1 rounded-full flex items-center gap-1.5 shadow-xs">
                        <XCircle className="h-3.5 w-3.5 text-red-600" />
                        KServe Marked Not Qualified — Journey Ended at B · Interest (TAT Delay: <strong className="text-red-950 underline">{tatStageB}</strong>)
                      </span>
                    ) : (
                      <span className="text-xs font-bold text-red-700 bg-red-50 border border-red-300 px-3 py-1 rounded-full flex items-center gap-1.5 shadow-xs">
                        <Clock className="h-3.5 w-3.5 text-red-600" />
                        Delay to Sales Assignment: <strong className="text-red-900 font-extrabold underline">{tatStageA}</strong>
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>
            </>
            )}

            {/* ========================================================= */}
            {/* STAGE C: CONSIDERATION — SALES ASSIGNMENT (YELLOW #facc15)*/}
            {/* ========================================================= */}
            {!isKserveNotQualified && !isDeletedBeforeAssign && (
            <div
              id="journey-stage-card-3"
              className={`rounded-xl border-l-4 border transition-all duration-200 overflow-hidden shadow-xs border-l-[#eab308] ${
              currentStageNumber === 3
                ? "bg-white border-red-500 animate-journey-current-card"
                : activeStage === 3
                ? "bg-white border-yellow-400 ring-2 ring-yellow-100 shadow-md"
                : "bg-white border-yellow-300/80 hover:border-yellow-400"
            }`}>
              <div 
                onClick={() => toggleStage(3)}
                className={`p-3.5 sm:p-4 flex items-center justify-between gap-3 cursor-pointer select-none transition-colors ${
                  isDeleted
                    ? "bg-rose-50/60 hover:bg-rose-50/80"
                    : currentStageNumber === 3
                    ? "bg-yellow-100/70 hover:bg-yellow-100/90"
                    : "bg-yellow-50/45 hover:bg-yellow-50/75"
                }`}
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <div className={`relative w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 font-black text-sm shadow-xs ${
                    isDeleted ? "bg-rose-600 text-white" : "bg-[#facc15] text-slate-950 border border-yellow-500/40"
                  }`}>
                    {currentStageNumber === 3 && (
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-65" />
                    )}
                    <span className="relative">C</span>
                  </div>
                  <Badge className={`text-[11px] font-extrabold px-2.5 justify-center py-0.5 mt-0.5 flex-shrink-0 ${
                    isDeleted
                      ? "bg-rose-600 text-white border-rose-700"
                      : "bg-[#facc15] text-slate-950 border-yellow-500"
                  }`}>
                    Consideration
                  </Badge>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className="text-sm font-bold text-slate-900">
                        {isDeleted
                          ? "Consideration — Data Backup - Deleted (Journey Ended)"
                          : isKserveOnly
                          ? "Consideration — KServe AI Routing (Awaiting Sales Handoff)"
                          : "Consideration — Sales Assignment"}
                      </h4>
                      {renderLiveStageCardBadge(3)}
                      <Badge
                        variant="outline"
                        className={`text-[10px] font-bold ${
                          isDeleted
                            ? "text-rose-700 bg-rose-50 border-rose-200"
                            : "text-amber-900 bg-yellow-100 border-yellow-300"
                        }`}
                      >
                        {isDeleted ? "✕ Deleted" : isKserveOnly ? `🤖 ${lead.assignedTo || "KServe"}` : `👤 ${lead.assignedTo || "Unassigned"}`}
                      </Badge>
                      <span className="text-slate-300">|</span>
                      <span className="text-xs text-slate-600 inline-flex items-center gap-1 font-medium">
                        <Calendar className="h-3.5 w-3.5 text-amber-500" />
                        {formatDate(lead.assignedDate)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 truncate mt-1">
                      {isDeleted ? (
                        <>Delete Reason: <strong className="text-rose-700">{lead.assignReason || "No actionable enquiry details"}</strong> · <span className="text-red-600 font-bold">TAT Delay: <strong className="text-red-700 font-extrabold">{tatStageC}</strong></span></>
                      ) : isKserveOnly ? (
                        <>Sent to KServe: <strong className="text-amber-800">{formatDate(lead.assignedDate)}</strong> · <span className="text-red-600 font-bold">Waiting TAT Delay: <strong className="text-red-700 font-extrabold">{tatStageC}</strong></span></>
                      ) : (
                        <>Assigned On: <strong className="text-slate-800">{formatDate(lead.assignedDate)}</strong> · <span className="text-red-600 font-bold">{firstCall ? "1st Call TAT Delay:" : "Pending Call TAT Delay:"} <strong className="text-red-700 font-extrabold">{tatStageC}</strong></span></>
                      )}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-shrink-0 flex-wrap justify-end">
                  {renderStageRedTatBadge(firstCall ? "1st Call Delay" : "TAT Delay", tatStageC)}
                  <button 
                    type="button"
                    onClick={(e) => { e.stopPropagation(); toggleStage(3) }}
                    className={`flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-lg border transition-all ${
                      activeStage === 3
                        ? "bg-slate-100 text-slate-700 border-slate-300"
                        : "bg-yellow-50 text-amber-900 border-yellow-300 hover:bg-yellow-100 shadow-xs"
                    }`}
                  >
                    {activeStage === 3 ? (
                      <>
                        <Minus className="h-3.5 w-3.5" />
                        <span>Minimize</span>
                      </>
                    ) : (
                      <>
                        <Plus className="h-3.5 w-3.5" />
                        <span>Maximize</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {activeStage === 3 && (
                <div className="p-4 sm:p-5 border-t border-yellow-200/70 bg-gradient-to-b from-yellow-50/35 to-white space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                    <div className="bg-white p-3 rounded-lg border border-slate-200 shadow-xs">
                      <span className="text-slate-400 font-medium block mb-0.5">Assigned Sales Agent / Queue:</span>
                      <span className="font-extrabold text-slate-900 text-sm flex items-center gap-1.5">
                        <User className="h-4 w-4 text-amber-600" />
                        {lead.assignedTo || "Not yet assigned"}
                      </span>
                    </div>
                    <div className="bg-white p-3 rounded-lg border border-slate-200 shadow-xs">
                      <span className="text-slate-400 font-medium block mb-0.5">Assignment Timestamp:</span>
                      <span className="font-bold text-slate-800">{formatDate(lead.assignedDate)}</span>
                    </div>
                    <div className="bg-red-50/60 p-3 rounded-lg border border-red-200 shadow-xs">
                      <span className="text-red-600 font-semibold block mb-0.5">{firstCall ? "Delay to 1st Outreach Call:" : "Waiting Delay Since Assignment:"}</span>
                      <span className="font-extrabold text-red-700 text-sm">{tatStageC}</span>
                    </div>
                    {!isDeleted && (lead.salesPerson || lead.currentHolder) && (
                      <div className="bg-white p-3 rounded-lg border border-slate-200 shadow-xs">
                        <span className="text-slate-400 font-medium block mb-0.5">Current Active Owner / Sales Person:</span>
                        <span className="font-bold text-slate-800">{lead.salesPerson || lead.currentHolder}</span>
                      </div>
                    )}
                    {lead.bufferSheetName && (
                      <div className="bg-white p-3 rounded-lg border border-slate-200 shadow-xs">
                        <span className="text-slate-400 font-medium block mb-0.5">Buffer Sheet / Campaign:</span>
                        <span className="font-bold text-slate-800">{lead.bufferSheetName}</span>
                      </div>
                    )}
                    {lead.sentStatus && (
                      <div className="bg-white p-3 rounded-lg border border-slate-200 shadow-xs">
                        <span className="text-slate-400 font-medium block mb-0.5">Sent / Sync Status:</span>
                        <span className="font-bold text-slate-800">
                          {formatDate(lead.sentStatus) !== "—" ? formatDate(lead.sentStatus) : lead.sentStatus}
                        </span>
                      </div>
                    )}
                    {lead.assignReason && (
                      <div className={`p-3 rounded-lg border shadow-xs sm:col-span-2 lg:col-span-3 ${isDeleted ? "bg-rose-50/70 border-rose-200" : "bg-white border-slate-200"}`}>
                        <span className={`font-semibold block mb-0.5 ${isDeleted ? "text-rose-700" : "text-slate-400"}`}>
                          {isDeleted ? "Reason for Deletion (Data Backup - Deleted):" : "Assignment Reason / Policy:"}
                        </span>
                        <p className={`font-medium leading-relaxed ${isDeleted ? "text-rose-900" : "text-slate-700"}`}>{lead.assignReason}</p>
                      </div>
                    )}
                  </div>

                  {isDeleted ? (
                    <div className="flex items-center justify-center pt-1">
                      <span className="text-xs font-bold text-red-800 bg-red-50 border border-red-300 px-3 py-1 rounded-full flex items-center gap-1.5 shadow-xs">
                        <XCircle className="h-3.5 w-3.5 text-red-600" />
                        Data Backup - Deleted — Journey Ended at C · Consideration (TAT Delay: <strong className="text-red-950 underline">{tatStageC}</strong>)
                      </span>
                    </div>
                  ) : (
                    <div className="flex items-center justify-center pt-1">
                      <span className="text-xs font-bold text-red-700 bg-red-50 border border-red-300 px-3 py-1 rounded-full flex items-center gap-1.5 shadow-xs">
                        <Clock className="h-3.5 w-3.5 text-red-600" />
                        {firstCall ? "Assignment → 1st Follow-up Call Delay:" : "Pending 1st Sales Call Waiting Delay:"}{" "}
                        <strong className="text-red-900 font-extrabold underline">{tatStageC}</strong>
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>
            )}

            {/* ========================================================= */}
            {/* STAGES D, E, F: ONLY WHEN NOT DELETED & NOT KSERVE NQ     */}
            {/* ========================================================= */}
            {!isKserveNotQualified && !isDeleted && (
            <>
            {/* ========================================================= */}
            {/* STAGE D: INTENT — FIRST CONTACT - SALES PITCH (GREEN)     */}
            {/* ========================================================= */}
            <div
              id="journey-stage-card-4"
              className={`rounded-xl border-l-4 border transition-all duration-200 overflow-hidden shadow-xs border-l-[#2ea44f] ${
              currentStageNumber === 4
                ? "bg-white border-red-500 animate-journey-current-card"
                : activeStage === 4
                ? "bg-white border-emerald-400 ring-2 ring-emerald-100 shadow-md"
                : "bg-white border-emerald-200/85 hover:border-emerald-300"
            }`}>
              <div 
                onClick={() => toggleStage(4)}
                className={`p-3.5 sm:p-4 flex items-center justify-between gap-3 cursor-pointer select-none transition-colors ${
                  currentStageNumber === 4 ? "bg-emerald-100/65 hover:bg-emerald-100/85" : "bg-emerald-50/40 hover:bg-emerald-50/70"
                }`}
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <div className="relative w-9 h-9 rounded-full flex items-center justify-center text-white flex-shrink-0 font-black text-sm shadow-xs bg-[#2ea44f]">
                    {currentStageNumber === 4 && (
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-65" />
                    )}
                    <span className="relative">D</span>
                  </div>
                  <Badge className="bg-[#2ea44f] text-white border-emerald-700 text-[11px] font-extrabold px-2.5 justify-center py-0.5 mt-0.5 flex-shrink-0">
                    Intent
                  </Badge>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className="text-sm font-bold text-slate-900">
                        Intent — First Contact - Sales Pitch
                      </h4>
                      {renderLiveStageCardBadge(4)}
                      <Badge className="bg-emerald-100 text-emerald-900 border border-emerald-300 text-[10px] font-bold">
                        📞 {intentFollowups.length} Initial / Pitch Call{intentFollowups.length === 1 ? "" : "s"}
                      </Badge>
                    </div>
                    <p className="text-xs text-slate-500 truncate mt-1">
                      Currently With: <strong className="text-slate-800">{currentOwner}</strong> · <span className="text-red-600 font-bold">1st Call Delay: <strong className="text-red-700 font-extrabold">{tatAssignToFirstCall !== "—" ? tatAssignToFirstCall : tatStageC}</strong></span> · <span className="text-red-600 font-bold">Stage TAT Delay: <strong className="text-red-700 font-extrabold">{tatStageD}</strong></span>
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-shrink-0 flex-wrap justify-end">
                  {renderStageRedTatBadge("TAT Delay", tatStageD)}
                  <button 
                    type="button"
                    onClick={(e) => { e.stopPropagation(); toggleStage(4) }}
                    className={`flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-lg border transition-all ${
                      activeStage === 4
                        ? "bg-slate-100 text-slate-700 border-slate-300"
                        : "bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100 shadow-xs"
                    }`}
                  >
                    {activeStage === 4 ? (
                      <>
                        <Minus className="h-3.5 w-3.5" />
                        <span>Minimize</span>
                      </>
                    ) : (
                      <>
                        <Plus className="h-3.5 w-3.5" />
                        <span>Maximize</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {activeStage === 4 && (
                <div className="p-4 sm:p-5 border-t border-emerald-100 bg-gradient-to-b from-emerald-50/30 to-white space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 p-4 bg-gradient-to-br from-slate-50 to-emerald-50/45 rounded-xl border border-emerald-200/70 shadow-xs">
                    <div className="space-y-1">
                      <span className="text-[10px] uppercase font-bold tracking-wider text-slate-500 flex items-center gap-1">
                        <User className="h-3 w-3 text-emerald-600" /> Currently With (Agent)
                      </span>
                      <p className="text-sm font-extrabold text-slate-800 flex items-center gap-1">
                        {currentOwner}
                        {currentOwnerId && (
                          <span className="text-[10px] font-normal text-slate-500 bg-slate-200 px-1.5 py-0.2 rounded">
                            #{currentOwnerId}
                          </span>
                        )}
                      </p>
                      <span className="text-[11px] text-slate-500">
                        {lead.assignedTo && lead.assignedTo !== currentOwner ? `Queue: ${lead.assignedTo}` : "Active sales owner"}
                      </span>
                    </div>

                    <div className="space-y-1">
                      <span className="text-[10px] uppercase font-bold tracking-wider text-slate-500 flex items-center gap-1">
                        <Phone className="h-3 w-3 text-emerald-600" /> Pitch / Outreach Calls
                      </span>
                      <p className="text-sm font-extrabold text-slate-800">
                        {intentFollowups.length} of {totalCallCount} Total Call{totalCallCount === 1 ? "" : "s"}
                      </p>
                      <span className="text-[11px] text-slate-500">First Contact - Sales Pitch stage</span>
                    </div>

                    <div className="space-y-1">
                      <span className="text-[10px] uppercase font-bold tracking-wider text-slate-500 flex items-center gap-1">
                        <Tag className="h-3 w-3 text-emerald-600" /> Latest Disposition
                      </span>
                      <div>
                        <Badge className="text-xs font-bold bg-emerald-100 text-emerald-800 border-emerald-200">
                          {intentFollowups[intentFollowups.length - 1]?.disposition || lastCall?.disposition || lead.latestDisposition || "Pending"}
                        </Badge>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <span className="text-[10px] uppercase font-bold tracking-wider text-red-600 flex items-center gap-1">
                        <Clock className="h-3 w-3 text-red-600" /> Delay Since Last Call
                      </span>
                      <p className="text-sm font-extrabold text-red-700">{timeSinceLastCall}</p>
                      <span className="text-[11px] text-red-600 font-bold">
                        {tatAssignToFirstCall !== "—" ? `1st Call Delay: ${tatAssignToFirstCall}` : `Waiting Delay: ${tatStageC}`}
                      </span>
                    </div>
                  </div>

                  {intentFollowups.length === 0 ? (
                    <div className="text-center py-6 bg-slate-50 rounded-xl border border-dashed border-slate-200">
                      <PhoneCall className="h-7 w-7 text-slate-300 mx-auto mb-1.5" />
                      <p className="text-xs font-semibold text-slate-600">
                        {evalFollowups.length > 0
                          ? `Lead progressed directly into Evaluation (${evalFollowups.length} Meeting/Followup/Negotiation call${evalFollowups.length === 1 ? "" : "s"} logged in Stage E below).`
                          : "No First Contact - Sales Pitch calls logged yet."}
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3 pt-1">
                      <div className="flex items-center justify-between text-xs text-slate-500 font-semibold px-1">
                        <span>Intent Call History — First Contact / Sales Pitch ({intentFollowups.length} calls)</span>
                        <span className="text-[11px] text-slate-400">Oldest to Newest</span>
                      </div>
                      {intentFollowups.map((fu, idx) =>
                        renderJourneyCallCard(fu, idx, idx > 0 ? intentFollowups[idx - 1] : null)
                      )}
                    </div>
                  )}

                  <div className="flex items-center justify-center pt-2">
                    <span className="text-xs font-bold text-red-700 bg-red-50 border border-red-300 px-3 py-1 rounded-full flex items-center gap-1.5 shadow-xs">
                      <Clock className="h-3.5 w-3.5 text-red-600" />
                      Stage D Intent TAT Delay: <strong className="text-red-900 font-extrabold underline">{tatStageD}</strong>
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* ========================================================= */}
            {/* STAGE E: EVALUATION — MEETING / FOLLOWUP / NEGOTIATION    */}
            {/* ========================================================= */}
            <div
              id="journey-stage-card-5"
              className={`rounded-xl border-l-4 border transition-all duration-200 overflow-hidden shadow-xs border-l-[#0284c7] ${
              currentStageNumber === 5
                ? "bg-white border-red-500 animate-journey-current-card"
                : activeStage === 5
                ? "bg-white border-sky-400 ring-2 ring-sky-100 shadow-md"
                : "bg-white border-sky-200/85 hover:border-sky-300"
            }`}>
              <div 
                onClick={() => toggleStage(5)}
                className={`p-3.5 sm:p-4 flex items-center justify-between gap-3 cursor-pointer select-none transition-colors ${
                  currentStageNumber === 5 ? "bg-sky-100/65 hover:bg-sky-100/85" : "bg-sky-50/40 hover:bg-sky-50/70"
                }`}
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <div className="relative w-9 h-9 rounded-full flex items-center justify-center text-white flex-shrink-0 font-black text-sm shadow-xs bg-[#0284c7]">
                    {currentStageNumber === 5 && (
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-sky-400 opacity-65" />
                    )}
                    <span className="relative">E</span>
                  </div>
                  <Badge className="bg-[#0284c7] text-white border-sky-700 text-[11px] font-extrabold px-2.5 justify-center py-0.5 mt-0.5 flex-shrink-0">
                    Evaluation
                  </Badge>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className="text-sm font-bold text-slate-900">
                        Evaluation — Meeting - Followup - Negotiation
                      </h4>
                      {renderLiveStageCardBadge(5)}
                      <Badge className="bg-sky-100 text-sky-900 border border-sky-300 text-[10px] font-bold">
                        🤝 {evalFollowups.length} Evaluation Follow-up{evalFollowups.length === 1 ? "" : "s"}
                      </Badge>
                    </div>
                    <p className="text-xs text-slate-500 truncate mt-1">
                      <span className="text-red-600 font-bold">Evaluation TAT Delay: <strong className="text-red-700 font-extrabold">{tatStageE}</strong></span> · {evalFollowups.length > 0 ? `Latest Eval: ${formatDate(evalFollowups[evalFollowups.length - 1].callDate)}` : "Awaiting Meeting / Follow-up / Negotiation"}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-shrink-0 flex-wrap justify-end">
                  {renderStageRedTatBadge("TAT Delay", tatStageE)}
                  <button 
                    type="button"
                    onClick={(e) => { e.stopPropagation(); toggleStage(5) }}
                    className={`flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-lg border transition-all ${
                      activeStage === 5
                        ? "bg-slate-100 text-slate-700 border-slate-300"
                        : "bg-sky-50 text-sky-800 border-sky-200 hover:bg-sky-100 shadow-xs"
                    }`}
                  >
                    {activeStage === 5 ? (
                      <>
                        <Minus className="h-3.5 w-3.5" />
                        <span>Minimize</span>
                      </>
                    ) : (
                      <>
                        <Plus className="h-3.5 w-3.5" />
                        <span>Maximize</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {activeStage === 5 && (
                <div className="p-4 sm:p-5 border-t border-sky-100 bg-gradient-to-b from-sky-50/30 to-white space-y-4">
                  {evalFollowups.length === 0 ? (
                    <div className="text-center py-6 bg-slate-50 rounded-xl border border-dashed border-slate-200">
                      <PhoneCall className="h-7 w-7 text-slate-300 mx-auto mb-1.5" />
                      <p className="text-xs font-semibold text-slate-600">
                        No Meeting - Followup - Negotiation interactions recorded yet.
                      </p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        When sales enters Meeting-Followup-Negotiation or Doctor Consultation, those follow-ups appear here.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3 pt-1">
                      <div className="flex items-center justify-between text-xs text-slate-500 font-semibold px-1">
                        <span>Evaluation Timeline — Meeting / Followup / Negotiation ({evalFollowups.length} calls)</span>
                        <span className="text-[11px] text-slate-400">Oldest to Newest</span>
                      </div>
                      {evalFollowups.map((fu, idx) =>
                        renderJourneyCallCard(fu, idx, idx > 0 ? evalFollowups[idx - 1] : null)
                      )}
                    </div>
                  )}

                  <div className="flex items-center justify-center pt-2">
                    <span className="text-xs font-bold text-red-700 bg-red-50 border border-red-300 px-3 py-1 rounded-full flex items-center gap-1.5 shadow-xs">
                      <Clock className="h-3.5 w-3.5 text-red-600" />
                      Last Call → Final Outcome TAT Delay: <strong className="text-red-900 font-extrabold underline">{tatStageE}</strong>
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* ========================================================= */}
            {/* STAGE F: PURCHASE — FINAL CLOSING & CONVERSION (PURPLE)   */}
            {/* ========================================================= */}
            <div
              id="journey-stage-card-6"
              className={`rounded-xl border-l-4 border transition-all duration-200 overflow-hidden shadow-xs border-l-[#6d3b9e] ${
              currentStageNumber === 6
                ? "bg-white border-red-500 animate-journey-current-card"
                : activeStage === 6
                ? "bg-white border-purple-400 ring-2 ring-purple-100 shadow-md"
                : "bg-white border-purple-200/85 hover:border-purple-300"
            }`}>
              <div 
                onClick={() => toggleStage(6)}
                className={`p-3.5 sm:p-4 flex items-center justify-between gap-3 cursor-pointer select-none transition-colors ${
                  currentStageNumber === 6 ? "bg-purple-100/65 hover:bg-purple-100/85" : "bg-purple-50/40 hover:bg-purple-50/70"
                }`}
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <div className="relative w-9 h-9 rounded-full flex items-center justify-center text-white flex-shrink-0 font-black text-sm shadow-xs bg-[#6d3b9e]">
                    {currentStageNumber === 6 && (
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-purple-400 opacity-65" />
                    )}
                    <span className="relative">F</span>
                  </div>
                  <Badge className="bg-[#6d3b9e] text-white border-purple-800 text-[11px] font-extrabold px-2.5 justify-center py-0.5 mt-0.5 flex-shrink-0">
                    Purchase
                  </Badge>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className="text-sm font-bold text-slate-900">
                        {isConverted ? "Purchase — Deal Converted & Won" : isClosed ? "Purchase — Final Closing Outcome" : "Purchase — Current Closing Status"}
                      </h4>
                      {renderLiveStageCardBadge(6)}
                      <Badge className={`text-[10px] font-bold px-2 py-0.5 ${getFinalStatusColor(lead.finalStatus)}`}>
                        {lead.finalStatus || "Follow-up In Progress"}
                      </Badge>
                      {lead.conversionAmount && lead.conversionAmount > 0 && (
                        <Badge className="bg-emerald-600 text-white text-[10px] font-extrabold">
                          ₹{lead.conversionAmount.toLocaleString("en-IN")}
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 truncate mt-1">
                      <span className="text-red-600 font-bold">Total Pipeline TAT Delay: <strong className="text-red-700 font-extrabold">{tatStageF}</strong></span> · {lead.convertedDate ? `Closed on: ${formatDate(lead.convertedDate)}` : "Pending final purchase outcome"}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-shrink-0 flex-wrap justify-end">
                  {renderStageRedTatBadge("Total TAT", tatStageF)}
                  <button 
                    type="button"
                    onClick={(e) => { e.stopPropagation(); toggleStage(6) }}
                    className={`flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-lg border transition-all ${
                      activeStage === 6
                        ? "bg-slate-100 text-slate-700 border-slate-300"
                        : "bg-purple-50 text-purple-800 border-purple-200 hover:bg-purple-100 shadow-xs"
                    }`}
                  >
                    {activeStage === 6 ? (
                      <>
                        <Minus className="h-3.5 w-3.5" />
                        <span>Minimize</span>
                      </>
                    ) : (
                      <>
                        <Plus className="h-3.5 w-3.5" />
                        <span>Maximize</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {activeStage === 6 && (
                <div className="p-4 sm:p-5 border-t border-purple-100 bg-gradient-to-b from-purple-50/30 to-white space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div className="bg-white p-3.5 rounded-lg border border-slate-200 shadow-xs">
                      <span className="text-slate-400 font-medium block mb-1">Purchase / Journey Outcome:</span>
                      <Badge className={`text-xs font-bold px-2.5 py-1 ${getFinalStatusColor(lead.finalStatus)}`}>
                        {lead.finalStatus || "Follow-up In Progress"}
                      </Badge>
                    </div>

                    <div className="bg-white p-3.5 rounded-lg border border-slate-200 shadow-xs">
                      <span className="text-slate-400 font-medium block mb-1">Deal Converted Value:</span>
                      {isConverted ? (
                        <span className="font-black text-emerald-700 text-base">
                          Converted{lead.conversionAmount && lead.conversionAmount > 0 ? ` (₹${lead.conversionAmount.toLocaleString("en-IN")})` : ""}
                        </span>
                      ) : !isColdOrRejected && (hasEvaluation || /negoti|meeting|followup|follow-up|doctor\s*consult|proposal|quot/.test(combinedStatusText)) ? (
                        <span className="text-sky-700 font-bold">In Negotiation</span>
                      ) : (
                        <span className="text-slate-700 font-semibold">Not Converted</span>
                      )}
                    </div>

                    <div className="bg-red-50/60 p-3.5 rounded-lg border border-red-200 shadow-xs">
                      <span className="text-red-600 font-semibold block mb-1">Total Pipeline Journey TAT Delay:</span>
                      <span className="font-extrabold text-red-700 text-base flex items-center gap-1">
                        <Clock className="h-4 w-4 text-red-600" />
                        {tatStageF}
                      </span>
                    </div>

                    <div className="bg-white p-3 rounded-lg border border-slate-200 shadow-xs">
                      <span className="text-slate-400 font-medium block mb-0.5">Closing / Active Sales Person:</span>
                      <span className="font-bold text-slate-800">{lead.salesPerson || currentOwner || "—"}</span>
                    </div>

                    {lead.orderTakenBy && (
                      <div className="bg-white p-3 rounded-lg border border-slate-200 shadow-xs">
                        <span className="text-slate-400 font-medium block mb-0.5">Order Taken By:</span>
                        <span className="font-bold text-slate-800">{lead.orderTakenBy}</span>
                      </div>
                    )}

                    {lead.orderSavedStatus && (
                      <div className="bg-white p-3 rounded-lg border border-slate-200 shadow-xs">
                        <span className="text-slate-400 font-medium block mb-0.5">Order / Sales Saved Status:</span>
                        <span className="font-bold text-slate-800">{lead.orderSavedStatus}</span>
                      </div>
                    )}
                  </div>

                  {lead.convertedDate && (
                    <div className="p-3 bg-purple-50 rounded-lg border border-purple-200 text-xs text-purple-950 flex items-center justify-between">
                      <span className="font-semibold">Deal Conversion Date:</span>
                      <span className="font-bold">{formatDate(lead.convertedDate)}</span>
                    </div>
                  )}

                  {lead.latestRemarks && (
                    <div className="p-3.5 bg-white rounded-xl border border-purple-200/85 shadow-xs text-xs space-y-1">
                      <span className="text-[10px] font-extrabold uppercase tracking-wider text-purple-800 block">
                        Latest Sales / Closing Disposition Remarks:
                      </span>
                      <p className="text-slate-700 whitespace-pre-line leading-relaxed">{lead.latestRemarks}</p>
                    </div>
                  )}
                </div>
              )}
            </div>
            </>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function getPresetDisplayName(preset: string): string {
  switch (preset) {
    case "today": return "Today"
    case "yesterday": return "Yesterday"
    case "last7days": return "Last 7 Days"
    case "thisMonth": return "This Month"
    case "lastMonth": return "Last Month"
    case "custom": return "Custom Range"
    default: return "Today"
  }
}

function AnimatedNumber({ value }: { value: number }) {
  const [display, setDisplay] = useState(value)
  const prevRef = useRef(value)

  useEffect(() => {
    const startVal = prevRef.current
    const endVal = value
    if (startVal === endVal) {
      setDisplay(endVal)
      return
    }
    let rafId = 0
    const duration = 450
    const startTime = performance.now()
    const step = (now: number) => {
      const progress = Math.min(1, (now - startTime) / duration)
      const eased = 1 - Math.pow(1 - progress, 3)
      setDisplay(Math.round(startVal + (endVal - startVal) * eased))
      if (progress < 1) {
        rafId = requestAnimationFrame(step)
      } else {
        prevRef.current = endVal
      }
    }
    rafId = requestAnimationFrame(step)
    return () => cancelAnimationFrame(rafId)
  }, [value])

  return <>{display.toLocaleString("en-IN")}</>
}

interface KpiSplitBoxItem {
  label: string
  value: number
  boxClass: string
  valueClass: string
  dotClass?: string
}

function computeClientKpiSummary(leads: LeadJourney[]): LeadKpiSummary {
  const zeroMetric = (n: number): KpiMetric => ({ current: n, previous: 0, delta: 0, pctChange: 0 })
  let unassigned = 0
  let deleted = 0
  let assignedKserve = 0
  let assignedSales = 0
  let untouchedKserve = 0
  let untouchedSales = 0
  let converted = 0
  let cold = 0
  let underFollowup = 0

  for (const r of leads) {
    const asg = (r.assignedTo || "").trim()
    if (!asg) {
      unassigned++
      continue
    }
    if (r.isDeleted || /data\s*backup.*delete|deleted/i.test(asg)) {
      deleted++
      continue
    }
    const isKserveQueue = asg.toLowerCase() === "kserve"
    if (isKserveQueue) assignedKserve++
    else assignedSales++

    const kQual = (r.kserveStatus || "").trim().toLowerCase()
    const kDone = isKserveQueue && Boolean(kQual && kQual !== "pending" && kQual !== "direct route")
    const hasHumanCall = (r.totalFollowups || 0) > 0 || Boolean((r.latestDisposition || "").trim() && !isKserveQueue)
    const isConv =
      r.leadStatus === "Converted" ||
      (r.conversionAmount || 0) > 0 ||
      Boolean(r.convertedDate)

    if (!isConv && !hasHumanCall && !kDone) {
      if (isKserveQueue) untouchedKserve++
      else untouchedSales++
      continue
    }

    if (isConv) {
      converted++
    } else if (r.leadStatus === "Cold" || r.isKserveNotQualified) {
      cold++
    } else {
      underFollowup++
    }
  }

  const assigned = assignedKserve + assignedSales
  const untouched = untouchedKserve + untouchedSales
  const contacted = converted + cold + underFollowup

  return {
    comparisonLabel: "Search Scope",
    totalLeads: zeroMetric(leads.length),
    deletedLeadsCount: deleted,
    unassignedLeads: zeroMetric(unassigned),
    assignedLeads: zeroMetric(assigned),
    assignedSplit: { kserve: assignedKserve, salesTeam: assignedSales },
    untouchedLeads: zeroMetric(untouched),
    untouchedSplit: { kserve: untouchedKserve, salesTeam: untouchedSales },
    contactedLeads: zeroMetric(contacted),
    contactedSplit: { converted, cold, underFollowup },
    convertedLeads: zeroMetric(converted),
  }
}

function HeaderKpiCard({
  title,
  caption,
  metric,
  comparisonLabel,
  icon,
  accent,
  invertTrend = false,
  subLabel,
  splitItems,
  hideComparison = false,
  className = "",
  loading = false,
  delayMs = 0,
}: {
  title: string
  caption?: string
  metric?: KpiMetric
  comparisonLabel?: string
  icon: React.ReactNode
  accent: "blue" | "rose" | "indigo" | "emerald" | "amber"
  invertTrend?: boolean
  subLabel?: string
  splitItems?: KpiSplitBoxItem[]
  hideComparison?: boolean
  className?: string
  loading?: boolean
  delayMs?: number
}) {
  const styles = {
    blue: {
      card: "from-blue-50/90 via-white to-white border-blue-200/80 hover:border-blue-300",
      iconBg: "bg-blue-600 text-white shadow-blue-200",
      bar: "bg-blue-500",
    },
    rose: {
      card: "from-rose-50/90 via-white to-white border-rose-200/80 hover:border-rose-300",
      iconBg: "bg-rose-600 text-white shadow-rose-200",
      bar: "bg-rose-500",
    },
    indigo: {
      card: "from-indigo-50/90 via-white to-white border-indigo-200/80 hover:border-indigo-300",
      iconBg: "bg-indigo-600 text-white shadow-indigo-200",
      bar: "bg-indigo-500",
    },
    emerald: {
      card: "from-emerald-50/90 via-white to-white border-emerald-200/80 hover:border-emerald-300",
      iconBg: "bg-emerald-600 text-white shadow-emerald-200",
      bar: "bg-emerald-500",
    },
    amber: {
      card: "from-amber-50/90 via-white to-white border-amber-200/80 hover:border-amber-300",
      iconBg: "bg-amber-500 text-white shadow-amber-200",
      bar: "bg-amber-500",
    },
  }[accent]

  const current = metric?.current ?? 0
  const previous = metric?.previous ?? 0
  const pct = metric?.pctChange ?? 0
  const isUp = pct > 0
  const isDown = pct < 0
  const isGood = invertTrend ? isDown : isUp
  const isBad = invertTrend ? isUp : isDown

  const splitGridCols =
    splitItems && splitItems.length >= 3
      ? "grid-cols-3"
      : splitItems && splitItems.length === 2
      ? "grid-cols-2"
      : "grid-cols-1"

  return (
    <div
      style={{ animationDelay: `${delayMs}ms` }}
      className={`group relative flex flex-col justify-between overflow-hidden rounded-xl border bg-gradient-to-br ${styles.card} px-3.5 py-2.5 shadow-xs hover:shadow-md transition-all duration-300 hover:-translate-y-0.5 animate-kpi-in ${className}`}
    >
      <div className={`absolute top-0 left-0 right-0 h-1 ${styles.bar} opacity-80`} />
      <div>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600 truncate" title={title}>
              {title}
            </p>
            {caption && (
              <p className="text-[10px] font-medium text-slate-400 truncate mt-0.5" title={caption}>
                {caption}
              </p>
            )}
            <div className="flex items-baseline gap-2 mt-1">
              {loading && !metric ? (
                <div className="h-6 w-16 rounded bg-slate-200 animate-pulse" />
              ) : (
                <span className="text-2xl font-extrabold text-slate-900 tabular-nums tracking-tight leading-none">
                  <AnimatedNumber value={current} />
                </span>
              )}
              {subLabel && (
                <span className="text-[11px] font-semibold text-slate-500 whitespace-nowrap">
                  {subLabel}
                </span>
              )}
            </div>
          </div>
          <div className={`p-2 rounded-lg shadow-sm ${styles.iconBg} flex-shrink-0 transition-transform duration-300 group-hover:scale-110`}>
            {icon}
          </div>
        </div>

        {splitItems && splitItems.length > 0 && (
          <div className={`mt-2.5 grid ${splitGridCols} gap-1.5`}>
            {splitItems.map((sp) => (
              <div
                key={sp.label}
                className={`rounded-lg border px-2 py-1.5 flex flex-col justify-between ${sp.boxClass}`}
              >
                <span className="text-[10px] font-bold leading-tight flex items-center gap-1 text-slate-600">
                  {sp.dotClass && <span className={`h-1.5 w-1.5 rounded-full flex-shrink-0 ${sp.dotClass}`} />}
                  <span className="truncate" title={sp.label}>{sp.label}</span>
                </span>
                <span className={`text-sm font-extrabold tabular-nums tracking-tight mt-0.5 leading-none ${sp.valueClass}`}>
                  {loading && !metric ? "—" : sp.value.toLocaleString("en-IN")}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {!hideComparison && (
        <div className="mt-2.5 pt-1.5 border-t border-slate-100/90 flex items-center justify-between gap-1.5 text-[11px]">
          <span
            className={`inline-flex items-center gap-0.5 font-bold px-1.5 py-0.5 rounded-full ${
              pct === 0
                ? "bg-slate-100 text-slate-600"
                : isGood
                ? "bg-emerald-100 text-emerald-700"
                : isBad
                ? "bg-rose-100 text-rose-700"
                : "bg-slate-100 text-slate-600"
            }`}
          >
            {isUp && <TrendingUp className="h-3 w-3" />}
            {isDown && <TrendingDown className="h-3 w-3" />}
            {pct > 0 ? `+${pct}%` : `${pct}%`}
          </span>
          <span className="text-slate-400 font-medium truncate" title={`Previous: ${previous.toLocaleString("en-IN")}`}>
            {comparisonLabel || "vs Prev"}: <strong className="text-slate-600">{previous.toLocaleString("en-IN")}</strong>
          </span>
        </div>
      )}
    </div>
  )
}

function parseEnquiryNotes(rawNotes?: string): {
  cleanNotes: string
  extractedFields: Record<string, string>
} {
  if (!rawNotes) return { cleanNotes: "", extractedFields: {} }
  const trimmed = rawNotes.trim()
  if (!trimmed.startsWith("{")) {
    return { cleanNotes: trimmed, extractedFields: {} }
  }
  try {
    let parsed: any = JSON.parse(trimmed)
    if (typeof parsed.notes_by_kairali === "string" && parsed.notes_by_kairali.trim().startsWith("{")) {
      try {
        parsed = JSON.parse(parsed.notes_by_kairali)
      } catch {
        // keep outer parsed
      }
    }
    const cleanNotes = typeof parsed.notes === "string" ? parsed.notes : ""
    const extractedFields: Record<string, string> = {}
    if (parsed.aiExtractionDetails && typeof parsed.aiExtractionDetails === "object") {
      for (const [k, v] of Object.entries(parsed.aiExtractionDetails)) {
        if (v !== null && v !== undefined && String(v).trim() !== "") {
          extractedFields[k] = String(v).trim()
        }
      }
    }
    for (const [k, v] of Object.entries(parsed)) {
      if (k === "notes" || k === "aiExtractionDetails" || k === "notes_by_kairali") continue
      if (v !== null && v !== undefined && typeof v !== "object" && String(v).trim() !== "") {
        extractedFields[k] = String(v).trim()
      }
    }
    return { cleanNotes: cleanNotes || trimmed, extractedFields }
  } catch {
    return { cleanNotes: trimmed, extractedFields: {} }
  }
}

function EnquiryFieldItem({ label, value, mono = false }: { label: string; value?: string | null; mono?: boolean }) {
  return (
    <div className="bg-white rounded-lg border border-slate-200/90 p-3 shadow-2xs">
      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block mb-0.5">
        {label}
      </span>
      <p className={`text-xs font-bold text-slate-800 break-words ${mono ? "font-mono" : ""}`}>
        {value && String(value).trim() !== "" ? value : "—"}
      </p>
    </div>
  )
}

function EnquiryDetailsModal({ lead, onClose }: { lead: LeadJourney; onClose: () => void }) {
  const [detail, setDetail] = useState<Record<string, string> | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")

  useEffect(() => {
    let active = true
    setLoading(true)
    setError("")
    fetch(`/api/enquiry/${encodeURIComponent(lead.leadId)}`, { cache: "no-store" })
      .then(r => r.json())
      .then(res => {
        if (!active) return
        if (res.success && res.data?.[0]) {
          setDetail(res.data[0])
        } else {
          setError(res.message || "Could not load full enquiry record")
        }
      })
      .catch(err => {
        if (!active) return
        setError(err?.message || "Failed to fetch enquiry details")
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [lead.leadId])

  const parsedNotes = useMemo(() => parseEnquiryNotes(detail?.Notes), [detail?.Notes])

  const clientName = detail?.Name_of_Client || detail?.Name_of_User || lead.clientName || "—"
  const mobile = detail?.Mobile || lead.mobile || "—"
  const altPhone = detail?.Phone_Number_of_User && detail.Phone_Number_of_User !== mobile ? detail.Phone_Number_of_User : lead.altMobile || ""
  const email = detail?.Email_Id || detail?.Email_of_User || lead.email || "—"
  const company = lead.company || detail?.KAPPL_KTAHV || "—"
  const companyFull = detail?.Lead_Relates_to_which_company || lead.companyRaw || ""
  const enquiryTime = detail?.Enquiry_Date_Time || lead.enquiryDate || lead.bufferArrival
  const bufferArrival = detail?.Buffer_Arrival || lead.bufferArrival
  const rawIvrUrl = (detail?.IVR_URL || "").trim()
  const ivrUrl =
    /^https?:\/\//i.test(rawIvrUrl)
      ? rawIvrUrl
      : /^(kservices\.knowlarity\.com|[\w.-]+\.(knowlarity\.com|servetel\.in|tatateleservices\.com|exotel\.com|exotel\.in|myoperator\.co|kaleyra\.com|amazonaws\.com|cloudfront\.net))\//i.test(
          rawIvrUrl
        )
      ? `https://${rawIvrUrl}`
      : rawIvrUrl
  const isHttpAudio = /^https?:\/\//i.test(ivrUrl)
  const driveMatch = ivrUrl.match(/drive\.google\.com\/file\/d\/([^/?#]+)/i) || ivrUrl.match(/drive\.google\.com\/open\?id=([^&#]+)/i)
  const canProxyIvrAudio =
    isHttpAudio &&
    /(^|\.)(knowlarity\.com|servetel\.in|tatateleservices\.com|smartflo\.tatatele\.com|exotel\.com|exotel\.in|myoperator\.co|kaleyra\.com|amazonaws\.com|cloudfront\.net)$/i.test(
      (() => {
        try {
          return new URL(ivrUrl).hostname
        } catch {
          return ""
        }
      })()
    )
  const ivrPlaybackSrc = canProxyIvrAudio
    ? `/api/recording?url=${encodeURIComponent(ivrUrl)}`
    : driveMatch
    ? `/api/recording?url=${encodeURIComponent(`https://drive.google.com/uc?export=download&id=${driveMatch[1]}`)}`
    : ivrUrl
  const ivrOpenHref = canProxyIvrAudio
    ? `/api/recording?url=${encodeURIComponent(ivrUrl)}&download=1`
    : ivrUrl

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent
        showCloseButton={false}
        className="w-[95vw] max-w-4xl sm:max-w-4xl max-h-[90vh] flex flex-col p-0 rounded-2xl shadow-2xl border border-slate-700 bg-white overflow-hidden"
      >
        {/* Header */}
        <div className="flex-shrink-0 bg-gradient-to-r from-[#130b2e] via-[#1c1142] to-[#231649] text-white p-4 sm:p-5 border-b border-white/10">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1.5 min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <Badge className="bg-emerald-500/20 text-emerald-200 border border-emerald-400/40 text-xs font-bold px-2.5 py-0.5 flex items-center gap-1">
                  <FileText className="h-3.5 w-3.5 text-emerald-300" /> Incoming Lead Enquiry Details
                </Badge>
                {company && company !== "—" && (
                  <Badge className="bg-indigo-500/25 text-indigo-100 border border-indigo-400/40 text-xs font-bold px-2.5 py-0.5">
                    {company}
                  </Badge>
                )}
                {detail?.Intent && (
                  <Badge className="bg-amber-500/25 text-amber-200 border border-amber-400/40 text-xs font-bold px-2.5 py-0.5">
                    Intent: {detail.Intent}
                  </Badge>
                )}
              </div>
              <h3 className="text-lg sm:text-xl font-black text-white truncate">
                {clientName !== "—" ? clientName : `Lead ${lead.leadId}`}
              </h3>
              <p className="text-xs text-slate-200 flex items-center gap-2 flex-wrap">
                <span><strong className="text-white">ID:</strong> {lead.leadId}</span>
                <span className="text-slate-400">|</span>
                <span><strong className="text-white">Mobile:</strong> {mobile}</span>
                {email && email !== "—" && (
                  <>
                    <span className="text-slate-400">|</span>
                    <span><strong className="text-white">Email:</strong> {email}</span>
                  </>
                )}
                {detail?.Country && (
                  <>
                    <span className="text-slate-400">|</span>
                    <span><strong className="text-white">Country:</strong> {detail.Country}</span>
                  </>
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-colors flex-shrink-0"
              aria-label="Close"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 bg-slate-50/80 journey-scroll">
          {loading && (
            <div className="flex items-center justify-center py-10 gap-2.5 text-slate-600">
              <RefreshCcw className="h-5 w-5 animate-spin text-indigo-600" />
              <span className="text-xs font-bold uppercase tracking-wider">Loading complete incoming enquiry record...</span>
            </div>
          )}

          {error && !loading && (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-center gap-2">
              <AlertCircle className="h-4 w-4 text-amber-600 flex-shrink-0" />
              <span>{error} (Showing available lead summary below)</span>
            </div>
          )}

          {/* 1. Primary Incoming Enquiry Message / Subject / Summary / Audio */}
          <div className="rounded-xl border border-indigo-200/80 bg-gradient-to-br from-indigo-50/60 via-white to-white p-4 shadow-xs space-y-3">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-indigo-900 flex items-center gap-1.5">
              <Sparkles className="h-4 w-4 text-indigo-600" /> What Came In On This Enquiry (Message &amp; Content)
            </h4>

            {detail?.Subjects && (
              <div className="bg-white rounded-lg border border-slate-200 p-3">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block mb-0.5">
                  Enquiry Subject / Heading
                </span>
                <p className="text-sm font-bold text-slate-900">{detail.Subjects}</p>
              </div>
            )}

            <div className="bg-white rounded-lg border border-slate-200 p-3.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block mb-1">
                Customer Enquiry / Raw Notes
              </span>
              <p className="text-xs sm:text-sm text-slate-800 whitespace-pre-wrap leading-relaxed font-medium">
                {parsedNotes.cleanNotes || detail?.Summary_of_Conversation || "No text message / notes captured on this enquiry."}
              </p>
            </div>

            {detail?.Summary_of_Conversation && detail.Summary_of_Conversation !== parsedNotes.cleanNotes && (
              <div className="bg-emerald-50/60 rounded-lg border border-emerald-200/80 p-3.5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-800 block mb-1">
                  AI Summary of Conversation / Requirement
                </span>
                <p className="text-xs sm:text-sm text-emerald-950 leading-relaxed font-medium">
                  {detail.Summary_of_Conversation}
                </p>
              </div>
            )}

            {detail?.Transcription && (
              <div className="bg-slate-50 rounded-lg border border-slate-200 p-3.5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
                  Call / Voice Transcription
                </span>
                <p className="text-xs text-slate-700 whitespace-pre-wrap leading-relaxed">
                  {detail.Transcription}
                </p>
              </div>
            )}

            {ivrUrl && (
              <div className="bg-white rounded-lg border border-indigo-200 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Volume2 className="h-4 w-4 text-indigo-600 flex-shrink-0" />
                  <span className="text-xs font-bold text-slate-800">IVR / Incoming Voice Recording</span>
                </div>
                {isHttpAudio ? (
                  <div className="flex items-center gap-2 flex-wrap">
                    <audio controls preload="none" className="h-8 max-w-[260px]" src={ivrPlaybackSrc} />
                    <a
                      href={ivrOpenHref}
                      download={canProxyIvrAudio ? true : undefined}
                      target={canProxyIvrAudio ? undefined : "_blank"}
                      rel="noopener noreferrer"
                      className="text-xs font-bold text-indigo-600 hover:text-indigo-800 underline"
                    >
                      Open Link ↗
                    </a>
                  </div>
                ) : (
                  <span className="text-xs font-mono text-slate-600 break-all">{ivrUrl}</span>
                )}
              </div>
            )}
          </div>

          {/* 2. Client & Timestamp Details */}
          <div>
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-600 mb-2.5 flex items-center gap-1.5">
              <User className="h-3.5 w-3.5 text-slate-500" /> Client &amp; Arrival Details
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              <EnquiryFieldItem label="Client Name" value={clientName} />
              <EnquiryFieldItem label="Primary Mobile" value={mobile} mono />
              {altPhone && <EnquiryFieldItem label="Alternate Phone" value={altPhone} mono />}
              <EnquiryFieldItem label="Email ID" value={email} />
              <EnquiryFieldItem label="Country" value={detail?.Country} />
              <EnquiryFieldItem label="Enquiry Date & Time" value={formatDate(enquiryTime)} />
              <EnquiryFieldItem label="Buffer Arrival Time" value={formatDate(bufferArrival)} />
            </div>
          </div>

          {/* 3. Source, Website & Campaign Tracking */}
          <div>
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-600 mb-2.5 flex items-center gap-1.5">
              <Database className="h-3.5 w-3.5 text-slate-500" /> Source, Website &amp; Campaign Details
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              <EnquiryFieldItem label="Company Code" value={company} />
              <EnquiryFieldItem label="Lead Relates To Company" value={companyFull} />
              <EnquiryFieldItem label="Verified Source" value={detail?.Verified_Source || lead.verifiedSource} />
              <EnquiryFieldItem label="Raw Datasource" value={detail?.Data_Source || lead.dataSource || lead.leadSource} />
              <EnquiryFieldItem label="Website Name" value={detail?.WebSite_Name} />
              <EnquiryFieldItem label="UTM Campaign Name" value={detail?.UTM_Campaign_Name} />
              <EnquiryFieldItem label="UTM Adgroup Name" value={detail?.UTM_Adgroup_Name} />
              <EnquiryFieldItem label="Buffer Sheet Name" value={detail?.Sheet_Name} />
            </div>
          </div>

          {/* 4. Qualification & AI Extracted Fields */}
          <div>
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-600 mb-2.5 flex items-center gap-1.5">
              <Tag className="h-3.5 w-3.5 text-slate-500" /> Qualification &amp; Lead Classification
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
              <EnquiryFieldItem label="Lead Intent" value={detail?.Intent || parsedNotes.extractedFields.leadIntent} />
              <EnquiryFieldItem label="Priority" value={detail?.Priority || parsedNotes.extractedFields.prority || parsedNotes.extractedFields.priority} />
              <EnquiryFieldItem label="Urgency" value={detail?.Urgency_YES_NO || parsedNotes.extractedFields.urgency} />
              <EnquiryFieldItem label="Lead Category" value={detail?.Lead_Category || lead.category || parsedNotes.extractedFields.leadCategory} />
              <EnquiryFieldItem label="NBD / CRR Type" value={detail?.NBD_CRR || parsedNotes.extractedFields.leadType} />
              <EnquiryFieldItem label="Lead Outcome" value={detail?.Lead_Outcome || parsedNotes.extractedFields.lead_outcome} />
              <EnquiryFieldItem label="Preferred Contact" value={detail?.Preferred_Way_to_Contact || parsedNotes.extractedFields.preffered_way_to_interact} />
              <EnquiryFieldItem label="Preferred Contact Time" value={detail?.Contact_Time || parsedNotes.extractedFields.contact_Time} />
              {detail?.Duplicate && <EnquiryFieldItem label="Duplicate Flag" value={detail.Duplicate} />}
            </div>
          </div>

          {/* 5. Routing & Buffer Processing */}
          <div>
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-600 mb-2.5 flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-slate-500" /> Buffer Routing &amp; Processing Metadata
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              <EnquiryFieldItem label="Buffer Assigned To" value={detail?.Assign_To_MR_Main || lead.assignedTo} />
              <EnquiryFieldItem label="AI Extraction Time" value={detail?.gpt_Extraction_Status ? formatDate(detail.gpt_Extraction_Status) : "—"} />
              <EnquiryFieldItem label="Last Enquiry Status" value={detail?.Enquiry_Status_Last || lead.finalStatus} />
              {detail?.Order_Taken_By && <EnquiryFieldItem label="Order Taken By" value={detail.Order_Taken_By} />}
              {detail?.Converted_Amount && <EnquiryFieldItem label="Converted Amount" value={`₹${detail.Converted_Amount}`} />}
              {(detail?.Reason_why_assign_Or_Delete || lead.assignReason) && (
                <div className="sm:col-span-2 lg:col-span-3 bg-white rounded-lg border border-slate-200 p-3">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block mb-0.5">
                    Assignment / Routing / Delete Reason
                  </span>
                  <p className="text-xs font-semibold text-slate-800 leading-relaxed">
                    {lead.assignReason || detail?.Reason_why_assign_Or_Delete}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function getPositionBadgeClass(stageKey: FunnelStageKey) {
  switch (stageKey) {
    case "A":
      return "bg-red-50 text-red-800 border-red-300"
    case "B":
      return "bg-orange-50 text-orange-800 border-orange-300"
    case "C":
      return "bg-yellow-50 text-amber-900 border-yellow-300"
    case "D":
      return "bg-emerald-50 text-emerald-800 border-emerald-300"
    case "E":
      return "bg-sky-50 text-sky-800 border-sky-300"
    case "F":
      return "bg-purple-50 text-purple-800 border-purple-300"
    case "X":
      return "bg-rose-50 text-rose-800 border-rose-300"
    default:
      return "bg-slate-50 text-slate-700 border-slate-300"
  }
}

function BulkSnapshotModal({
  submittedIds,
  leads,
  onClose,
  onViewJourney,
}: {
  submittedIds: string[]
  leads: LeadJourney[]
  onClose: () => void
  onViewJourney: (lead: LeadJourney) => void
}) {
  const [statusFilter, setStatusFilter] = useState<"ALL" | "Converted" | "Followup" | "New" | "Cold" | "NOT_FOUND">("ALL")
  const [stageFilter, setStageFilter] = useState<"ALL" | FunnelStageKey>("ALL")
  const [quickFilter, setQuickFilter] = useState("")

  const uniqueSubmitted = useMemo(() => {
    const seen = new Set<string>()
    const out: string[] = []
    for (const raw of submittedIds) {
      const clean = raw.trim()
      if (!clean || seen.has(clean)) continue
      seen.add(clean)
      out.push(clean)
    }
    return out
  }, [submittedIds])

  const matchedTokenSet = useMemo(() => {
    const s = new Set<string>()
    for (const l of leads) {
      if (l.leadId) s.add(l.leadId.trim().toLowerCase())
      if (l.kserveLeadId) s.add(l.kserveLeadId.trim().toLowerCase())
      if (l.kserveCallSubId) s.add(l.kserveCallSubId.trim().toLowerCase())
      const mobDigits = (l.mobile || "").replace(/\D/g, "")
      if (mobDigits.length >= 10) s.add(mobDigits.slice(-10))
    }
    return s
  }, [leads])
  const notFoundIds = useMemo(
    () =>
      uniqueSubmitted.filter(id => {
        const lower = id.trim().toLowerCase()
        const digits = id.replace(/\D/g, "")
        const tail10 = digits.length >= 10 ? digits.slice(-10) : ""
        return !matchedTokenSet.has(lower) && !(tail10 && matchedTokenSet.has(tail10))
      }),
    [uniqueSubmitted, matchedTokenSet]
  )

  const totalEntered = uniqueSubmitted.length > 0 ? uniqueSubmitted.length : leads.length

  const summaryCounts = useMemo(() => {
    let converted = 0
    let followup = 0
    let pendingNew = 0
    let cold = 0
    const byStage: Record<string, number> = { A: 0, B: 0, C: 0, D: 0, E: 0, F: 0, X: 0 }

    for (const l of leads) {
      const st = l.leadStatus || "New"
      if (st === "Converted") converted += 1
      else if (st === "Cold" || l.isDeleted) cold += 1
      else if (st === "Followup") followup += 1
      else pendingNew += 1

      const pos = getLeadStoppedFunnelPosition(l)
      byStage[pos.stageKey] = (byStage[pos.stageKey] || 0) + 1
    }

    return {
      totalEntered,
      matched: leads.length,
      notFound: notFoundIds.length,
      converted,
      followup,
      pendingNew,
      cold,
      byStage,
    }
  }, [leads, totalEntered, notFoundIds.length])

  const nowIso = useMemo(() => new Date().toISOString(), [])

  const enrichedRows = useMemo(() => {
    return leads.map(lead => {
      const pos = getLeadStoppedFunnelPosition(lead)
      const fallbackTat = lead.bufferArrival ? calculateTat(lead.bufferArrival, nowIso) : "—"
      const delayLabel = lead.tatLabel || fallbackTat
      const delayStage =
        lead.tatStage || (lead.isDeleted ? "Deleted" : lead.totalFollowups > 0 ? "1st Call" : lead.assignedTo ? "Assigned" : "Waiting")
      const disposition =
        lead.finalStatus ||
        lead.latestDisposition ||
        (lead.isDeleted ? "Data Backup - Deleted" : lead.kserveStatus || "Pending")
      const status = (lead.isDeleted ? "Cold" : lead.leadStatus || "New") as "Converted" | "Followup" | "Cold" | "New"

      return {
        lead,
        pos,
        delayLabel,
        delayStage,
        disposition,
        status,
      }
    })
  }, [leads, nowIso])

  const filteredRows = useMemo(() => {
    if (statusFilter === "NOT_FOUND") return []
    const q = quickFilter.trim().toLowerCase()
    return enrichedRows.filter(item => {
      if (statusFilter !== "ALL" && item.status !== statusFilter) return false
      if (stageFilter !== "ALL" && item.pos.stageKey !== stageFilter) return false
      if (q) {
        const hay = `${item.lead.leadId} ${item.lead.clientName || ""} ${item.pos.detailLabel} ${item.disposition} ${item.status}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [enrichedRows, statusFilter, stageFilter, quickFilter])

  const pctOfMatched = (n: number) => (summaryCounts.matched > 0 ? Math.round((n / summaryCounts.matched) * 100) : 0)

  return (
    <Dialog open onOpenChange={open => { if (!open) onClose() }}>
      <DialogContent
        showCloseButton={false}
        className="w-[96vw] max-w-6xl sm:max-w-6xl h-[88vh] max-h-[88vh] flex flex-col p-0 rounded-2xl shadow-2xl border border-slate-700 bg-white overflow-hidden"
      >
        {/* Fixed Header with Summary KPI */}
        <div className="flex-shrink-0 bg-gradient-to-r from-[#130b2e] via-[#1c1142] to-[#231649] text-white p-4 border-b border-white/10 shadow-md space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <Badge className="bg-indigo-500/30 text-indigo-100 border border-indigo-400/50 text-[11px] font-extrabold px-2.5 py-0.5 flex items-center gap-1">
                  <Layers className="h-3.5 w-3.5 text-amber-300" /> Bulk Search Snapshot
                </Badge>
                {summaryCounts.notFound > 0 && (
                  <button
                    type="button"
                    onClick={() => setStatusFilter(prev => (prev === "NOT_FOUND" ? "ALL" : "NOT_FOUND"))}
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border transition-all cursor-pointer ${
                      statusFilter === "NOT_FOUND"
                        ? "bg-amber-400 text-slate-950 border-amber-300"
                        : "bg-amber-500/20 text-amber-200 border-amber-400/40 hover:bg-amber-500/30"
                    }`}
                  >
                    {summaryCounts.notFound} Not Found in CRM
                  </button>
                )}
              </div>
              <DialogTitle className="text-lg sm:text-xl font-black text-white mt-1 tracking-tight">
                Bulk Lead ID Lifecycle Summary ({summaryCounts.totalEntered.toLocaleString("en-IN")} Lead ID{summaryCounts.totalEntered === 1 ? "" : "s"} Uploaded)
              </DialogTitle>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              aria-label="Close bulk snapshot popup"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Summary KPI Cards on Popup Header */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
            <button
              type="button"
              onClick={() => { setStatusFilter("ALL"); setStageFilter("ALL") }}
              className={`text-left rounded-xl px-3 py-2 border transition-all cursor-pointer ${
                statusFilter === "ALL" && stageFilter === "ALL"
                  ? "bg-white/20 border-white shadow-sm"
                  : "bg-white/[0.08] border-white/15 hover:bg-white/15"
              }`}
            >
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300 block">
                Total Entered / Matched
              </span>
              <div className="flex items-baseline gap-1.5 mt-0.5">
                <span className="text-lg font-black text-white tabular-nums">
                  {summaryCounts.totalEntered.toLocaleString("en-IN")}
                </span>
                <span className="text-[11px] font-semibold text-indigo-200">
                  ({summaryCounts.matched} found)
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter(prev => (prev === "Converted" ? "ALL" : "Converted"))}
              className={`text-left rounded-xl px-3 py-2 border transition-all cursor-pointer ${
                statusFilter === "Converted"
                  ? "bg-emerald-500/35 border-emerald-300 shadow-sm"
                  : "bg-emerald-500/15 border-emerald-400/30 hover:bg-emerald-500/25"
              }`}
            >
              <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-200 block">
                Converted
              </span>
              <div className="flex items-baseline gap-1.5 mt-0.5">
                <span className="text-lg font-black text-white tabular-nums">
                  {summaryCounts.converted.toLocaleString("en-IN")}
                </span>
                <span className="text-[11px] font-bold text-emerald-200">
                  ({pctOfMatched(summaryCounts.converted)}%)
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter(prev => (prev === "Followup" ? "ALL" : "Followup"))}
              className={`text-left rounded-xl px-3 py-2 border transition-all cursor-pointer ${
                statusFilter === "Followup"
                  ? "bg-sky-500/35 border-sky-300 shadow-sm"
                  : "bg-sky-500/15 border-sky-400/30 hover:bg-sky-500/25"
              }`}
            >
              <span className="text-[10px] font-bold uppercase tracking-wider text-sky-200 block">
                Follow-up Active
              </span>
              <div className="flex items-baseline gap-1.5 mt-0.5">
                <span className="text-lg font-black text-white tabular-nums">
                  {summaryCounts.followup.toLocaleString("en-IN")}
                </span>
                <span className="text-[11px] font-bold text-sky-200">
                  ({pctOfMatched(summaryCounts.followup)}%)
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter(prev => (prev === "New" ? "ALL" : "New"))}
              className={`text-left rounded-xl px-3 py-2 border transition-all cursor-pointer ${
                statusFilter === "New"
                  ? "bg-amber-500/35 border-amber-300 shadow-sm"
                  : "bg-amber-500/15 border-amber-400/30 hover:bg-amber-500/25"
              }`}
            >
              <span className="text-[10px] font-bold uppercase tracking-wider text-amber-200 block">
                New / Pending
              </span>
              <div className="flex items-baseline gap-1.5 mt-0.5">
                <span className="text-lg font-black text-white tabular-nums">
                  {summaryCounts.pendingNew.toLocaleString("en-IN")}
                </span>
                <span className="text-[11px] font-bold text-amber-200">
                  ({pctOfMatched(summaryCounts.pendingNew)}%)
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter(prev => (prev === "Cold" ? "ALL" : "Cold"))}
              className={`text-left rounded-xl px-3 py-2 border transition-all cursor-pointer col-span-2 sm:col-span-1 ${
                statusFilter === "Cold"
                  ? "bg-rose-500/35 border-rose-300 shadow-sm"
                  : "bg-rose-500/15 border-rose-400/30 hover:bg-rose-500/25"
              }`}
            >
              <span className="text-[10px] font-bold uppercase tracking-wider text-rose-200 block">
                Cold / Deleted
              </span>
              <div className="flex items-baseline gap-1.5 mt-0.5">
                <span className="text-lg font-black text-white tabular-nums">
                  {summaryCounts.cold.toLocaleString("en-IN")}
                </span>
                <span className="text-[11px] font-bold text-rose-200">
                  ({pctOfMatched(summaryCounts.cold)}%)
                </span>
              </div>
            </button>
          </div>

          {/* Stage Stuck Position Strip + Quick Search inside Popup Header */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-300 mr-0.5">
                Position Split:
              </span>
              {(
                [
                  { key: "A", label: "A Awareness", dot: "bg-red-400" },
                  { key: "B", label: "B Interest", dot: "bg-orange-400" },
                  { key: "C", label: "C Consid.", dot: "bg-yellow-400" },
                  { key: "D", label: "D Intent", dot: "bg-emerald-400" },
                  { key: "E", label: "E Eval.", dot: "bg-sky-400" },
                  { key: "F", label: "F Purchase", dot: "bg-purple-400" },
                  { key: "X", label: "Cold/Deleted", dot: "bg-rose-400" },
                ] as { key: FunnelStageKey; label: string; dot: string }[]
              ).map(st => {
                const cnt = summaryCounts.byStage[st.key] || 0
                const isActive = stageFilter === st.key
                return (
                  <button
                    key={st.key}
                    type="button"
                    onClick={() => {
                      setStatusFilter("ALL")
                      setStageFilter(prev => (prev === st.key ? "ALL" : st.key))
                    }}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border transition-all cursor-pointer ${
                      isActive
                        ? "bg-white text-slate-950 border-white shadow-xs"
                        : cnt > 0
                        ? "bg-white/10 text-white border-white/25 hover:bg-white/20"
                        : "bg-white/5 text-slate-400 border-white/10"
                    }`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${st.dot}`} />
                    <span>{st.label}:</span>
                    <strong className="tabular-nums">{cnt}</strong>
                  </button>
                )
              })}
            </div>

            <div className="relative w-full sm:w-56">
              <Search className="h-3.5 w-3.5 text-slate-300 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <Input
                value={quickFilter}
                onChange={e => setQuickFilter(e.target.value)}
                placeholder="Filter Lead ID / Status..."
                className="h-7 pl-8 text-[11px] bg-white/10 border-white/20 text-white placeholder:text-slate-300"
              />
            </div>
          </div>
        </div>

        {/* Screen-Fit Scrollable Concise Snapshot Body */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-4 bg-slate-50/70 journey-scroll">
          {statusFilter === "NOT_FOUND" ? (
            <div className="rounded-xl border border-amber-200 bg-white p-4 space-y-2">
              <p className="text-xs font-bold text-amber-900">
                Uploaded Lead IDs Not Found in Master Buffer ({notFoundIds.length}):
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {notFoundIds.map((id, i) => (
                  <div key={id} className="px-3 py-2 rounded-lg bg-amber-50/70 border border-amber-200 text-xs font-mono text-slate-800 flex items-center justify-between gap-2">
                    <span className="truncate" title={id}>{i + 1}. {id}</span>
                    <Badge variant="outline" className="text-[10px] bg-white text-amber-800 border-amber-300 flex-shrink-0">
                      Not Found
                    </Badge>
                  </div>
                ))}
              </div>
            </div>
          ) : filteredRows.length === 0 ? (
            <div className="text-center py-14 text-xs font-semibold text-slate-500">
              No matching leads for this filter.{" "}
              <button
                type="button"
                onClick={() => { setStatusFilter("ALL"); setStageFilter("ALL"); setQuickFilter("") }}
                className="text-indigo-600 underline font-bold cursor-pointer"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="sticky top-0 z-10 bg-[#231649] text-white font-bold">
                  <tr>
                    <th className="px-3 py-2.5 w-10 text-center">#</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">Lead ID</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">Stuck Position (Stage)</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">Delay (TAT)</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">Final Disposition</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">Status</th>
                    <th className="px-3 py-2.5 whitespace-nowrap text-right">Journey</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRows.map(({ lead, pos, delayLabel, delayStage, disposition, status }, idx) => (
                    <tr key={lead.leadId} className="hover:bg-indigo-50/45 transition-colors">
                      <td className="px-3 py-2 text-center font-semibold text-slate-400 tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="px-3 py-2 max-w-[230px]">
                        <p className="font-mono font-bold text-slate-800 truncate text-[11px]" title={lead.leadId}>
                          {lead.leadId}
                        </p>
                        {lead.clientName && (
                          <p className="text-[10px] text-slate-500 truncate" title={lead.clientName}>
                            {lead.clientName}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${getPositionBadgeClass(pos.stageKey)}`}
                          title={pos.detailLabel}
                        >
                          <span>{pos.detailLabel}</span>
                        </span>
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-red-50 border border-red-200 text-red-700 text-[11px] font-extrabold tabular-nums">
                            <Clock className="h-3 w-3 text-red-600 flex-shrink-0" />
                            {delayLabel}
                          </span>
                          <span className="text-[10px] text-slate-400 font-semibold">{delayStage}</span>
                        </div>
                      </td>
                      <td className="px-3 py-2 max-w-[210px]">
                        <Badge className={`text-[11px] truncate max-w-[200px] ${getFinalStatusColor(disposition)}`} title={disposition}>
                          {disposition}
                        </Badge>
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <Badge className={`text-[11px] px-2 py-0.5 border ${getLeadStatusBadgeStyle(status)}`}>
                            {status}
                          </Badge>
                          {lead.conversionAmount && lead.conversionAmount > 0 ? (
                            <span className="text-[11px] font-extrabold text-emerald-700 tabular-nums">
                              ₹{lead.conversionAmount.toLocaleString("en-IN")}
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap text-right">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => onViewJourney(lead)}
                          className="h-7 px-2.5 text-[11px] font-bold text-indigo-700 border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100"
                        >
                          <Eye className="h-3 w-3 mr-1" /> View
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Fixed Compact Footer */}
        <div className="flex-shrink-0 px-4 py-2.5 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-slate-600 font-medium">
            Showing <strong>{statusFilter === "NOT_FOUND" ? notFoundIds.length : filteredRows.length}</strong> of{" "}
            <strong>{summaryCounts.totalEntered.toLocaleString("en-IN")}</strong> uploaded ID(s)
            {(statusFilter !== "ALL" || stageFilter !== "ALL" || quickFilter.trim()) && (
              <button
                type="button"
                onClick={() => { setStatusFilter("ALL"); setStageFilter("ALL"); setQuickFilter("") }}
                className="ml-2 text-indigo-600 hover:underline font-bold cursor-pointer"
              >
                Show All
              </button>
            )}
          </span>
          <Button type="button" size="sm" variant="outline" onClick={onClose} className="h-7 px-3 text-xs font-bold">
            Close Snapshot
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

export default function LeadSearchPage() {
  const { user, isLoading, hasPermission } = useAuth()
  const router = useRouter()

  const [searchQuery, setSearchQuery] = useState("")
  const [results, setResults] = useState<LeadJourney[]>([])
  const [isSearching, setIsSearching] = useState(false)
  const [isLoadingDate, setIsLoadingDate] = useState(false)
  const [isDefaultView, setIsDefaultView] = useState(true)
  const [searchError, setSearchError] = useState("")
  const [selectedLead, setSelectedLead] = useState<LeadJourney | null>(null)
  const [enquiryLead, setEnquiryLead] = useState<LeadJourney | null>(null)
  const [bulkText, setBulkText] = useState("")
  const [bulkFileName, setBulkFileName] = useState("")
  const [isBulkMode, setIsBulkMode] = useState(false)
  const [bulkSubmittedIds, setBulkSubmittedIds] = useState<string[]>([])
  const [isBulkResultView, setIsBulkResultView] = useState(false)
  const [showBulkSnapshotModal, setShowBulkSnapshotModal] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const hasLoadedInitialRef = useRef(false)

  // Date Filter, Company Filter, Datasource Filter, KPI, Sort & Pagination state
  const [datePreset, setDatePreset] = useState<"today" | "yesterday" | "last7days" | "thisMonth" | "lastMonth" | "custom">("today")
  const [companyFilter, setCompanyFilter] = useState<CompanyFilter>("ALL")
  const [datasourceFilter, setDatasourceFilter] = useState<string>("ALL")
  const [availableDatasources, setAvailableDatasources] = useState<string[]>([])
  const [kpiSummary, setKpiSummary] = useState<LeadKpiSummary | null>(null)
  const [funnelSummary, setFunnelSummary] = useState<LeadFunnelSummary | null>(null)
  const [isLoadingFunnel, setIsLoadingFunnel] = useState(false)
  const funnelReqRef = useRef(0)
  const lastFunnelKeyRef = useRef("")
  const [sortField, setSortField] = useState<SortField>("bufferArrival")
  const [sortDir, setSortDir] = useState<SortDir>("desc")
  const [startDate, setStartDate] = useState("")
  const [endDate, setEndDate] = useState("")
  const [currentPage, setCurrentPage] = useState(1)
  const [pageSize, setPageSize] = useState(50)
  const [totalCount, setTotalCount] = useState(0)
  const [totalPages, setTotalPages] = useState(1)

  useEffect(() => {
    if (!isLoading && (!user || !hasPermission("leads.view"))) {
      router.push("/dashboard")
    }
  }, [user, isLoading, hasPermission, router])

  const loadFunnelData = async (
    preset: "today" | "yesterday" | "last7days" | "thisMonth" | "lastMonth" | "custom",
    customStart: string,
    customEnd: string,
    company: CompanyFilter,
    datasource: string
  ) => {
    const fKey = `${preset}|${customStart}|${customEnd}|${company}|${datasource}`
    if (fKey === lastFunnelKeyRef.current && funnelSummary) return
    lastFunnelKeyRef.current = fKey
    const reqId = ++funnelReqRef.current
    setIsLoadingFunnel(true)
    try {
      let url = `/api/lead-journey?funnelOnly=1&preset=${preset}&company=${encodeURIComponent(company)}&datasource=${encodeURIComponent(datasource)}`
      if (preset === "custom" && customStart && customEnd) {
        url += `&startDate=${encodeURIComponent(customStart)}&endDate=${encodeURIComponent(customEnd)}`
      }
      const res = await fetch(url, { cache: "no-store" })
      const data = await res.json()
      if (reqId === funnelReqRef.current && data.success && data.funnel) {
        setFunnelSummary(data.funnel)
      }
    } catch (err) {
      console.warn("Failed to load funnel summary:", err)
    } finally {
      if (reqId === funnelReqRef.current) {
        setIsLoadingFunnel(false)
      }
    }
  }

  const loadDateLeads = async (
    preset: "today" | "yesterday" | "last7days" | "thisMonth" | "lastMonth" | "custom" = datePreset,
    page: number = 1,
    limit: number = pageSize,
    customStart: string = startDate,
    customEnd: string = endDate,
    company: CompanyFilter = companyFilter,
    datasource: string = datasourceFilter
  ) => {
    setIsLoadingDate(true)
    setSearchError("")
    setIsBulkResultView(false)
    setShowBulkSnapshotModal(false)
    setDatePreset(preset)
    setCompanyFilter(company)
    setDatasourceFilter(datasource)
    void loadFunnelData(preset, customStart, customEnd, company, datasource)
    try {
      let url = `/api/lead-journey?preset=${preset}&page=${page}&limit=${limit}&company=${encodeURIComponent(company)}&datasource=${encodeURIComponent(datasource)}`
      if (preset === "custom" && customStart && customEnd) {
        url += `&startDate=${encodeURIComponent(customStart)}&endDate=${encodeURIComponent(customEnd)}`
      }
      const res = await fetch(url, { cache: "no-store" })
      const data = await res.json()
      if (data.success && data.results) {
        setResults(data.results)
        setTotalCount(data.totalCount ?? data.count ?? data.results.length)
        setTotalPages(data.totalPages ?? Math.max(1, Math.ceil((data.totalCount ?? data.results.length) / limit)))
        setCurrentPage(page)
        setKpiSummary(data.kpi ?? null)
        if (Array.isArray(data.availableDatasources)) {
          setAvailableDatasources(data.availableDatasources)
        }
        setIsDefaultView(true)
      } else {
        throw new Error(data.error || "Failed to load leads")
      }
    } catch (err: any) {
      console.error("Failed to load leads by date range:", err)
      setSearchError(err.message || "Failed to load leads for selected date range")
    } finally {
      setIsLoadingDate(false)
    }
  }

  // Load current date's leads automatically ONLY once after auth finishes (prevents Auth re-renders from resetting search/bulk view)
  useEffect(() => {
    if (!isLoading && user && hasPermission("leads.view") && !hasLoadedInitialRef.current) {
      hasLoadedInitialRef.current = true
      loadDateLeads("today", 1, pageSize, "", "", "ALL", "ALL")
    }
  }, [isLoading, user, hasPermission])

  const handlePresetChange = (preset: "today" | "yesterday" | "last7days" | "thisMonth" | "lastMonth" | "custom") => {
    setDatePreset(preset)
    if (preset !== "custom") {
      setSearchQuery("")
      setBulkText("")
      loadDateLeads(preset, 1, pageSize, startDate, endDate, companyFilter, datasourceFilter)
    }
  }

  const handleCompanyChange = (company: CompanyFilter) => {
    setCompanyFilter(company)
    if (isDefaultView) {
      loadDateLeads(datePreset, 1, pageSize, startDate, endDate, company, datasourceFilter)
    } else if (searchQuery.trim()) {
      handleSearchWithFilters(searchQuery.trim(), company, datasourceFilter)
    }
  }

  const handleDatasourceChange = (datasource: string) => {
    setDatasourceFilter(datasource)
    if (isDefaultView) {
      loadDateLeads(datePreset, 1, pageSize, startDate, endDate, companyFilter, datasource)
    } else if (searchQuery.trim()) {
      handleSearchWithFilters(searchQuery.trim(), companyFilter, datasource)
    }
  }

  const handleApplyCustomDate = () => {
    if (!startDate || !endDate) return
    setSearchQuery("")
    setBulkText("")
    loadDateLeads("custom", 1, pageSize, startDate, endDate, companyFilter, datasourceFilter)
  }

  const handlePageSizeChange = (newSize: number) => {
    setPageSize(newSize)
    if (isDefaultView) {
      loadDateLeads(datePreset, 1, newSize, startDate, endDate, companyFilter, datasourceFilter)
    } else {
      setCurrentPage(1)
      setTotalPages(Math.max(1, Math.ceil(totalCount / newSize)))
    }
  }

  const handlePageChange = (newPage: number) => {
    if (newPage < 1 || newPage > totalPages) return
    if (isDefaultView) {
      loadDateLeads(datePreset, newPage, pageSize, startDate, endDate, companyFilter, datasourceFilter)
    } else {
      setCurrentPage(newPage)
    }
  }

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir(prev => (prev === "asc" ? "desc" : "asc"))
    } else {
      setSortField(field)
      setSortDir(field === "bufferArrival" || field === "enquiryDate" || field === "totalFollowups" || field === "tatMinutes" ? "desc" : "asc")
    }
  }

  const displayedResults = useMemo(() => {
    const base = isDefaultView
      ? [...results]
      : results.slice((currentPage - 1) * pageSize, currentPage * pageSize)

    const dir = sortDir === "asc" ? 1 : -1
    base.sort((a, b) => {
      switch (sortField) {
        case "leadId":
          return (a.leadId || "").localeCompare(b.leadId || "") * dir
        case "clientName":
          return (a.clientName || a.mobile || "").localeCompare(b.clientName || b.mobile || "") * dir
        case "company":
          return (a.company || "").localeCompare(b.company || "") * dir
        case "dataSource":
          return (a.dataSource || a.leadSource || "").localeCompare(b.dataSource || b.leadSource || "") * dir
        case "enquiryDate": {
          const ta = a.enquiryDate || a.bufferArrival ? new Date(a.enquiryDate || a.bufferArrival).getTime() : 0
          const tb = b.enquiryDate || b.bufferArrival ? new Date(b.enquiryDate || b.bufferArrival).getTime() : 0
          return (ta - tb) * dir
        }
        case "bufferArrival": {
          const ta = a.bufferArrival ? new Date(a.bufferArrival).getTime() : 0
          const tb = b.bufferArrival ? new Date(b.bufferArrival).getTime() : 0
          return (ta - tb) * dir
        }
        case "kserveStatus":
          return (a.kserveStatus || a.kserveRoute || "").localeCompare(b.kserveStatus || b.kserveRoute || "") * dir
        case "assignedTo":
          return (a.assignedTo || "").localeCompare(b.assignedTo || "") * dir
        case "totalFollowups":
          return ((a.totalFollowups || 0) - (b.totalFollowups || 0)) * dir
        case "tatMinutes":
          return ((a.tatMinutes ?? -1) - (b.tatMinutes ?? -1)) * dir
        case "leadStatus":
          return (a.leadStatus || "").localeCompare(b.leadStatus || "") * dir
        case "finalStatus":
          return (a.finalStatus || "").localeCompare(b.finalStatus || "") * dir
        case "salesPerson":
          return (a.salesPerson || a.currentHolder || a.assignedTo || "").localeCompare(b.salesPerson || b.currentHolder || b.assignedTo || "") * dir
        default:
          return 0
      }
    })
    return base
  }, [results, isDefaultView, currentPage, pageSize, sortField, sortDir])

  async function handleSearchWithFilters(
    queryStr: string,
    company: CompanyFilter = companyFilter,
    datasource: string = datasourceFilter
  ) {
    if (!queryStr) return
    setIsSearching(true)
    setSearchError("")
    setIsDefaultView(false)
    setIsBulkResultView(false)
    setShowBulkSnapshotModal(false)
    setKpiSummary(null)
    setResults([])
    try {
      const res = await fetch(
        `/api/lead-journey?q=${encodeURIComponent(queryStr)}&company=${encodeURIComponent(company)}&datasource=${encodeURIComponent(datasource)}`
      )
      const data = await res.json()
      if (!data.success) throw new Error(data.error || "Search failed")
      const list = data.results || []
      setResults(list)
      setTotalCount(list.length)
      setTotalPages(Math.max(1, Math.ceil(list.length / pageSize)))
      setCurrentPage(1)
    } catch (err: any) {
      setSearchError(err.message || "Failed to search")
    } finally {
      setIsSearching(false)
    }
  }

  async function handleSearch(e?: React.FormEvent) {
    e?.preventDefault()
    if (!searchQuery.trim()) return
    await handleSearchWithFilters(searchQuery.trim(), companyFilter, datasourceFilter)
  }

  async function handleBulkSearch(overrideIds?: string[]) {
    const sourceIds = overrideIds
      ? overrideIds
      : bulkText
          .split(/[\r\n,;\t]+/)
          .map(s => s.trim().replace(/^["']|["']$/g, ""))
          .filter(Boolean)
    const ids = [...new Set(sourceIds)].slice(0, 200)
    if (ids.length === 0) return
    setIsSearching(true)
    setSearchError("")
    setIsDefaultView(false)
    setIsBulkResultView(true)
    setBulkSubmittedIds(ids)
    setKpiSummary(null)
    setResults([])
    try {
      const res = await fetch("/api/lead-journey", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids }),
      })
      const data = await res.json()
      if (!data.success) throw new Error(data.error || "Bulk search failed")
      const list = data.results || []
      setResults(list)
      setTotalCount(list.length)
      setTotalPages(Math.max(1, Math.ceil(list.length / pageSize)))
      setCurrentPage(1)
      setShowBulkSnapshotModal(true)
    } catch (err: any) {
      setSearchError(err.message || "Failed to bulk search")
    } finally {
      setIsSearching(false)
    }
  }

  async function handleViewJourney(lead: LeadJourney) {
    setSelectedLead(lead)
    // Always fetch complete follow-up & KServe details by exact leadId when not yet loaded or incomplete
    if (
      !lead.followups ||
      lead.followups.length === 0 ||
      lead.followups.length < (lead.totalFollowups || 0) ||
      (!lead.isDirectRoute && lead.kserveLeadId === undefined)
    ) {
      try {
        const res = await fetch(`/api/lead-journey?leadId=${encodeURIComponent(lead.leadId)}`, { cache: "no-store" })
        const data = await res.json()
        if (data.success && data.results?.[0]) {
          setSelectedLead(prev => (prev && prev.leadId === lead.leadId ? data.results[0] : prev))
        }
      } catch (err) {
        console.warn("Could not enrich lead journey:", err)
      }
    }
  }

  function handleCSVUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setBulkFileName(file.name)
    const reader = new FileReader()
    reader.onload = (ev) => {
      const text = (ev.target?.result as string) || ""
      const lines = text.split(/\r?\n/).filter(line => line.trim().length > 0)
      if (lines.length === 0) return

      // Auto-detect Lead ID column in multi-column CSV exports, fallback to col 0
      const headerCols = lines[0].split(",").map(c => c.trim().replace(/^["']|["']$/g, ""))
      const detectedIdx = headerCols.findIndex(h => /^lead[_\s-]*id$/i.test(h) || /^id$/i.test(h))
      const colIdx = detectedIdx >= 0 ? detectedIdx : 0
      const hasHeaderRow =
        detectedIdx >= 0 ||
        /^(lead[_\s-]*id|id|mobile|phone|client|sl_?no|sr)/i.test(headerCols[colIdx] || "")

      const dataLines = hasHeaderRow ? lines.slice(1) : lines
      const extracted = dataLines
        .map(row => (row.split(",")[colIdx] || "").trim().replace(/^["']|["']$/g, ""))
        .filter(Boolean)
      const uniqueIds = [...new Set(extracted)].slice(0, 200)
      setBulkText(uniqueIds.join("\n"))
      if (uniqueIds.length > 0) {
        void handleBulkSearch(uniqueIds)
      }
    }
    reader.readAsText(file)
    e.target.value = ""
  }

  function exportCSV() {
    if (results.length === 0) return
    const headers = ["Lead ID", "Client Name", "Mobile", "Email", "Company", "Datasource", "Verified Source", "Enquiry Date & Time", "Buffer Arrival", "TAT", "KServe Status", "Assigned To", "Follow-ups", "Last Followup", "Lead Status", "Final Status", "Sales Person", "Conversion Amount"]
    const rows = results.map(r => [
      r.leadId, r.clientName, r.mobile, r.email,
      r.company, r.dataSource || r.leadSource, r.verifiedSource || "",
      r.enquiryDate || r.bufferArrival, r.bufferArrival, r.tatLabel || "",
      r.kserveStatus || "Direct Route", r.assignedTo,
      r.totalFollowups, r.lastFollowupDate,
      r.leadStatus || "",
      r.finalStatus, r.salesPerson || "",
      r.conversionAmount ?? ""
    ])
    const csv = [headers, ...rows].map(row => row.map(v => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")).join("\n")
    const blob = new Blob([csv], { type: "text/csv" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url; a.download = `lead-search-${Date.now()}.csv`; a.click()
    URL.revokeObjectURL(url)
  }

  const renderSortIcon = (field: SortField) => {
    if (sortField !== field) {
      return <ArrowUpDown className="h-3 w-3 text-white/55 group-hover/th:text-white transition-colors flex-shrink-0" />
    }
    return sortDir === "asc"
      ? <ArrowUp className="h-3.5 w-3.5 text-amber-300 flex-shrink-0" />
      : <ArrowDown className="h-3.5 w-3.5 text-amber-300 flex-shrink-0" />
  }

  if (isLoading) {
    return (
      <DashboardLayout>
        <div className="flex items-center justify-center h-64">
          <RefreshCcw className="h-6 w-6 animate-spin text-slate-400" />
        </div>
      </DashboardLayout>
    )
  }

  const activeKpi = isDefaultView
    ? kpiSummary
    : results.length > 0
    ? computeClientKpiSummary(results)
    : null
  const totalKpiCurrent = activeKpi?.totalLeads.current ?? totalCount
  const assignedKpiCurrent = activeKpi?.assignedLeads.current ?? 0
  const unassignedPct =
    totalKpiCurrent > 0 && activeKpi
      ? Math.round((activeKpi.unassignedLeads.current / totalKpiCurrent) * 100)
      : 0
  const assignedPct =
    totalKpiCurrent > 0 && activeKpi
      ? Math.round((activeKpi.assignedLeads.current / totalKpiCurrent) * 100)
      : 0
  const untouchedOfAssignedPct =
    assignedKpiCurrent > 0 && activeKpi
      ? Math.round((activeKpi.untouchedLeads.current / assignedKpiCurrent) * 100)
      : 0
  const contactedOfAssignedPct =
    assignedKpiCurrent > 0 && activeKpi
      ? Math.round((activeKpi.contactedLeads.current / assignedKpiCurrent) * 100)
      : 0

  const activeFunnel = isDefaultView ? funnelSummary : computeClientFunnelSummary(results)
  const funnelFilterLabel = isDefaultView
    ? `${getPresetDisplayName(datePreset)}${companyFilter !== "ALL" ? ` · ${companyFilter}` : ""}${datasourceFilter !== "ALL" ? ` · ${datasourceFilter}` : ""}`
    : `Search / Bulk Results (${results.length})`

  return (
    <DashboardLayout>
      <div className="space-y-4">
        {/* Header + Compact Animated KPI Summary */}
        <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-3">
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-2xl font-bold text-slate-800 tracking-tight">Lead Lifecycle &amp; Journey Dashboard</h1>
              {companyFilter !== "ALL" && (
                <Badge variant="outline" className={`text-xs font-bold px-2.5 py-0.5 ${getCompanyBadgeStyle(companyFilter)}`}>
                  <Building2 className="h-3 w-3 mr-1" /> {companyFilter}
                </Badge>
              )}
            </div>
            <p className="text-sm text-slate-500 mt-0.5">Track full lead lifecycle — from buffer arrival to final outcome</p>
          </div>

          {/* Search Mode Tabs */}
          <div className="flex gap-2">
            <Button
              variant={!isBulkMode ? "default" : "outline"}
              size="sm"
              onClick={() => setIsBulkMode(false)}
            >
              <Search className="h-4 w-4 mr-2" /> Single Search
            </Button>
            <Button
              variant={isBulkMode ? "default" : "outline"}
              size="sm"
              onClick={() => setIsBulkMode(true)}
            >
              <Upload className="h-4 w-4 mr-2" /> Bulk / CSV Upload
            </Button>
          </div>
        </div>

        {/* Search Panel + Date Range Filter Row (Moved above KPI section) */}
        {!isBulkMode ? (
          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="pb-3">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base flex items-center gap-2">
                    <Search className="h-4 w-4 text-blue-600" /> Single Record Search & Date Filter
                  </CardTitle>
                  <CardDescription>Search by Lead ID, Mobile, Name, or browse incoming leads by date range</CardDescription>
                </div>
                {/* Active Date Preset Badge */}
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className="text-xs bg-slate-50 text-slate-700 border-slate-300 flex items-center gap-1.5 px-2.5 py-1">
                    <Calendar className="h-3.5 w-3.5 text-blue-600" />
                    <span>Active Filter: <strong className="text-slate-900 font-bold">{getPresetDisplayName(datePreset)}</strong></span>
                  </Badge>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-col lg:flex-row items-stretch lg:items-center gap-3">
                {/* Search Form (Left Side) */}
                <form onSubmit={handleSearch} className="flex-1 flex gap-2">
                  <Input
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    placeholder="Search by Lead ID (e.g. FB_AHV-...), Mobile (9876543210), or Name..."
                    className="flex-1 h-10 text-sm"
                    disabled={isSearching}
                  />
                  <Button type="submit" disabled={isSearching || !searchQuery.trim()} className="h-10 px-4 bg-blue-600 hover:bg-blue-700 text-white">
                    {isSearching ? <RefreshCcw className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                    <span className="ml-1.5 hidden sm:inline font-semibold">Search</span>
                  </Button>
                </form>

                {/* Divider on large screens */}
                <div className="hidden lg:block w-px h-8 bg-slate-200" />

                {/* Date Presets Selector (Right Side of Search Section) */}
                <div className="flex flex-wrap items-center gap-1 bg-slate-100/80 p-1 rounded-lg border border-slate-200">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 px-2 flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5 text-slate-400" /> Date:
                  </span>
                  {[
                    { key: "today", label: "Today" },
                    { key: "yesterday", label: "Yesterday" },
                    { key: "last7days", label: "Last 7 Days" },
                    { key: "thisMonth", label: "This Month" },
                    { key: "lastMonth", label: "Last Month" },
                    { key: "custom", label: "Custom" },
                  ].map(p => {
                    const isActive = datePreset === p.key && isDefaultView
                    const isCurrentLoading = isLoadingDate && datePreset === p.key
                    return (
                      <button
                        key={p.key}
                        type="button"
                        onClick={() => handlePresetChange(p.key as any)}
                        disabled={isLoadingDate}
                        className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-all flex items-center gap-1.5 ${
                          isActive
                            ? "bg-blue-600 text-white shadow-xs font-bold"
                            : "text-slate-600 hover:bg-slate-200/70 hover:text-slate-900"
                        } ${isLoadingDate ? "cursor-wait opacity-80" : ""}`}
                      >
                        {isCurrentLoading && <RefreshCcw className="h-3 w-3 animate-spin text-white" />}
                        <span>{p.label}</span>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Company & Datasource Filter Row */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-100">
                <div className="flex flex-wrap items-center gap-2.5">
                  {/* Company Filter Pills */}
                  <div className="flex flex-wrap items-center gap-1.5 bg-slate-100/80 p-1 rounded-lg border border-slate-200">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 px-2 flex items-center gap-1">
                      <Building2 className="h-3.5 w-3.5 text-slate-400" /> Company:
                    </span>
                    {(
                      [
                        { key: "ALL", label: "All Companies", activeClass: "bg-slate-800 text-white" },
                        { key: "KAPPL", label: "KAPPL", activeClass: "bg-blue-600 text-white" },
                        { key: "KTAHV", label: "KTAHV", activeClass: "bg-emerald-600 text-white" },
                        { key: "VILLARAAG", label: "VILLARAAG", activeClass: "bg-purple-600 text-white" },
                        { key: "KAC", label: "KAC", activeClass: "bg-amber-600 text-white" },
                      ] as const
                    ).map(c => {
                      const isActive = companyFilter === c.key
                      return (
                        <button
                          key={c.key}
                          type="button"
                          onClick={() => handleCompanyChange(c.key)}
                          disabled={isLoadingDate || isSearching}
                          className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-all flex items-center gap-1 ${
                            isActive
                              ? `${c.activeClass} shadow-xs font-bold`
                              : "text-slate-600 hover:bg-slate-200/70 hover:text-slate-900"
                          } ${isLoadingDate ? "cursor-wait opacity-80" : ""}`}
                        >
                          <span>{c.label}</span>
                        </button>
                      )
                    })}
                  </div>

                  {/* Datasource Filter (Beside Company Filter) */}
                  <div className="flex items-center gap-1.5 bg-slate-100/80 p-1 rounded-lg border border-slate-200">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 pl-2 pr-1 flex items-center gap-1">
                      <Database className="h-3.5 w-3.5 text-slate-400" /> Datasource:
                    </span>
                    <select
                      aria-label="Filter by Datasource"
                      value={datasourceFilter}
                      onChange={e => handleDatasourceChange(e.target.value)}
                      disabled={isLoadingDate || isSearching}
                      className="h-7 max-w-[230px] rounded-md border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer disabled:opacity-60"
                    >
                      <option value="ALL">All Datasources</option>
                      {availableDatasources.map(src => (
                        <option key={src} value={src}>
                          {src}
                        </option>
                      ))}
                      {datasourceFilter !== "ALL" && !availableDatasources.includes(datasourceFilter) && (
                        <option value={datasourceFilter}>{datasourceFilter}</option>
                      )}
                    </select>
                  </div>
                </div>

                {(companyFilter !== "ALL" || datasourceFilter !== "ALL") && (
                  <button
                    type="button"
                    onClick={() => {
                      setCompanyFilter("ALL")
                      setDatasourceFilter("ALL")
                      if (isDefaultView) {
                        loadDateLeads(datePreset, 1, pageSize, startDate, endDate, "ALL", "ALL")
                      } else if (searchQuery.trim()) {
                        handleSearchWithFilters(searchQuery.trim(), "ALL", "ALL")
                      }
                    }}
                    className="text-xs font-semibold text-blue-600 hover:text-blue-800 hover:underline"
                  >
                    Clear Filters
                  </button>
                )}
              </div>

              {/* Custom Date Pickers (Shown when Custom is selected) */}
              {datePreset === "custom" && isDefaultView && (
                <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-3 bg-blue-50/50 p-3 rounded-lg border border-blue-100">
                  <span className="text-xs font-bold text-slate-700 flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5 text-blue-600" /> Custom Date Range:
                  </span>
                  <div className="flex items-center gap-2">
                    <label className="text-xs text-slate-500 font-medium">From:</label>
                    <Input
                      type="date"
                      value={startDate}
                      onChange={e => setStartDate(e.target.value)}
                      className="h-8 w-36 text-xs bg-white"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="text-xs text-slate-500 font-medium">To:</label>
                    <Input
                      type="date"
                      value={endDate}
                      onChange={e => setEndDate(e.target.value)}
                      className="h-8 w-36 text-xs bg-white"
                    />
                  </div>
                  <Button
                    size="sm"
                    className="h-8 text-xs bg-blue-600 hover:bg-blue-700 text-white font-semibold px-3"
                    onClick={handleApplyCustomDate}
                    disabled={!startDate || !endDate || isLoadingDate}
                  >
                    Apply Filter
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Bulk ID Search</CardTitle>
              <CardDescription>Paste Lead IDs (one per line or comma-separated), or upload a CSV file</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <textarea
                className="w-full h-32 border border-slate-200 rounded-lg p-3 text-sm font-mono resize-none focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder={"FB_AHV-1086456400903661\n5bc2452b-88e2-...\n9876543210"}
                value={bulkText}
                onChange={e => setBulkText(e.target.value)}
              />
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload className="h-4 w-4 mr-2" /> Upload CSV
                </Button>
                <input ref={fileInputRef} type="file" accept=".csv,.txt" className="hidden" onChange={handleCSVUpload} />
                <Button
                  size="sm"
                  onClick={() => handleBulkSearch()}
                  disabled={isSearching || !bulkText.trim()}
                >
                  {isSearching ? <RefreshCcw className="h-4 w-4 animate-spin mr-2" /> : <Search className="h-4 w-4 mr-2" />}
                  Search {bulkText.split(/[\r\n,;\t]+/).filter(Boolean).length > 0 && `(${bulkText.split(/[\r\n,;\t]+/).filter(Boolean).length} IDs)`}
                </Button>
                {isBulkResultView && bulkSubmittedIds.length > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => setShowBulkSnapshotModal(true)}
                    className="bg-indigo-600 hover:bg-indigo-700 text-white border border-indigo-700 font-bold shadow-xs"
                  >
                    <Layers className="h-4 w-4 mr-1.5" />
                    Bulk Summary Popup ({results.length}/{bulkSubmittedIds.length})
                  </Button>
                )}
                {bulkFileName && (
                  <span className="text-xs text-slate-500 font-medium">
                    File: <strong className="text-slate-700">{bulkFileName}</strong>
                  </span>
                )}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Instant Quick Search & Filter Loader Banner */}
        {(isSearching || isLoadingDate) && (
          <div
            role="status"
            aria-live="polite"
            className="relative overflow-hidden rounded-xl border border-blue-200 bg-gradient-to-r from-blue-50 via-indigo-50/80 to-white px-4 py-3 shadow-xs animate-in fade-in duration-150"
          >
            <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-blue-600 via-indigo-500 to-purple-600 animate-pulse" />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="h-7 w-7 rounded-lg bg-blue-600 text-white flex items-center justify-center shadow-xs">
                  <RefreshCcw className="h-4 w-4 animate-spin" />
                </div>
                <div>
                  <p className="text-xs sm:text-sm font-extrabold text-slate-900">
                    {isSearching
                      ? `Searching Lead Lifecycle${searchQuery.trim() ? ` for "${searchQuery.trim()}"` : ""}...`
                      : `Loading ${getPresetDisplayName(datePreset)} Lifecycle Data...`}
                  </p>
                  <p className="text-[11px] text-slate-500 font-medium">
                    Fetching live status across Master Buffer, KServe AI Voice &amp; Sales FMS
                  </p>
                </div>
              </div>
              <span className="text-[11px] font-bold text-blue-700 bg-blue-100/80 border border-blue-200 px-2.5 py-0.5 rounded-full animate-pulse">
                Syncing Live...
              </span>
            </div>

            {isSearching && results.length === 0 && (
              <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="h-9 rounded-lg bg-slate-200/70 animate-pulse" />
                <div className="h-9 rounded-lg bg-slate-200/70 animate-pulse" />
                <div className="h-9 rounded-lg bg-slate-200/70 animate-pulse" />
              </div>
            )}
          </div>
        )}

        {/* Compact Animated Header KPI Waterfall Strip (1st Unassigned -> Assigned -> Untouched [KServe + Sales Team] + Contacted [Converted + Cold + Under Follow-up]) */}
        {(isDefaultView || results.length > 0) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 xl:grid-cols-12 gap-3">
            <HeaderKpiCard
              title="Total Leads"
              caption="Received in Master Buffer"
              metric={activeKpi?.totalLeads}
              comparisonLabel={activeKpi?.comparisonLabel}
              icon={<Users className="h-4 w-4" />}
              accent="blue"
              className="lg:col-span-2 xl:col-span-2"
              hideComparison={!isDefaultView}
              splitItems={
                (activeKpi?.deletedLeadsCount ?? 0) > 0
                  ? [
                      {
                        label: "Assigned",
                        value: activeKpi?.assignedLeads.current ?? 0,
                        boxClass: "bg-blue-50/70 border-blue-200/80",
                        valueClass: "text-blue-900",
                        dotClass: "bg-blue-500",
                      },
                      {
                        label: "Deleted",
                        value: activeKpi?.deletedLeadsCount ?? 0,
                        boxClass: "bg-slate-50 border-slate-200/80",
                        valueClass: "text-slate-700",
                        dotClass: "bg-slate-400",
                      },
                    ]
                  : [
                      {
                        label: "Assigned",
                        value: activeKpi?.assignedLeads.current ?? 0,
                        boxClass: "bg-blue-50/70 border-blue-200/80",
                        valueClass: "text-blue-900",
                        dotClass: "bg-blue-500",
                      },
                      {
                        label: "Unassigned",
                        value: activeKpi?.unassignedLeads.current ?? 0,
                        boxClass: "bg-rose-50/60 border-rose-200/80",
                        valueClass: "text-rose-800",
                        dotClass: "bg-rose-500",
                      },
                    ]
              }
              loading={isDefaultView ? isLoadingDate : isSearching}
              delayMs={0}
            />
            <HeaderKpiCard
              title="1st Unassigned"
              caption="Received · 1st Assign Pending"
              metric={activeKpi?.unassignedLeads}
              comparisonLabel={activeKpi?.comparisonLabel}
              subLabel={activeKpi ? `${unassignedPct}%` : undefined}
              icon={<AlertCircle className="h-4 w-4" />}
              accent="rose"
              invertTrend
              className="lg:col-span-2 xl:col-span-2"
              hideComparison={!isDefaultView}
              splitItems={[
                {
                  label: "1st Assign Pending",
                  value: activeKpi?.unassignedLeads.current ?? 0,
                  boxClass: "bg-rose-50/80 border-rose-200/80",
                  valueClass: "text-rose-800",
                  dotClass: "bg-rose-500",
                },
              ]}
              loading={isDefaultView ? isLoadingDate : isSearching}
              delayMs={50}
            />
            <HeaderKpiCard
              title="Assigned / Routed"
              caption="Assigned to KServe or Sales"
              metric={activeKpi?.assignedLeads}
              comparisonLabel={activeKpi?.comparisonLabel}
              subLabel={activeKpi ? `${assignedPct}%` : undefined}
              icon={<UserCheck className="h-4 w-4" />}
              accent="indigo"
              className="lg:col-span-2 xl:col-span-2"
              hideComparison={!isDefaultView}
              splitItems={[
                {
                  label: "KServe",
                  value: activeKpi?.assignedSplit.kserve ?? 0,
                  boxClass: "bg-violet-50/80 border-violet-200/80",
                  valueClass: "text-violet-900",
                  dotClass: "bg-violet-500",
                },
                {
                  label: "Sales Team",
                  value: activeKpi?.assignedSplit.salesTeam ?? 0,
                  boxClass: "bg-indigo-50/80 border-indigo-200/80",
                  valueClass: "text-indigo-900",
                  dotClass: "bg-indigo-500",
                },
              ]}
              loading={isDefaultView ? isLoadingDate : isSearching}
              delayMs={100}
            />
            <HeaderKpiCard
              title="Untouched / Pending"
              caption="Assigned · No Follow-up Yet"
              metric={activeKpi?.untouchedLeads}
              comparisonLabel={activeKpi?.comparisonLabel}
              subLabel={activeKpi ? `${untouchedOfAssignedPct}% of Assigned` : undefined}
              icon={<Hourglass className="h-4 w-4" />}
              accent="amber"
              invertTrend
              className="lg:col-span-3 xl:col-span-3"
              hideComparison={!isDefaultView}
              splitItems={[
                {
                  label: "KServe",
                  value: activeKpi?.untouchedSplit.kserve ?? 0,
                  boxClass: "bg-violet-50/80 border-violet-200/80",
                  valueClass: "text-violet-900",
                  dotClass: "bg-violet-500",
                },
                {
                  label: "Sales Team",
                  value: activeKpi?.untouchedSplit.salesTeam ?? 0,
                  boxClass: "bg-amber-50/90 border-amber-200/90",
                  valueClass: "text-amber-900",
                  dotClass: "bg-amber-500",
                },
              ]}
              loading={isDefaultView ? isLoadingDate : isSearching}
              delayMs={150}
            />
            <HeaderKpiCard
              title="Contacted / Follow-up"
              caption="Assigned · Follow-up Done"
              metric={activeKpi?.contactedLeads}
              comparisonLabel={activeKpi?.comparisonLabel}
              subLabel={activeKpi ? `${contactedOfAssignedPct}% of Assigned` : undefined}
              icon={<PhoneCall className="h-4 w-4" />}
              accent="emerald"
              className="lg:col-span-3 xl:col-span-3"
              hideComparison={!isDefaultView}
              splitItems={[
                {
                  label: "Converted",
                  value: activeKpi?.contactedSplit.converted ?? 0,
                  boxClass: "bg-emerald-50/90 border-emerald-200/90",
                  valueClass: "text-emerald-800",
                  dotClass: "bg-emerald-500",
                },
                {
                  label: "Cold",
                  value: activeKpi?.contactedSplit.cold ?? 0,
                  boxClass: "bg-rose-50/75 border-rose-200/80",
                  valueClass: "text-rose-800",
                  dotClass: "bg-rose-500",
                },
                {
                  label: "Under Follow-up",
                  value: activeKpi?.contactedSplit.underFollowup ?? 0,
                  boxClass: "bg-sky-50/85 border-sky-200/85",
                  valueClass: "text-sky-900",
                  dotClass: "bg-sky-500",
                },
              ]}
              loading={isDefaultView ? isLoadingDate : isSearching}
              delayMs={200}
            />
          </div>
        )}

        {/* Heading Analytics Section: 3D Conversion & Sales Funnel Infographic + Source Sub-Funnel + Lead Popup */}
        <LeadConversionFunnel
          funnel={activeFunnel}
          loading={isDefaultView ? isLoadingFunnel : isSearching}
          filterSummaryLabel={funnelFilterLabel}
          isDefaultView={isDefaultView}
          isSearchMode={!isDefaultView}
          datePreset={datePreset}
          startDate={startDate}
          endDate={endDate}
          companyFilter={companyFilter}
          datasourceFilter={datasourceFilter}
          localLeads={results}
          onSelectJourney={lead => handleViewJourney(lead as LeadJourney)}
          onSelectEnquiry={lead => setEnquiryLead(lead as LeadJourney)}
        />

        {/* Error */}
        {searchError && (
          <div className="bg-red-50 border border-red-200 rounded-lg px-4 py-3 flex items-center gap-3">
            <XCircle className="h-4 w-4 text-red-500 flex-shrink-0" />
            <p className="text-sm text-red-700">{searchError}</p>
          </div>
        )}

        {/* Loading Date Range Leads */}
        {isLoadingDate && results.length === 0 && (
          <div className="flex flex-col items-center justify-center py-16 gap-3 text-slate-500">
            <RefreshCcw className="h-7 w-7 animate-spin text-blue-600" />
            <p className="text-sm font-medium">Loading {getPresetDisplayName(datePreset)} leads...</p>
          </div>
        )}

        {/* Results */}
        {results.length > 0 && (
          <Card className="border-slate-200 shadow-sm overflow-hidden">
            <CardHeader className="pb-3 border-b border-slate-100 bg-slate-50/60">
              <div className="flex items-center justify-between flex-wrap gap-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <CardTitle className="text-base font-bold text-slate-900">
                      {isDefaultView ? (
                        <>📅 {getPresetDisplayName(datePreset)}'s Leads</>
                      ) : (
                        <>🔍 Search Results</>
                      )}
                      <span className="text-sm font-normal text-slate-500 ml-1.5">
                        ({totalCount.toLocaleString("en-IN")} Total Leads)
                      </span>
                    </CardTitle>
                    {isDefaultView ? (
                      <Badge className="bg-blue-100 text-blue-800 border-blue-200 text-xs font-semibold">
                        {getPresetDisplayName(datePreset)}
                      </Badge>
                    ) : (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-xs h-6 px-2 text-blue-600 hover:text-blue-800 font-semibold"
                        onClick={() => {
                          setSearchQuery("")
                          setBulkText("")
                          handlePresetChange("today")
                        }}
                      >
                        ← Back to Today's Leads
                      </Button>
                    )}
                  </div>
                  <CardDescription className="mt-1 text-xs">
                    {isDefaultView
                      ? `Showing page ${currentPage} of ${totalPages} (${pageSize} leads/page). Click 'View Journey' to see full lifecycle timeline.`
                      : `Found ${results.length} results matching query. Click 'View Journey' to see full lifecycle timeline.`}
                  </CardDescription>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  {!isDefaultView && isBulkResultView && (
                    <Button
                      type="button"
                      variant="default"
                      size="sm"
                      onClick={() => setShowBulkSnapshotModal(true)}
                      className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold shadow-xs"
                    >
                      <Layers className="h-4 w-4 mr-1.5" /> Bulk Summary Popup
                    </Button>
                  )}
                  {isDefaultView && (
                    <Button 
                      variant="outline" 
                      size="sm" 
                      onClick={() => loadDateLeads(datePreset, currentPage, pageSize, startDate, endDate, companyFilter, datasourceFilter)} 
                      disabled={isLoadingDate}
                    >
                      <RefreshCcw className={`h-4 w-4 mr-2 ${isLoadingDate ? "animate-spin" : ""}`} /> Refresh
                    </Button>
                  )}
                  <Button variant="outline" size="sm" onClick={exportCSV}>
                    <Download className="h-4 w-4 mr-2" /> Export CSV
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent className="p-0 relative min-h-[220px]">
              {/* Visual Loading Overlay when switching dates, company, datasource or pages */}
              {isLoadingDate && (
                <div className="absolute inset-0 bg-white/75 backdrop-blur-[1px] z-40 flex flex-col items-center justify-center gap-2">
                  <RefreshCcw className="h-8 w-8 animate-spin text-blue-600" />
                  <p className="text-xs font-bold text-slate-700 tracking-wide uppercase">
                    Loading {getPresetDisplayName(datePreset)} {companyFilter !== "ALL" ? `(${companyFilter}) ` : ""}{datasourceFilter !== "ALL" ? `· ${datasourceFilter} ` : ""}leads...
                  </p>
                </div>
              )}
              <div className="relative w-full max-h-[68vh] overflow-auto journey-scroll">
                <table className="w-full caption-bottom text-sm border-separate border-spacing-0">
                  <thead>
                    <tr className="bg-[#231649] text-white">
                      {/* Frozen Col 1: Lead ID (locked exact 160px) */}
                      <th
                        onClick={() => handleSort("leadId")}
                        className="group/th sticky top-0 left-0 z-40 bg-[#231649] p-0 text-left text-xs font-bold text-white whitespace-nowrap border-b border-r border-[#37246e] cursor-pointer select-none hover:bg-[#2f1e61] transition-colors w-[160px] min-w-[160px] max-w-[160px] overflow-hidden"
                      >
                        <div className="w-[160px] max-w-[160px] px-3 py-3 flex items-center justify-between gap-1.5 overflow-hidden">
                          <span className="truncate">Lead ID</span>
                          {renderSortIcon("leadId")}
                        </div>
                      </th>
                      {/* Frozen Col 2: Client (Name, Mobile, Email — locked exact 260px at left-160px) */}
                      <th
                        onClick={() => handleSort("clientName")}
                        className="group/th sticky top-0 left-[160px] z-40 bg-[#231649] p-0 text-left text-xs font-bold text-white whitespace-nowrap border-b border-r border-[#432c84] shadow-[4px_0_8px_-2px_rgba(0,0,0,0.32)] cursor-pointer select-none hover:bg-[#2f1e61] transition-colors w-[260px] min-w-[260px] max-w-[260px] overflow-hidden"
                      >
                        <div className="w-[260px] max-w-[260px] px-3 py-3 flex items-center justify-between gap-1.5 overflow-hidden">
                          <span className="truncate">Client (Name · Mobile · Email)</span>
                          {renderSortIcon("clientName")}
                        </div>
                      </th>
                      {/* Col 3: Company */}
                      <th
                        onClick={() => handleSort("company")}
                        className="group/th sticky top-0 z-30 bg-[#231649] px-3 py-3 text-left text-xs font-bold text-white whitespace-nowrap border-b border-[#37246e] cursor-pointer select-none hover:bg-[#2f1e61] transition-colors min-w-[110px]"
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span>Company</span>
                          {renderSortIcon("company")}
                        </div>
                      </th>
                      {/* Col 4: Datasource */}
                      <th
                        onClick={() => handleSort("dataSource")}
                        className="group/th sticky top-0 z-30 bg-[#231649] px-3 py-3 text-left text-xs font-bold text-white whitespace-nowrap border-b border-[#37246e] cursor-pointer select-none hover:bg-[#2f1e61] transition-colors min-w-[190px]"
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span>Datasource</span>
                          {renderSortIcon("dataSource")}
                        </div>
                      </th>
                      {/* Col 5: Enquiry Date & Time */}
                      <th
                        onClick={() => handleSort("enquiryDate")}
                        className="group/th sticky top-0 z-30 bg-[#231649] px-3 py-3 text-left text-xs font-bold text-white whitespace-nowrap border-b border-[#37246e] cursor-pointer select-none hover:bg-[#2f1e61] transition-colors min-w-[160px]"
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span>Enquiry Date &amp; Time</span>
                          {renderSortIcon("enquiryDate")}
                        </div>
                      </th>
                      {/* Col 6: Buffer Arrival */}
                      <th
                        onClick={() => handleSort("bufferArrival")}
                        className="group/th sticky top-0 z-30 bg-[#231649] px-3 py-3 text-left text-xs font-bold text-white whitespace-nowrap border-b border-[#37246e] cursor-pointer select-none hover:bg-[#2f1e61] transition-colors min-w-[155px]"
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span>Buffer Arrival</span>
                          {renderSortIcon("bufferArrival")}
                        </div>
                      </th>
                      {/* Col 7: TAT (Moved right of Buffer Arrival) */}
                      <th
                        onClick={() => handleSort("tatMinutes")}
                        className="group/th sticky top-0 z-30 bg-[#231649] px-3 py-3 text-left text-xs font-bold text-white whitespace-nowrap border-b border-[#37246e] cursor-pointer select-none hover:bg-[#2f1e61] transition-colors min-w-[115px]"
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span>TAT</span>
                          {renderSortIcon("tatMinutes")}
                        </div>
                      </th>
                      {/* Col 8: KServe Status */}
                      <th
                        onClick={() => handleSort("kserveStatus")}
                        className="group/th sticky top-0 z-30 bg-[#231649] px-3 py-3 text-left text-xs font-bold text-white whitespace-nowrap border-b border-[#37246e] cursor-pointer select-none hover:bg-[#2f1e61] transition-colors min-w-[140px]"
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span>KServe Status</span>
                          {renderSortIcon("kserveStatus")}
                        </div>
                      </th>
                      {/* Col 9: Assigned To */}
                      <th
                        onClick={() => handleSort("assignedTo")}
                        className="group/th sticky top-0 z-30 bg-[#231649] px-3 py-3 text-left text-xs font-bold text-white whitespace-nowrap border-b border-[#37246e] cursor-pointer select-none hover:bg-[#2f1e61] transition-colors min-w-[135px]"
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span>Assigned To</span>
                          {renderSortIcon("assignedTo")}
                        </div>
                      </th>
                      {/* Col 10: Follow-ups */}
                      <th
                        onClick={() => handleSort("totalFollowups")}
                        className="group/th sticky top-0 z-30 bg-[#231649] px-3 py-3 text-left text-xs font-bold text-white whitespace-nowrap border-b border-[#37246e] cursor-pointer select-none hover:bg-[#2f1e61] transition-colors min-w-[130px]"
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span>Follow-ups</span>
                          {renderSortIcon("totalFollowups")}
                        </div>
                      </th>
                      {/* Col 11: Lead Status */}
                      <th
                        onClick={() => handleSort("leadStatus")}
                        className="group/th sticky top-0 z-30 bg-[#231649] px-3 py-3 text-left text-xs font-bold text-white whitespace-nowrap border-b border-[#37246e] cursor-pointer select-none hover:bg-[#2f1e61] transition-colors min-w-[125px]"
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span>Lead Status</span>
                          {renderSortIcon("leadStatus")}
                        </div>
                      </th>
                      {/* Col 12: Final Status */}
                      <th
                        onClick={() => handleSort("finalStatus")}
                        className="group/th sticky top-0 z-30 bg-[#231649] px-3 py-3 text-left text-xs font-bold text-white whitespace-nowrap border-b border-[#37246e] cursor-pointer select-none hover:bg-[#2f1e61] transition-colors min-w-[165px]"
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span>Final Status</span>
                          {renderSortIcon("finalStatus")}
                        </div>
                      </th>
                      {/* Col 13: Sales Person */}
                      <th
                        onClick={() => handleSort("salesPerson")}
                        className="group/th sticky top-0 z-30 bg-[#231649] px-3 py-3 text-left text-xs font-bold text-white whitespace-nowrap border-b border-[#37246e] cursor-pointer select-none hover:bg-[#2f1e61] transition-colors min-w-[155px]"
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span>Sales Person</span>
                          {renderSortIcon("salesPerson")}
                        </div>
                      </th>
                      {/* Col 14: Actions */}
                      <th className="sticky top-0 z-30 bg-[#231649] px-3 py-3 text-left text-xs font-bold text-white whitespace-nowrap border-b border-[#37246e] min-w-[245px]">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {displayedResults.map((lead, i) => (
                      <tr key={lead.leadId || i} className="group bg-white hover:bg-[#f2f6ff] text-sm transition-colors">
                        {/* Frozen Cell 1: Lead ID (100% opaque solid background + exact 160px inner clipping wrapper) */}
                        <td
                          className="sticky left-0 z-20 bg-white group-hover:bg-[#f2f6ff] p-0 border-b border-r border-slate-200 w-[160px] min-w-[160px] max-w-[160px] overflow-hidden transition-colors"
                          title={lead.leadId}
                        >
                          <div className="w-[160px] max-w-[160px] px-3 py-2.5 font-mono text-xs text-slate-700 overflow-hidden text-ellipsis whitespace-nowrap">
                            {lead.leadId || "—"}
                          </div>
                        </td>
                        {/* Frozen Cell 2: Client Name + Mobile + Email (100% opaque solid background + exact 260px inner clipping wrapper) */}
                        <td className="sticky left-[160px] z-20 bg-white group-hover:bg-[#f2f6ff] p-0 border-b border-r border-slate-300 shadow-[4px_0_8px_-2px_rgba(15,23,42,0.12)] w-[260px] min-w-[260px] max-w-[260px] overflow-hidden transition-colors">
                          <div className="w-[260px] max-w-[260px] px-3 py-2.5 space-y-0.5 overflow-hidden">
                            <p className="font-semibold text-slate-900 text-xs truncate" title={lead.clientName || ""}>
                              {lead.clientName || "—"}
                            </p>
                            <div className="flex items-center gap-1 text-[11px] text-slate-600 overflow-hidden">
                              <Phone className="h-3 w-3 text-slate-400 flex-shrink-0" />
                              <span className="font-medium truncate">{lead.mobile || "—"}</span>
                            </div>
                            {lead.email && (
                              <div className="flex items-center gap-1 text-[11px] text-slate-500 overflow-hidden">
                                <Mail className="h-3 w-3 text-slate-400 flex-shrink-0" />
                                <span className="truncate" title={lead.email}>{lead.email}</span>
                              </div>
                            )}
                          </div>
                        </td>
                        {/* Cell 3: Company */}
                        <td className="px-3 py-2.5 border-b border-slate-200/80 whitespace-nowrap bg-white group-hover:bg-[#f2f6ff] transition-colors">
                          {lead.company ? (
                            <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold border ${getCompanyBadgeStyle(lead.company)}`}>
                              {lead.company}
                            </span>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                        {/* Cell 4: Datasource */}
                        <td className="px-3 py-2.5 border-b border-slate-200/80 max-w-[230px] bg-white group-hover:bg-[#f2f6ff] transition-colors">
                          <div className="space-y-1 min-w-0">
                            <p
                              className="text-xs text-slate-700 font-medium truncate"
                              title={lead.dataSource || lead.leadSource || ""}
                            >
                              {lead.dataSource || lead.leadSource || "—"}
                            </p>
                            {lead.verifiedSource && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200 text-[10px] font-semibold">
                                <Database className="h-2.5 w-2.5 text-slate-400" />
                                {lead.verifiedSource}
                              </span>
                            )}
                          </div>
                        </td>
                        {/* Cell 5: Enquiry Date & Time */}
                        <td className="px-3 py-2.5 border-b border-slate-200/80 text-xs text-slate-700 font-medium whitespace-nowrap bg-white group-hover:bg-[#f2f6ff] transition-colors">
                          {formatDate(lead.enquiryDate || lead.bufferArrival)}
                        </td>
                        {/* Cell 6: Buffer Arrival */}
                        <td className="px-3 py-2.5 border-b border-slate-200/80 text-xs text-slate-500 whitespace-nowrap bg-white group-hover:bg-[#f2f6ff] transition-colors">
                          {formatDate(lead.bufferArrival)}
                        </td>
                        {/* Cell 7: TAT (Moved right of Buffer Arrival) */}
                        <td className="px-3 py-2.5 border-b border-slate-200/80 whitespace-nowrap bg-white group-hover:bg-[#f2f6ff] transition-colors">
                          <div className="flex flex-col items-start gap-0.5">
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold border ${getTatBadgeStyle(lead.tatMinutes, lead.tatStage)}`}>
                              <Clock className="h-3 w-3" />
                              {lead.tatLabel || "—"}
                            </span>
                            {lead.tatStage && (
                              <span className="text-[10px] text-slate-400 font-medium pl-0.5">
                                {lead.tatStage}
                              </span>
                            )}
                          </div>
                        </td>
                        {/* Cell 8: KServe Status */}
                        <td className="px-3 py-2.5 border-b border-slate-200/80 whitespace-nowrap bg-white group-hover:bg-[#f2f6ff] transition-colors">
                          {getKserveStatusBadge(lead.kserveStatus, lead.kserveRoute)}
                        </td>
                        {/* Cell 9: Assigned To */}
                        <td className="px-3 py-2.5 border-b border-slate-200/80 text-xs text-slate-700 whitespace-nowrap bg-white group-hover:bg-[#f2f6ff] transition-colors">
                          <p className="font-medium text-slate-800">{lead.assignedTo || "—"}</p>
                        </td>
                        {/* Cell 10: Follow-ups */}
                        <td className="px-3 py-2.5 border-b border-slate-200/80 whitespace-nowrap bg-white group-hover:bg-[#f2f6ff] transition-colors">
                          <div className="flex items-center gap-1.5">
                            <PhoneCall className="h-3.5 w-3.5 text-slate-400" />
                            <span className="text-xs font-bold text-slate-800">{lead.totalFollowups}</span>
                          </div>
                          {lead.lastFollowupDate && (
                            <p className="text-[11px] text-slate-500 mt-0.5">{formatDate(lead.lastFollowupDate)}</p>
                          )}
                        </td>
                        {/* Cell 11: Lead Status */}
                        <td className="px-3 py-2.5 border-b border-slate-200/80 whitespace-nowrap bg-white group-hover:bg-[#f2f6ff] transition-colors">
                          <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] border ${getLeadStatusBadgeStyle(lead.leadStatus)}`}>
                            {lead.leadStatus || "New"}
                          </span>
                        </td>
                        {/* Cell 12: Final Status */}
                        <td className="px-3 py-2.5 border-b border-slate-200/80 bg-white group-hover:bg-[#f2f6ff] transition-colors">
                          {lead.finalStatus ? (
                            <span className={`text-xs px-2.5 py-1 rounded-full border inline-block whitespace-nowrap ${getFinalStatusColor(lead.finalStatus)}`}>
                              {lead.finalStatus}
                            </span>
                          ) : (
                            <span className="text-xs text-slate-400 font-medium">—</span>
                          )}
                          {lead.conversionAmount && lead.conversionAmount > 0 && (
                            <p className="text-xs text-emerald-600 font-bold mt-0.5">
                              ₹{lead.conversionAmount.toLocaleString("en-IN")}
                            </p>
                          )}
                        </td>
                        {/* Cell 13: Sales Person (Actual connected DialShree person — never campaign bucket) */}
                        <td className="px-3 py-2.5 border-b border-slate-200/80 text-xs text-slate-700 whitespace-nowrap bg-white group-hover:bg-[#f2f6ff] transition-colors">
                          {lead.salesPerson ? (
                            <>
                              <div className="flex items-center gap-1.5">
                                <User className="h-3.5 w-3.5 text-indigo-500 flex-shrink-0" />
                                <span className="font-bold text-slate-900">
                                  {lead.salesPerson}
                                </span>
                              </div>
                              {lead.assignedTo && lead.salesPerson.toLowerCase() !== lead.assignedTo.toLowerCase() && (
                                <p className="text-[10px] text-slate-400 pl-5">Queue: {lead.assignedTo}</p>
                              )}
                            </>
                          ) : (
                            <span className="text-xs text-slate-400 font-medium">—</span>
                          )}
                        </td>
                        {/* Cell 14: Actions (View Enquiry + View Journey) */}
                        <td className="px-3 py-2.5 border-b border-slate-200/80 whitespace-nowrap bg-white group-hover:bg-[#f2f6ff] transition-colors">
                          <div className="flex items-center gap-1.5">
                            <Button
                              size="sm"
                              variant="outline"
                              className="text-xs h-7 px-2.5 border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-semibold shadow-2xs transition-all"
                              onClick={() => setEnquiryLead(lead)}
                            >
                              <FileText className="h-3.5 w-3.5 mr-1 text-emerald-600" /> View Enquiry
                            </Button>
                            <Button
                              size="sm"
                              className="text-xs h-7 px-3 bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 text-white border-0 shadow-xs hover:shadow-md transition-all font-semibold"
                              onClick={() => handleViewJourney(lead)}
                            >
                              <Eye className="h-3.5 w-3.5 mr-1.5" /> View Journey
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Table Footer with Record Count, 50/100/200 Select & Paging Navigation */}
              <div className="p-4 border-t border-slate-200 bg-slate-50/70 flex flex-col md:flex-row items-center justify-between gap-4">
                {/* Left: Record Range Summary */}
                <div className="text-xs text-slate-600 font-medium flex items-center gap-2">
                  <span>
                    Showing <strong className="text-slate-900 font-bold">{totalCount === 0 ? 0 : (currentPage - 1) * pageSize + 1}</strong> to{" "}
                    <strong className="text-slate-900 font-bold">{totalCount === 0 ? 0 : Math.min(currentPage * pageSize, totalCount)}</strong> of{" "}
                    <strong className="text-slate-900 font-bold">{totalCount.toLocaleString("en-IN")}</strong> leads
                  </span>
                  {isLoadingDate && (
                    <span className="inline-flex items-center gap-1 text-[11px] text-blue-600 font-semibold ml-2">
                      <RefreshCcw className="h-3 w-3 animate-spin" /> Loading page...
                    </span>
                  )}
                </div>

                {/* Right: Page Size Selector (50/100/200) + Pagination Navigation */}
                <div className="flex flex-wrap items-center gap-3 sm:gap-4">
                  {/* Rows per page selector: 50 / 100 / 200 */}
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs text-slate-500 font-medium">Rows:</span>
                    <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 shadow-2xs">
                      {[50, 100, 200].map(size => (
                        <button
                          key={size}
                          type="button"
                          onClick={() => handlePageSizeChange(size)}
                          className={`px-2.5 py-1 text-xs font-bold rounded-md transition-all ${
                            pageSize === size
                              ? "bg-slate-900 text-white shadow-xs"
                              : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                          }`}
                        >
                          {size}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Paging Navigation Buttons */}
                  <div className="flex items-center gap-1">
                    {/* First Page */}
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8 w-8 p-0 text-slate-600 disabled:opacity-40 bg-white"
                      onClick={() => handlePageChange(1)}
                      disabled={currentPage <= 1 || isLoadingDate}
                      title="First Page"
                    >
                      <ChevronsLeft className="h-4 w-4" />
                    </Button>

                    {/* Previous Page */}
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8 px-2 text-xs font-semibold text-slate-600 disabled:opacity-40 bg-white flex items-center gap-1"
                      onClick={() => handlePageChange(currentPage - 1)}
                      disabled={currentPage <= 1 || isLoadingDate}
                      title="Previous Page"
                    >
                      <ChevronLeft className="h-4 w-4" />
                      <span className="hidden sm:inline">Prev</span>
                    </Button>

                    {/* Page indicator */}
                    <div className="px-3 py-1 text-xs font-bold text-slate-700 bg-white border border-slate-200 rounded-md shadow-2xs min-w-[95px] text-center">
                      Page <span className="text-blue-600 font-extrabold">{currentPage}</span> of{" "}
                      <span className="text-slate-900 font-extrabold">{totalPages}</span>
                    </div>

                    {/* Next Page */}
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8 px-2 text-xs font-semibold text-slate-600 disabled:opacity-40 bg-white flex items-center gap-1"
                      onClick={() => handlePageChange(currentPage + 1)}
                      disabled={currentPage >= totalPages || isLoadingDate}
                      title="Next Page"
                    >
                      <span className="hidden sm:inline">Next</span>
                      <ChevronRight className="h-4 w-4" />
                    </Button>

                    {/* Last Page */}
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8 w-8 p-0 text-slate-600 disabled:opacity-40 bg-white"
                      onClick={() => handlePageChange(totalPages)}
                      disabled={currentPage >= totalPages || isLoadingDate}
                      title="Last Page"
                    >
                      <ChevronsRight className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Empty state */}
        {!isSearching && !isLoadingDate && results.length === 0 && !searchError && (
          <div className="text-center py-16 text-slate-400">
            <Search className="h-12 w-12 mx-auto mb-4 opacity-30" />
            <p className="text-sm font-medium">No leads found</p>
            <p className="text-xs mt-1">Search for a lead to see its full journey, or check today's leads</p>
            <Button
              variant="outline"
              size="sm"
              className="mt-3 text-xs"
              onClick={() => handlePresetChange("today")}
            >
              <RefreshCcw className="h-3.5 w-3.5 mr-1.5" /> Check Today's Leads
            </Button>
          </div>
        )}

        {/* Bulk Upload Summary KPI + Snapshot Popup */}
        {showBulkSnapshotModal && isBulkResultView && (
          <BulkSnapshotModal
            submittedIds={bulkSubmittedIds}
            leads={results}
            onClose={() => setShowBulkSnapshotModal(false)}
            onViewJourney={lead => {
              handleViewJourney(lead)
            }}
          />
        )}

        {/* Journey Modal */}
        {selectedLead && (
          <TimelineModal
            lead={selectedLead}
            onClose={() => setSelectedLead(null)}
            onViewEnquiry={() => setEnquiryLead(selectedLead)}
          />
        )}

        {/* Incoming Lead Enquiry Full Details Modal */}
        {enquiryLead && (
          <EnquiryDetailsModal
            lead={enquiryLead}
            onClose={() => setEnquiryLead(null)}
          />
        )}
      </div>
    </DashboardLayout>
  )
}
