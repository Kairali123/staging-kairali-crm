"use client"

import React, { useState, useEffect, useMemo, useRef } from "react"
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Sparkles,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  X,
  Phone,
  Mail,
  User,
  Database,
  Eye,
  FileText,
  RefreshCcw,
  Layers,
  Search,
  MousePointerClick,
  ArrowRight,
  TrendingUp,
} from "lucide-react"

export type FunnelStageKey = "A" | "B" | "C" | "D" | "E" | "F" | "X" | "U" | "P"

export interface FunnelSourceItem {
  source: string
  count: number
  pctOfStage: number
  pctOfSourceTotal: number
  totalFromSource: number
}

export interface FunnelStageSummary {
  key: FunnelStageKey
  title: string
  crmSubtitle: string
  description: string
  count: number
  pctOfTotal: number
  pctOfPrev: number
  sources: FunnelSourceItem[]
}

export interface ColdExitStageBreakdown {
  fromA?: number
  fromAPct?: number
  fromB: number
  fromBPct: number
  fromC: number
  fromCPct: number
  fromD: number
  fromDPct: number
  fromE: number
  fromEPct: number
}

export interface ConsiderationSplitBreakdown {
  total: number
  intentCount: number
  intentSharePct: number
  evalCount: number
  evalSharePct: number
  purchaseCount: number
  purchaseSharePct: number
  salesColdCount: number
  salesColdSharePct: number
}

export interface FunnelPendingBreakdown {
  unassigned1st: number
  unassigned1stPct: number
  pendingSalesCall: number
  pendingSalesCallPct: number
  pendingKserveSide: number
  pendingSalesUntouched: number
}

export interface LeadFunnelSummary {
  totalLeads: number
  conversionRatePct: number
  coldRatePct?: number
  coldBreakdown?: {
    bufferDeleted?: number
    bufferDeletedPct?: number
    kserveNotQualified: number
    kserveNotQualifiedPct?: number
    salesColdDead: number
    salesColdDeadPct?: number
    stageExits?: ColdExitStageBreakdown
  }
  pendingBreakdown?: FunnelPendingBreakdown
  considerationBreakdown?: ConsiderationSplitBreakdown
  stages: FunnelStageSummary[]
}

export interface FunnelPopupLead {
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
  assignedTo: string
  salesPerson?: string
  currentHolder?: string
  assignedDate?: string
  assignReason?: string
  isDeleted?: boolean
  isKserveOnly?: boolean
  isKserveNotQualified?: boolean
  isDirectRoute?: boolean
  routingType?: string
  kserveStatus: string
  kserveRoute: string
  kserveAgentName: string
  kserveDisposition: string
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
  followups: any[]
}

interface StageVisualTheme {
  key: FunnelStageKey
  title: string
  crmSubtitle: string
  badgeBg: string
  lineStroke: string
  gradLight: string
  gradMain: string
  gradShadow: string
  coneTextFill: string
  pillBg: string
  pillText: string
  pillBorder: string
  barFrom: string
  barTo: string
  ringClass: string
}

const STAGE_THEMES: Record<FunnelStageKey, StageVisualTheme> = {
  A: {
    key: "A",
    title: "Awareness",
    crmSubtitle: "Total Leads Arrived",
    badgeBg: "#d61f26",
    lineStroke: "#d61f26",
    gradLight: "#f43f5e",
    gradMain: "#dc2626",
    gradShadow: "#991b1b",
    coneTextFill: "#ffffff",
    pillBg: "bg-red-50 hover:bg-red-100",
    pillText: "text-red-700",
    pillBorder: "border-red-200",
    barFrom: "#ef4444",
    barTo: "#b91c1c",
    ringClass: "ring-red-400 border-red-400 bg-red-50/50",
  },
  B: {
    key: "B",
    title: "Interest",
    crmSubtitle: "Valid & Routed",
    badgeBg: "#f5821f",
    lineStroke: "#f5821f",
    gradLight: "#fb923c",
    gradMain: "#f97316",
    gradShadow: "#c2410c",
    coneTextFill: "#ffffff",
    pillBg: "bg-orange-50 hover:bg-orange-100",
    pillText: "text-orange-700",
    pillBorder: "border-orange-200",
    barFrom: "#fb923c",
    barTo: "#ea580c",
    ringClass: "ring-orange-400 border-orange-400 bg-orange-50/50",
  },
  C: {
    key: "C",
    title: "Consideration",
    crmSubtitle: "Sales Contacted (100% Split)",
    badgeBg: "#facc15",
    lineStroke: "#eab308",
    gradLight: "#fef08a",
    gradMain: "#facc15",
    gradShadow: "#ca8a04",
    coneTextFill: "#1e293b",
    pillBg: "bg-amber-50 hover:bg-amber-100",
    pillText: "text-amber-800",
    pillBorder: "border-amber-300",
    barFrom: "#facc15",
    barTo: "#ca8a04",
    ringClass: "ring-amber-400 border-amber-400 bg-amber-50/50",
  },
  D: {
    key: "D",
    title: "Intent",
    crmSubtitle: "First Contact - Sales Pitch",
    badgeBg: "#2ea44f",
    lineStroke: "#2ea44f",
    gradLight: "#4ade80",
    gradMain: "#22c55e",
    gradShadow: "#15803d",
    coneTextFill: "#ffffff",
    pillBg: "bg-emerald-50 hover:bg-emerald-100",
    pillText: "text-emerald-700",
    pillBorder: "border-emerald-200",
    barFrom: "#22c55e",
    barTo: "#15803d",
    ringClass: "ring-emerald-400 border-emerald-400 bg-emerald-50/50",
  },
  E: {
    key: "E",
    title: "Evaluation",
    crmSubtitle: "Meeting - Followup - Negotiation",
    badgeBg: "#0284c7",
    lineStroke: "#0284c7",
    gradLight: "#38bdf8",
    gradMain: "#0284c7",
    gradShadow: "#0369a1",
    coneTextFill: "#ffffff",
    pillBg: "bg-sky-50 hover:bg-sky-100",
    pillText: "text-sky-700",
    pillBorder: "border-sky-200",
    barFrom: "#0ea5e9",
    barTo: "#0369a1",
    ringClass: "ring-sky-400 border-sky-400 bg-sky-50/50",
  },
  F: {
    key: "F",
    title: "Purchase",
    crmSubtitle: "Converted / Won",
    badgeBg: "#6d3b9e",
    lineStroke: "#6d3b9e",
    gradLight: "#a855f7",
    gradMain: "#7e22ce",
    gradShadow: "#581c87",
    coneTextFill: "#ffffff",
    pillBg: "bg-purple-50 hover:bg-purple-100",
    pillText: "text-purple-700",
    pillBorder: "border-purple-200",
    barFrom: "#9333ea",
    barTo: "#581c87",
    ringClass: "ring-purple-400 border-purple-400 bg-purple-50/50",
  },
  X: {
    key: "X",
    title: "Cold / Dead",
    crmSubtitle: "Deleted · KServe NQ · Sales Cold",
    badgeBg: "#be123c",
    lineStroke: "#be123c",
    gradLight: "#64748b",
    gradMain: "#334155",
    gradShadow: "#0f172a",
    coneTextFill: "#ffffff",
    pillBg: "bg-rose-50 hover:bg-rose-100",
    pillText: "text-rose-800",
    pillBorder: "border-rose-300",
    barFrom: "#e11d48",
    barTo: "#334155",
    ringClass: "ring-rose-400 border-rose-400 bg-rose-50/50",
  },
  U: {
    key: "U",
    title: "1st Unassigned",
    crmSubtitle: "Awaiting 1st Assignment",
    badgeBg: "#e11d48",
    lineStroke: "#e11d48",
    gradLight: "#fb7185",
    gradMain: "#e11d48",
    gradShadow: "#9f1239",
    coneTextFill: "#ffffff",
    pillBg: "bg-pink-50 hover:bg-pink-100",
    pillText: "text-pink-800",
    pillBorder: "border-pink-300",
    barFrom: "#f43f5e",
    barTo: "#9f1239",
    ringClass: "ring-pink-400 border-pink-400 bg-pink-50/50",
  },
  P: {
    key: "P",
    title: "Pending Sales Call",
    crmSubtitle: "Assigned · Awaiting Sales Contact",
    badgeBg: "#d97706",
    lineStroke: "#d97706",
    gradLight: "#fbbf24",
    gradMain: "#d97706",
    gradShadow: "#92400e",
    coneTextFill: "#ffffff",
    pillBg: "bg-amber-50 hover:bg-amber-100",
    pillText: "text-amber-900",
    pillBorder: "border-amber-300",
    barFrom: "#f59e0b",
    barTo: "#b45309",
    ringClass: "ring-amber-400 border-amber-400 bg-amber-50/50",
  },
}

// 3D Cone Band Coordinates (SVG viewBox: 0 0 880 486) matching reference infographic
const CONE_BANDS: Array<{
  key: FunnelStageKey
  cy: number
  dotX: number
  textX: number
  textY: number
  path: string
}> = [
  {
    key: "A",
    cy: 92,
    dotX: 392,
    textX: 575,
    textY: 101,
    path: "M 300 56 Q 575 74 850 56 L 800 124 Q 575 140 350 124 Z",
  },
  {
    key: "B",
    cy: 158,
    dotX: 432,
    textX: 575,
    textY: 166,
    path: "M 350 124 Q 575 140 800 124 L 750 190 Q 575 204 400 190 Z",
  },
  {
    key: "C",
    cy: 224,
    dotX: 468,
    textX: 575,
    textY: 231,
    path: "M 400 190 Q 575 204 750 190 L 700 256 Q 575 268 450 256 Z",
  },
  {
    key: "D",
    cy: 290,
    dotX: 504,
    textX: 575,
    textY: 296,
    path: "M 450 256 Q 575 268 700 256 C 680 282, 666 302, 656 322 Q 575 332 494 322 C 484 302, 470 282, 450 256 Z",
  },
  {
    key: "E",
    cy: 356,
    dotX: 528,
    textX: 575,
    textY: 361,
    path: "M 494 322 Q 575 332 656 322 L 630 390 Q 575 398 520 390 Z",
  },
  {
    key: "F",
    cy: 424,
    dotX: 552,
    textX: 577,
    textY: 424,
    path: "M 520 390 Q 575 398 630 390 L 592 472 L 542 436 Z",
  },
]

function roundPct1(n: number, d: number): number {
  if (!d || n <= 0) return 0
  const raw = (n / d) * 100
  if (raw > 0 && raw < 0.1) return 0.1
  return Math.round(raw * 10) / 10
}

function roundPct2(n: number, d: number): number {
  if (!d || n <= 0) return 0
  const raw = (n / d) * 100
  if (raw > 0 && raw < 0.01) return 0.01
  return Math.round(raw * 100) / 100
}

export function classifySingleLeadForFunnel(lead: FunnelPopupLead): Record<FunnelStageKey, boolean> {
  const rawAssigned = (lead.assignedTo || "").trim()
  const hasAssign = Boolean(rawAssigned)
  const isDeleted = Boolean(lead.isDeleted) || /data\s*backup.*delete|deleted/i.test(rawAssigned)
  const isKserveOnly = rawAssigned.toLowerCase() === "kserve"
  const isKserveNq =
    Boolean(lead.isKserveNotQualified) ||
    (isKserveOnly && /\b(non|not)\b|un-?qualified|disqualified|rejected/i.test(lead.kserveStatus || ""))

  const allDisps = [
    lead.finalStatus || "",
    lead.latestDisposition || "",
    ...(lead.followups || []).map(f => f?.disposition || ""),
  ]
    .join(" ")
    .toLowerCase()

  const latestDisp = (lead.latestDisposition || lead.finalStatus || "").toLowerCase()

  const isConv =
    lead.leadStatus === "Converted" ||
    Boolean(lead.conversionAmount && lead.conversionAmount > 0) ||
    Boolean(lead.convertedDate) ||
    /convert|order|book|won|paid|enrolled|admission/.test(allDisps)

  const hasIntent = /first\s*contact|sales\s*pitch|call\s*back|callback/.test(allDisps)
  const hasEval = /meeting|followup|follow-up|negoti|doctor\s*consult/.test(allDisps)

  const inF = isConv

  const kQual = (lead.kserveStatus || "").trim().toLowerCase()
  const kDone = isKserveOnly && Boolean(kQual && kQual !== "pending" && kQual !== "direct route")
  const hasHumanCall = (lead.totalFollowups || 0) > 0 || Boolean((lead.latestDisposition || "").trim() && !isKserveOnly)
  const isColdDisp =
    lead.leadStatus === "Cold" ||
    /not interested|cold|lost|invalid|junk|wrong|spam|dnd|duplicate|cancel|disqualif|non-?qualified|not qualified|did not enquire|irrelevant|\bdead\b(?!\s*call\s*max)|closed lost|fake/.test(
      latestDisp
    )
  const isDeletedDead = !inF && isDeleted
  const isActiveCold = hasAssign && !isDeleted && !inF && (hasHumanCall || kDone) && (isColdDisp || isKserveNq)
  const inX = isDeletedDead || isActiveCold
  const isKserveOnlyNq = isActiveCold && isKserveNq && !hasHumanCall
  const isSalesCold = isActiveCold && !isKserveOnlyNq

  // Consideration (C) === Intent (D) + Evaluation (E) + Purchase (F) + Sales Cold (100%)
  const inE = !inF && !inX && !isDeleted && hasAssign && hasHumanCall && hasEval
  const inD = !inF && !inX && !inE && !isDeleted && hasAssign && hasHumanCall
  const inC = inD || inE || inF || isSalesCold
  const inB = inC || (!isDeleted && !isKserveNq && hasAssign)
  const inA = true
  const inU = !inF && !hasAssign
  const inP = inB && !inC

  return { A: inA, B: inB, C: inC, D: inD, E: inE, F: inF, X: inX, U: inU, P: inP }
}

export type FunnelExitKey = "A (Del)" | "B (NQ)" | "C" | "D" | "E"

export interface LeadStoppedPosition {
  stageKey: FunnelStageKey
  calloutKey?: "U" | "P"
  exitKey?: FunnelExitKey
  badgeLabel: string
  detailLabel: string
}

export function getLeadStoppedFunnelPosition(lead: FunnelPopupLead): LeadStoppedPosition {
  const flags = classifySingleLeadForFunnel(lead)
  const rawAsg = (lead.assignedTo || "").trim()
  const isDeleted = Boolean(lead.isDeleted) || /data\s*backup.*delete|deleted/i.test(rawAsg)
  const isKserveOnly = rawAsg.toLowerCase() === "kserve"
  const hasHuman = (lead.totalFollowups || 0) > 0
  const allDisps = [
    lead.finalStatus || "",
    lead.latestDisposition || "",
    ...(lead.followups || []).map(f => f?.disposition || ""),
  ]
    .join(" ")
    .toLowerCase()

  if (flags.F) {
    return {
      stageKey: "F",
      badgeLabel: "F · Purchase",
      detailLabel: "F · Purchase (Converted)",
    }
  }

  if (flags.X) {
    const hadEval = /meeting|followup|follow-up|negoti|doctor\s*consult/.test(allDisps)
    const hadIntent = /first\s*contact|sales\s*pitch|call\s*back|callback/.test(allDisps)
    if (isDeleted) {
      return {
        stageKey: "X",
        exitKey: "A (Del)",
        badgeLabel: "Deleted (End)",
        detailLabel: "X · Cold / Dead (Buffer Deleted from A)",
      }
    }
    if (isKserveOnly && !hasHuman) {
      return {
        stageKey: "X",
        exitKey: "B (NQ)",
        badgeLabel: "KServe NQ (End)",
        detailLabel: "X · Cold / Dead (KServe Not Qualified at B)",
      }
    }
    const exitKey: FunnelExitKey = hadEval ? "E" : hadIntent ? "D" : "C"
    return {
      stageKey: "X",
      exitKey,
      badgeLabel: `Cold from ${exitKey}`,
      detailLabel: `X · Cold / Dead (Sales Cold at ${exitKey})`,
    }
  }

  if (flags.E) {
    return {
      stageKey: "E",
      badgeLabel: "E · Evaluation",
      detailLabel: "E · Evaluation (Meeting / Followup / Negotiation)",
    }
  }

  if (flags.D) {
    return {
      stageKey: "D",
      badgeLabel: "D · Intent",
      detailLabel: "D · Intent (First Contact - Sales Pitch)",
    }
  }

  if (flags.C) {
    return {
      stageKey: "C",
      badgeLabel: "C · Consideration",
      detailLabel: "C · Consideration (Sales Engaged)",
    }
  }

  if (flags.B) {
    if (isKserveOnly) {
      return {
        stageKey: "B",
        calloutKey: "P",
        badgeLabel: "B · KServe Queue",
        detailLabel: "B · Interest (KServe AI Voice Queue)",
      }
    }
    return {
      stageKey: "B",
      calloutKey: "P",
      badgeLabel: "B→C Pending Call",
      detailLabel: `Assigned to ${rawAsg || "Sales"} (Awaiting 1st Call)`,
    }
  }

  return {
    stageKey: "A",
    calloutKey: "U",
    badgeLabel: "A · Unassigned",
    detailLabel: "A · Awareness (Unassigned in Buffer)",
  }
}

export function computeClientFunnelSummary(leads: FunnelPopupLead[]): LeadFunnelSummary {
  const sourceTotals = new Map<string, number>()
  const stageCounts: Record<FunnelStageKey, number> = {
    A: 0,
    B: 0,
    C: 0,
    D: 0,
    E: 0,
    F: 0,
    X: 0,
    U: 0,
    P: 0,
  }
  const stageSources: Record<FunnelStageKey, Map<string, number>> = {
    A: new Map(),
    B: new Map(),
    C: new Map(),
    D: new Map(),
    E: new Map(),
    F: new Map(),
    X: new Map(),
    U: new Map(),
    P: new Map(),
  }
  let bufferDeleted = 0
  let kserveNotQualified = 0
  let salesColdDead = 0
  let fromA = 0
  let fromB = 0
  let fromC = 0
  let fromD = 0
  let fromE = 0
  let pendingKserveSide = 0
  let pendingSalesUntouched = 0

  for (const lead of leads) {
    const src = (lead.verifiedSource || lead.dataSource || lead.leadSource || "Direct / Other").trim() || "Direct / Other"
    sourceTotals.set(src, (sourceTotals.get(src) || 0) + 1)
    const flags = classifySingleLeadForFunnel(lead)
    const rawAsg = (lead.assignedTo || "").trim()
    const isDeleted = Boolean(lead.isDeleted) || /data\s*backup.*delete|deleted/i.test(rawAsg)
    const isKserveOnly = rawAsg.toLowerCase() === "kserve"

    if (flags.P) {
      if (isKserveOnly) pendingKserveSide += 1
      else pendingSalesUntouched += 1
    }

    if (flags.X) {
      const hasHuman = (lead.totalFollowups || 0) > 0
      const allDisps = [
        lead.finalStatus || "",
        lead.latestDisposition || "",
        ...(lead.followups || []).map(f => f?.disposition || ""),
      ]
        .join(" ")
        .toLowerCase()
      const hadEval = /meeting|followup|follow-up|negoti|doctor\s*consult/.test(allDisps)
      const hadIntent = /first\s*contact|sales\s*pitch|call\s*back|callback/.test(allDisps)

      if (isDeleted) {
        bufferDeleted += 1
        fromA += 1
      } else if (isKserveOnly && !hasHuman) {
        kserveNotQualified += 1
        fromB += 1
      } else {
        salesColdDead += 1
        if (hadEval) fromE += 1
        else if (hadIntent) fromD += 1
        else fromC += 1
      }
    }
    for (const k of ["A", "B", "C", "D", "E", "F", "X", "U", "P"] as FunnelStageKey[]) {
      if (flags[k]) {
        stageCounts[k] += 1
        stageSources[k].set(src, (stageSources[k].get(src) || 0) + 1)
      }
    }
  }

  const totalLeads = stageCounts.A
  const keys: FunnelStageKey[] = ["A", "B", "C", "D", "E", "F", "X", "U", "P"]
  const descriptions: Record<FunnelStageKey, string> = {
    A: "All incoming enquiries matching your active search/filter",
    B: "Actionable enquiries passing buffer & AI voice qualification",
    C: "Sales-contacted leads (= Intent + Evaluation + Purchase + Sales Cold = 100%)",
    D: "Active sales-contacted leads in First Contact - Sales Pitch stage",
    E: "Active leads in Meeting - Followup - Negotiation / Doctor Consultation",
    F: "Closed-won leads with confirmed conversion, booking, or order value",
    X: "All dropped leads: Buffer Deleted, KServe Non-Qualified, and Sales Cold / Dead",
    U: "Leads arrived in Awareness (Master Buffer) that are not yet assigned to KServe or Sales",
    P: "Valid assigned leads in Interest (B) awaiting 1st human Sales follow-up before Consideration (C)",
  }

  const stages: FunnelStageSummary[] = keys.map((k, idx) => {
    const count = stageCounts[k]
    const prevCount =
      k === "X" || k === "U"
        ? totalLeads
        : k === "P"
        ? stageCounts.B
        : idx > 0
        ? stageCounts[keys[idx - 1]]
        : totalLeads
    const sources: FunnelSourceItem[] = Array.from(stageSources[k].entries())
      .map(([source, sCount]) => {
        const srcTot = sourceTotals.get(source) || sCount
        return {
          source,
          count: sCount,
          pctOfStage: roundPct1(sCount, count),
          pctOfSourceTotal: roundPct1(sCount, srcTot),
          totalFromSource: srcTot,
        }
      })
      .sort((a, b) => b.count - a.count || a.source.localeCompare(b.source))

    return {
      key: k,
      title: STAGE_THEMES[k].title,
      crmSubtitle: STAGE_THEMES[k].crmSubtitle,
      description: descriptions[k],
      count,
      pctOfTotal:
        k === "A"
          ? totalLeads > 0
            ? 100
            : 0
          : roundPct2(count, totalLeads),
      pctOfPrev: idx === 0 ? (totalLeads > 0 ? 100 : 0) : roundPct1(count, prevCount),
      sources,
    }
  })

  const totalCold = stageCounts.X
  const cTot = stageCounts.C
  return {
    totalLeads,
    conversionRatePct: roundPct2(stageCounts.F, totalLeads),
    coldRatePct: roundPct2(totalCold, totalLeads),
    coldBreakdown: {
      bufferDeleted,
      bufferDeletedPct: roundPct2(bufferDeleted, totalLeads),
      kserveNotQualified,
      kserveNotQualifiedPct: roundPct2(kserveNotQualified, totalLeads),
      salesColdDead,
      salesColdDeadPct: roundPct2(salesColdDead, totalLeads),
      stageExits: {
        fromA,
        fromAPct: roundPct2(fromA, totalLeads),
        fromB,
        fromBPct: roundPct2(fromB, totalLeads),
        fromC,
        fromCPct: roundPct2(fromC, totalLeads),
        fromD,
        fromDPct: roundPct2(fromD, totalLeads),
        fromE,
        fromEPct: roundPct2(fromE, totalLeads),
      },
    },
    pendingBreakdown: {
      unassigned1st: stageCounts.U,
      unassigned1stPct: roundPct2(stageCounts.U, totalLeads),
      pendingSalesCall: stageCounts.P,
      pendingSalesCallPct: roundPct2(stageCounts.P, totalLeads),
      pendingKserveSide,
      pendingSalesUntouched,
    },
    considerationBreakdown: {
      total: cTot,
      intentCount: stageCounts.D,
      intentSharePct: roundPct2(stageCounts.D, cTot),
      evalCount: stageCounts.E,
      evalSharePct: roundPct2(stageCounts.E, cTot),
      purchaseCount: stageCounts.F,
      purchaseSharePct: roundPct2(stageCounts.F, cTot),
      salesColdCount: salesColdDead,
      salesColdSharePct: roundPct2(salesColdDead, cTot),
    },
    stages,
  }
}

function SmoothCounter({ value }: { value: number }) {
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
    const duration = 420
    const startTime = performance.now()
    const tick = (now: number) => {
      const p = Math.min(1, (now - startTime) / duration)
      const eased = 1 - Math.pow(1 - p, 3)
      setDisplay(Math.round(startVal + (endVal - startVal) * eased))
      if (p < 1) {
        rafId = requestAnimationFrame(tick)
      } else {
        prevRef.current = endVal
      }
    }
    rafId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafId)
  }, [value])

  return <>{display.toLocaleString("en-IN")}</>
}

function formatPopupDate(iso?: string | null) {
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

function resolvePopupRemark(lead: FunnelPopupLead): string {
  const direct = (lead.latestRemarks || "").trim()
  if (direct) return direct
  const fups = Array.isArray(lead.followups) ? lead.followups : []
  for (let i = fups.length - 1; i >= 0; i--) {
    const note = String(fups[i]?.callNotes || "").trim()
    if (note) return note
  }
  return ""
}

function getCompanyPill(company?: string) {
  const c = (company || "").trim().toUpperCase()
  if (c === "KAPPL") return "bg-blue-50 text-blue-700 border-blue-200"
  if (c === "KTAHV" || c === "KATAHV") return "bg-emerald-50 text-emerald-700 border-emerald-200"
  if (c === "VILLARAAG" || c === "VILARAAG") return "bg-purple-50 text-purple-700 border-purple-200"
  if (c === "KAC") return "bg-amber-50 text-amber-800 border-amber-200"
  return "bg-slate-50 text-slate-600 border-slate-200"
}

interface LeadConversionFunnelProps {
  funnel: LeadFunnelSummary | null
  loading: boolean
  filterSummaryLabel: string
  isDefaultView: boolean
  isSearchMode?: boolean
  datePreset: string
  startDate: string
  endDate: string
  companyFilter: string
  datasourceFilter: string
  searchFilter?: string
  popupApiEndpoint?: string
  localLeads: FunnelPopupLead[]
  onSelectJourney: (lead: FunnelPopupLead) => void
  onSelectEnquiry: (lead: FunnelPopupLead) => void
}

export function LeadConversionFunnel({
  funnel,
  loading,
  filterSummaryLabel,
  isDefaultView,
  isSearchMode = false,
  datePreset,
  startDate,
  endDate,
  companyFilter,
  datasourceFilter,
  searchFilter = "",
  popupApiEndpoint = "/api/lead-journey",
  localLeads,
  onSelectJourney,
  onSelectEnquiry,
}: LeadConversionFunnelProps) {
  const [isCollapsed, setIsCollapsed] = useState(false)
  const [selectedStageKey, setSelectedStageKey] = useState<FunnelStageKey | null>(null)
  const [hoveredStageKey, setHoveredStageKey] = useState<FunnelStageKey | null>(null)

  // Small Popup State (opened on clicking any source in sub-funnel or "View Stage Leads")
  const [popupState, setPopupState] = useState<{
    open: boolean
    stageKey: FunnelStageKey
    source: string
  } | null>(null)
  const [popupLeads, setPopupLeads] = useState<FunnelPopupLead[]>([])
  const [popupTotal, setPopupTotal] = useState(0)
  const [popupPage, setPopupPage] = useState(1)
  const [popupTotalPages, setPopupTotalPages] = useState(1)
  const [popupLoading, setPopupLoading] = useState(false)
  const [popupSearch, setPopupSearch] = useState("")

  const stages = useMemo(() => funnel?.stages || [], [funnel?.stages])
  const selectedStage = useMemo(
    () => stages.find(s => s.key === selectedStageKey) || null,
    [stages, selectedStageKey]
  )

  const handleStageClick = (key: FunnelStageKey) => {
    setSelectedStageKey(key)
  }

  const openLeadsPopup = (stageKey: FunnelStageKey, source: string) => {
    setPopupSearch("")
    setPopupPage(1)
    if (isDefaultView) setPopupLoading(true)
    setPopupState({ open: true, stageKey, source })
  }

  const handlePopupPageChange = (nextPage: number) => {
    if (isDefaultView) setPopupLoading(true)
    setPopupPage(nextPage)
  }

  // Client-side popup data when in Search / Bulk Upload mode (!isDefaultView)
  const localPopupSlice = useMemo(() => {
    if (isDefaultView || !popupState?.open) return null
    const { stageKey, source } = popupState
    const pageLimit = 25
    const matched = localLeads.filter(lead => {
      const flags = classifySingleLeadForFunnel(lead)
      if (!flags[stageKey]) return false
      if (source !== "ALL") {
        const src = (lead.verifiedSource || lead.dataSource || lead.leadSource || "Direct / Other").trim() || "Direct / Other"
        if (src !== source) return false
      }
      return true
    })
    const offset = (popupPage - 1) * pageLimit
    return {
      leads: matched.slice(offset, offset + pageLimit),
      total: matched.length,
      totalPages: Math.max(1, Math.ceil(matched.length / pageLimit)),
    }
  }, [isDefaultView, popupState, localLeads, popupPage])

  // Fetch leads from server for the Small Popup Modal when in Default Date View
  useEffect(() => {
    if (!isDefaultView || !popupState?.open) return
    let active = true
    const { stageKey, source } = popupState
    const pageLimit = 25

    const params = new URLSearchParams({
      funnelStage: stageKey,
      funnelSource: source,
      preset: datePreset,
      range: datePreset,
      company: companyFilter,
      companies: companyFilter,
      datasource: datasourceFilter,
      page: String(popupPage),
      limit: String(pageLimit),
    })
    if (searchFilter) {
      params.set("search", searchFilter)
    }
    if ((datePreset === "custom" || startDate || endDate) && startDate && endDate) {
      params.set("startDate", startDate)
      params.set("endDate", endDate)
      params.set("from", startDate)
      params.set("to", endDate)
    }

    fetch(`${popupApiEndpoint}?${params.toString()}`, { cache: "no-store" })
      .then(r => r.json())
      .then(res => {
        if (!active) return
        if (res.success) {
          setPopupLeads(res.results || [])
          setPopupTotal(res.totalCount ?? (res.results?.length || 0))
          setPopupTotalPages(res.totalPages ?? 1)
        }
      })
      .catch(err => {
        console.error("[FunnelPopup] Failed to load stage leads:", err)
      })
      .finally(() => {
        if (active) setPopupLoading(false)
      })

    return () => {
      active = false
    }
  }, [popupState, popupPage, isDefaultView, datePreset, startDate, endDate, companyFilter, datasourceFilter, searchFilter, popupApiEndpoint])

  const effectivePopupLeads = useMemo(
    () => (isDefaultView ? popupLeads : (localPopupSlice?.leads || [])),
    [isDefaultView, popupLeads, localPopupSlice]
  )
  const effectivePopupTotal = isDefaultView ? popupTotal : (localPopupSlice?.total || 0)
  const effectivePopupTotalPages = isDefaultView ? popupTotalPages : (localPopupSlice?.totalPages || 1)
  const effectivePopupLoading = isDefaultView ? popupLoading : false

  const filteredPopupLeads = useMemo(() => {
    const q = popupSearch.trim().toLowerCase()
    if (!q) return effectivePopupLeads
    return effectivePopupLeads.filter(
      l =>
        (l.leadId || "").toLowerCase().includes(q) ||
        (l.clientName || "").toLowerCase().includes(q) ||
        (l.mobile || "").toLowerCase().includes(q) ||
        (l.salesPerson || l.assignedTo || "").toLowerCase().includes(q) ||
        resolvePopupRemark(l).toLowerCase().includes(q)
    )
  }, [effectivePopupLeads, popupSearch])

  const popupTheme = popupState ? STAGE_THEMES[popupState.stageKey] : STAGE_THEMES.A
  const totalFunnelLeads = funnel?.totalLeads ?? 0
  const awarenessStage = useMemo(() => stages.find(s => s.key === "A") || null, [stages])
  const interestStage = useMemo(() => stages.find(s => s.key === "B") || null, [stages])
  const considerationStage = useMemo(() => stages.find(s => s.key === "C") || null, [stages])
  const intentStage = useMemo(() => stages.find(s => s.key === "D") || null, [stages])
  const evalStage = useMemo(() => stages.find(s => s.key === "E") || null, [stages])
  const purchaseStage = useMemo(() => stages.find(s => s.key === "F") || null, [stages])
  const coldStage = useMemo(() => stages.find(s => s.key === "X") || null, [stages])
  const unassignedStage = useMemo(() => stages.find(s => s.key === "U") || null, [stages])
  const pendingCallStage = useMemo(() => stages.find(s => s.key === "P") || null, [stages])

  const coldCount = coldStage?.count ?? 0
  const coldPct = coldStage?.pctOfTotal ?? funnel?.coldRatePct ?? 0
  const coldDeleted = funnel?.coldBreakdown?.bufferDeleted ?? 0
  const coldDeletedPct = funnel?.coldBreakdown?.bufferDeletedPct ?? roundPct2(coldDeleted, totalFunnelLeads)
  const coldKserveNq = funnel?.coldBreakdown?.kserveNotQualified ?? 0
  const coldSales = funnel?.coldBreakdown?.salesColdDead ?? Math.max(0, coldCount - coldDeleted - coldKserveNq)
  const coldKserveNqPct = funnel?.coldBreakdown?.kserveNotQualifiedPct ?? roundPct2(coldKserveNq, totalFunnelLeads)
  const coldSalesPct = funnel?.coldBreakdown?.salesColdDeadPct ?? roundPct2(coldSales, totalFunnelLeads)

  const unassignedCount = funnel?.pendingBreakdown?.unassigned1st ?? unassignedStage?.count ?? 0
  const unassignedPct = funnel?.pendingBreakdown?.unassigned1stPct ?? roundPct2(unassignedCount, totalFunnelLeads)
  const pendingCallCount = funnel?.pendingBreakdown?.pendingSalesCall ?? pendingCallStage?.count ?? 0
  const pendingCallPct = funnel?.pendingBreakdown?.pendingSalesCallPct ?? roundPct2(pendingCallCount, totalFunnelLeads)
  const pendingKserveSide = funnel?.pendingBreakdown?.pendingKserveSide ?? 0
  const pendingSalesUntouched = funnel?.pendingBreakdown?.pendingSalesUntouched ?? 0

  const abGapCount = Math.max(0, (awarenessStage?.count ?? 0) - (interestStage?.count ?? 0))
  const abGapPct = roundPct2(abGapCount, totalFunnelLeads)

  const cTotal = funnel?.considerationBreakdown?.total ?? considerationStage?.count ?? 0
  const cIntent = funnel?.considerationBreakdown?.intentCount ?? intentStage?.count ?? 0
  const cIntentSharePct = funnel?.considerationBreakdown?.intentSharePct ?? roundPct2(cIntent, cTotal)
  const cEval = funnel?.considerationBreakdown?.evalCount ?? evalStage?.count ?? 0
  const cEvalSharePct = funnel?.considerationBreakdown?.evalSharePct ?? roundPct2(cEval, cTotal)
  const cPurchase = funnel?.considerationBreakdown?.purchaseCount ?? purchaseStage?.count ?? 0
  const cPurchaseSharePct = funnel?.considerationBreakdown?.purchaseSharePct ?? roundPct2(cPurchase, cTotal)
  const cSalesCold = funnel?.considerationBreakdown?.salesColdCount ?? coldSales
  const cSalesColdSharePct = funnel?.considerationBreakdown?.salesColdSharePct ?? roundPct2(cSalesCold, cTotal)

  const exitA = funnel?.coldBreakdown?.stageExits?.fromA ?? coldDeleted
  const exitAPct = funnel?.coldBreakdown?.stageExits?.fromAPct ?? roundPct2(exitA, totalFunnelLeads)
  const exitB = funnel?.coldBreakdown?.stageExits?.fromB ?? coldKserveNq
  const exitBPct = funnel?.coldBreakdown?.stageExits?.fromBPct ?? roundPct2(exitB, totalFunnelLeads)
  const exitC = funnel?.coldBreakdown?.stageExits?.fromC ?? 0
  const exitCPct = funnel?.coldBreakdown?.stageExits?.fromCPct ?? roundPct2(exitC, totalFunnelLeads)
  const exitD = funnel?.coldBreakdown?.stageExits?.fromD ?? 0
  const exitDPct = funnel?.coldBreakdown?.stageExits?.fromDPct ?? roundPct2(exitD, totalFunnelLeads)
  const exitE = funnel?.coldBreakdown?.stageExits?.fromE ?? 0
  const exitEPct = funnel?.coldBreakdown?.stageExits?.fromEPct ?? roundPct2(exitE, totalFunnelLeads)
  const isColdSelected = selectedStageKey === "X"
  const isColdHovered = hoveredStageKey === "X"

  // Search-only active lead stop highlight (STRICTLY disabled on date presets)
  const searchStopSummary = useMemo(() => {
    if (!isSearchMode || isDefaultView || !localLeads || localLeads.length === 0) {
      return null
    }
    const stageCounts: Partial<Record<FunnelStageKey, number>> = {}
    const calloutCounts: Partial<Record<"U" | "P", number>> = {}
    const exitKeys = new Set<FunnelExitKey>()
    const detailCounts = new Map<string, { stageKey: FunnelStageKey; count: number; label: string }>()

    for (const lead of localLeads) {
      const pos = getLeadStoppedFunnelPosition(lead)
      stageCounts[pos.stageKey] = (stageCounts[pos.stageKey] || 0) + 1
      if (pos.calloutKey) {
        calloutCounts[pos.calloutKey] = (calloutCounts[pos.calloutKey] || 0) + 1
      }
      if (pos.exitKey) {
        exitKeys.add(pos.exitKey)
      }
      const prev = detailCounts.get(pos.badgeLabel)
      if (prev) {
        prev.count += 1
      } else {
        detailCounts.set(pos.badgeLabel, { stageKey: pos.stageKey, count: 1, label: pos.detailLabel })
      }
    }

    const breakdown = Array.from(detailCounts.entries())
      .map(([badgeLabel, info]) => ({ badgeLabel, ...info }))
      .sort((a, b) => b.count - a.count)

    return {
      totalMatched: localLeads.length,
      stageCounts,
      calloutCounts,
      exitKeys,
      breakdown,
    }
  }, [isSearchMode, isDefaultView, localLeads])

  const isColdStopped = Boolean((searchStopSummary?.stageCounts.X || 0) > 0)

  return (
    <>
      <div className="rounded-2xl border border-slate-200/90 bg-gradient-to-b from-white via-white to-slate-50/60 shadow-sm overflow-hidden transition-all duration-300">
        {/* Top Heading Strip */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-slate-100 bg-gradient-to-r from-slate-50/80 via-white to-indigo-50/40 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 flex-wrap">
            <div className="h-8 w-8 rounded-xl bg-gradient-to-br from-indigo-600 to-purple-600 text-white flex items-center justify-center shadow-xs">
              <TrendingUp className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-lg font-black tracking-tight text-slate-900">
                  Lead Conversion &amp; Sales Funnel Infographic
                </h2>
                <Badge variant="outline" className="text-[11px] font-bold bg-indigo-50 text-indigo-700 border-indigo-200">
                  {filterSummaryLabel}
                </Badge>
                {funnel && (
                  <>
                    <Badge className="text-[11px] font-bold bg-purple-100 text-purple-800 border border-purple-200 hover:bg-purple-100">
                      Overall Conversion: {funnel.conversionRatePct}%
                    </Badge>
                    <button
                      type="button"
                      onClick={() => handleStageClick("X")}
                      className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-md bg-rose-100 hover:bg-rose-200/80 text-rose-800 border border-rose-300 transition-colors cursor-pointer"
                      title="Click to inspect Cold / Dead drop-off leads by source"
                    >
                      <span>Cold / Dead: {coldCount.toLocaleString("en-IN")} ({coldPct}%)</span>
                    </button>
                  </>
                )}
              </div>
              <p className="text-xs text-slate-500 flex items-center gap-1.5 mt-0.5">
                <MousePointerClick className="h-3.5 w-3.5 text-indigo-500 flex-shrink-0" />
                <span>
                  Click any stage (<strong className="text-slate-700">A–F</strong> or <strong className="text-rose-700">Cold / Dead</strong>), count, or <strong className="text-slate-700">%</strong> to open its{" "}
                  <strong className="text-indigo-700">Source-Wise Sub-Funnel</strong>, then click any source to inspect leads
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {loading && (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 bg-indigo-50 px-2.5 py-1 rounded-full border border-indigo-200">
                <RefreshCcw className="h-3 w-3 animate-spin" /> Syncing Funnel...
              </span>
            )}
            <button
              type="button"
              onClick={() => setIsCollapsed(prev => !prev)}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-slate-900 bg-white hover:bg-slate-100 border border-slate-200 px-3 py-1.5 rounded-lg transition-colors cursor-pointer shadow-2xs"
            >
              {isCollapsed ? (
                <>
                  <ChevronDown className="h-3.5 w-3.5" /> Show Funnel
                </>
              ) : (
                <>
                  <ChevronUp className="h-3.5 w-3.5" /> Hide Funnel
                </>
              )}
            </button>
          </div>
        </div>

        {/* Main Funnel + Sub-Funnel Interactive Canvas */}
        {!isCollapsed && (
          <div className="p-4 sm:p-6">
            <div
              className={`grid grid-cols-1 ${
                selectedStage ? "xl:grid-cols-12" : "xl:grid-cols-1"
              } gap-6 items-start transition-all duration-300`}
            >
              {/* ================================================================= */}
              {/* LEFT / CENTER: EXACT 3D CONE FUNNEL (A -> F) + COLD/DEAD BRANCH   */}
              {/* ================================================================= */}
              <div className={`${selectedStage ? "xl:col-span-7" : "max-w-6xl mx-auto w-full"} transition-all duration-300`}>
                <div className="text-center mb-1.5 flex flex-col items-center">
                  <div className="inline-flex items-center gap-2.5 flex-wrap justify-center">
                    <h3 className="text-lg sm:text-xl font-extrabold text-[#0f2537] tracking-tight leading-snug">
                      Business Lead Conversion &amp; Sales Funnel Infographic
                    </h3>
                    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[10px] font-extrabold uppercase tracking-wider text-emerald-700 shadow-2xs">
                      <span className="relative flex h-2 w-2">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                        <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                      </span>
                      Live Flow
                    </span>
                  </div>
                  <div
                    className="mt-1 h-1 w-48 sm:w-64 rounded-full animate-funnel-shimmer-bar opacity-85"
                    style={{
                      backgroundImage:
                        "linear-gradient(90deg, #dc2626, #f97316, #eab308, #22c55e, #0284c7, #7e22ce, #dc2626)",
                    }}
                  />
                  {searchStopSummary && (
                    <div className="mt-2 inline-flex flex-wrap items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50/95 border border-amber-300 shadow-xs text-[11px]">
                      <span className="inline-flex items-center gap-1 font-extrabold text-amber-950 uppercase tracking-wider">
                        <span className="relative flex h-2 w-2">
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-500 opacity-90" />
                          <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-600" />
                        </span>
                        Search Lead Position ({searchStopSummary.totalMatched}):
                      </span>
                      {searchStopSummary.breakdown.slice(0, 5).map(item => {
                        const th = STAGE_THEMES[item.stageKey]
                        return (
                          <button
                            key={item.badgeLabel}
                            type="button"
                            onClick={() => handleStageClick(item.stageKey)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white hover:bg-amber-100/80 border border-amber-300 font-bold text-slate-900 cursor-pointer transition-colors shadow-2xs"
                            title={item.label}
                          >
                            <span
                              className="w-2 h-2 rounded-full flex-shrink-0"
                              style={{ backgroundColor: th.badgeBg }}
                            />
                            <span>{searchStopSummary.totalMatched === 1 ? item.label : item.badgeLabel}</span>
                            {searchStopSummary.totalMatched > 1 && (
                              <span className="font-extrabold text-amber-800">({item.count})</span>
                            )}
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>

                <div className="relative w-full overflow-x-auto">
                  <svg
                    viewBox="0 0 1260 510"
                    preserveAspectRatio="xMidYMid meet"
                    className="w-full h-auto min-w-[680px] max-h-[465px] select-none drop-shadow-xs"
                    role="img"
                    aria-label="3D Lead Conversion and Sales Funnel with Zero-Gap Pending and Cold Drop-off Reconciliation"
                  >
                    <defs>
                      {/* 3D Cylindrical Horizontal Gradients (Left Specular Highlight -> Rich Core -> Right Shadow) */}
                      {(Object.keys(STAGE_THEMES) as FunnelStageKey[]).map(k => {
                        const th = STAGE_THEMES[k]
                        return (
                          <linearGradient key={k} id={`coneGrad-${k}`} x1="0%" y1="0%" x2="100%" y2="0%">
                            <stop offset="0%" stopColor={th.gradMain} />
                            <stop offset="10%" stopColor={th.gradLight} />
                            <stop offset="22%" stopColor={th.gradLight} />
                            <stop offset="30%" stopColor={th.gradMain} />
                            <stop offset="78%" stopColor={th.gradMain} />
                            <stop offset="84%" stopColor={th.gradShadow} />
                            <stop offset="100%" stopColor={th.gradShadow} />
                          </linearGradient>
                        )
                      })}

                      {/* Top Hollow Opening Dark Rim Gradient */}
                      <linearGradient id="coneTopRimGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                        <stop offset="0%" stopColor="#7f1d1d" />
                        <stop offset="45%" stopColor="#991b1b" />
                        <stop offset="100%" stopColor="#650f12" />
                      </linearGradient>

                      {/* Cold / Dead Mini-Cone Rim Gradient */}
                      <linearGradient id="coldTopRimGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                        <stop offset="0%" stopColor="#1e293b" />
                        <stop offset="50%" stopColor="#881337" />
                        <stop offset="100%" stopColor="#0f172a" />
                      </linearGradient>

                      {/* Floating Right-Side Gray Shadow Silhouette Gradient */}
                      <linearGradient id="coneSideShadow" x1="0%" y1="0%" x2="0%" y2="100%">
                        <stop offset="0%" stopColor="#dce2ea" stopOpacity="0.88" />
                        <stop offset="100%" stopColor="#cfd7e2" stopOpacity="0.72" />
                      </linearGradient>

                      <marker
                        id="coldExitArrow"
                        viewBox="0 0 10 10"
                        refX="8"
                        refY="5"
                        markerWidth="6"
                        markerHeight="6"
                        orient="auto-start-reverse"
                      >
                        <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#be123c" />
                      </marker>

                      <filter id="badgeDropShadow" x="-20%" y="-20%" width="140%" height="140%">
                        <feDropShadow dx="0" dy="2" stdDeviation="2.5" floodColor="#0f172a" floodOpacity="0.16" />
                      </filter>

                      {/* Unique Spotlight Neon Glow Filter + Sweeping Aurora Beam (Only used during active search highlight) */}
                      <filter id="searchSpotlightGlow" x="-30%" y="-30%" width="160%" height="160%">
                        <feDropShadow dx="0" dy="0" stdDeviation="5" floodColor="#fde047" floodOpacity="0.9" />
                        <feDropShadow dx="0" dy="0" stdDeviation="11" floodColor="#f59e0b" floodOpacity="0.55" />
                      </filter>

                      <linearGradient id="searchAuroraBeamGrad" x1="-30%" y1="0%" x2="20%" y2="0%">
                        <stop offset="0%" stopColor="#ffffff" stopOpacity="0" />
                        <stop offset="40%" stopColor="#fef9c3" stopOpacity="0.45" />
                        <stop offset="50%" stopColor="#ffffff" stopOpacity="0.82" />
                        <stop offset="60%" stopColor="#fef9c3" stopOpacity="0.45" />
                        <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
                        <animate attributeName="x1" values="-45%;115%" dur="1.75s" repeatCount="indefinite" />
                        <animate attributeName="x2" values="-5%;155%" dur="1.75s" repeatCount="indefinite" />
                      </linearGradient>

                      {/* Diagonal 3D Specular Glass Sheen Gradient + Cone Clip Silhouette */}
                      <linearGradient id="coneLiveSheenGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                        <stop offset="0%" stopColor="#ffffff" stopOpacity="0" />
                        <stop offset="45%" stopColor="#ffffff" stopOpacity="0.22" />
                        <stop offset="55%" stopColor="#ffffff" stopOpacity="0.26" />
                        <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
                      </linearGradient>

                      <clipPath id="mainConeSilhouetteClip">
                        <path d="M 300 56 Q 575 74 850 56 L 800 124 L 750 190 L 700 256 C 680 282, 666 302, 656 322 L 630 390 L 592 472 L 542 436 L 520 390 L 494 322 C 484 302, 470 282, 450 256 L 400 190 L 350 124 Z" />
                      </clipPath>
                    </defs>

                    {/* Subtle Right-Side Angled 3D Shadow Silhouette (tucked cleanly beside cone) */}
                    <path
                      d="M 800 132 L 818 132 C 780 208, 738 286, 698 358 L 688 452 L 634 414 C 650 366, 668 324, 714 258 Z"
                      fill="url(#coneSideShadow)"
                    />

                    {/* 3D Cone Bands (A -> F with top hollow rim on A) */}
                    {CONE_BANDS.map((band, idx) => {
                      const st = stages.find(s => s.key === band.key)
                      const th = STAGE_THEMES[band.key]
                      const count = st?.count ?? 0
                      const pct = st?.pctOfTotal ?? (band.key === "A" ? 100 : 0)
                      const isSelected = selectedStageKey === band.key
                      const isHovered = hoveredStageKey === band.key
                      const stoppedHereCount = searchStopSummary?.stageCounts[band.key] || 0
                      const isSearchStopped = stoppedHereCount > 0
                      const isDimmedBySearch = Boolean(searchStopSummary && !isSearchStopped && count === 0)

                      return (
                        <g
                          key={band.key}
                          style={{
                            animationDelay: `${idx * 65}ms`,
                            opacity: isDimmedBySearch ? 0.34 : 1,
                            transition: "opacity 220ms ease",
                          }}
                          className="animate-funnel-band cursor-pointer"
                          role="button"
                          tabIndex={0}
                          aria-label={`Stage ${band.key}: ${th.title} (${th.crmSubtitle}) — ${count} leads, ${pct}%`}
                          onClick={() => handleStageClick(band.key)}
                          onMouseEnter={() => setHoveredStageKey(band.key)}
                          onMouseLeave={() => setHoveredStageKey(null)}
                          onKeyDown={e => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault()
                              handleStageClick(band.key)
                            }
                          }}
                        >
                          <path
                            d={band.path}
                            fill={`url(#coneGrad-${band.key})`}
                            stroke={isSearchStopped ? "#ffffff" : isSelected ? "#0f172a" : "rgba(255,255,255,0.65)"}
                            strokeWidth={isSearchStopped ? 2.8 : isSelected ? 3 : 1.3}
                            filter={isSearchStopped ? "url(#searchSpotlightGlow)" : undefined}
                            style={{
                              filter: isSelected || isHovered || isSearchStopped ? "brightness(1.1)" : "none",
                              transition: "filter 180ms ease, stroke-width 180ms ease",
                            }}
                          />

                          {/* Dynamic Count & % Printed Cleanly Inside Each 3D Cone Tier */}
                          <text
                            x={band.textX}
                            y={band.textY}
                            textAnchor="middle"
                            fill={th.coneTextFill}
                            fontSize={band.key === "F" ? "13" : "15"}
                            fontWeight="800"
                            style={{
                              textShadow:
                                th.coneTextFill === "#ffffff"
                                  ? "0 1px 3px rgba(15,23,42,0.45)"
                                  : "0 1px 0 rgba(255,255,255,0.6)",
                              pointerEvents: "none",
                            }}
                          >
                            {loading && !funnel
                              ? "..."
                              : band.key === "F"
                              ? `${count.toLocaleString("en-IN")} (${pct}%)`
                              : `${count.toLocaleString("en-IN")} Leads · ${pct}%`}
                          </text>
                        </g>
                      )
                    })}

                    {/* SEARCH-ONLY UNIQUE SPOTLIGHT OVERLAY: AURORA BEAM + LUMINOUS SOLID BORDER + RADAR RIPPLES */}
                    {searchStopSummary &&
                      CONE_BANDS.map(band => {
                        const stoppedCnt = searchStopSummary.stageCounts[band.key] || 0
                        if (stoppedCnt <= 0) return null
                        const bandTh = STAGE_THEMES[band.key]
                        return (
                          <g key={`search-cone-overlay-${band.key}`} style={{ pointerEvents: "none" }}>
                            <defs>
                              <clipPath id={`stop-band-clip-${band.key}`}>
                                <path d={band.path} />
                              </clipPath>
                            </defs>
                            {/* Soft golden-white spotlight breath */}
                            <path d={band.path} fill="#fef9c3" opacity="0.16">
                              <animate
                                attributeName="opacity"
                                values="0.04;0.28;0.04"
                                dur="1.35s"
                                repeatCount="indefinite"
                              />
                            </path>
                            {/* Holographic sweeping aurora scanner beam clipped strictly to the stopped cone tier */}
                            <g clipPath={`url(#stop-band-clip-${band.key})`}>
                              <path d={band.path} fill="url(#searchAuroraBeamGrad)" />
                            </g>
                            {/* Smooth glowing amber-gold outer halo (zero black lines, zero dots) */}
                            <path
                              d={band.path}
                              fill="none"
                              stroke="#f59e0b"
                              strokeWidth="5.5"
                              strokeLinejoin="round"
                              filter="url(#searchSpotlightGlow)"
                            >
                              <animate
                                attributeName="stroke-opacity"
                                values="0.35;0.9;0.35"
                                dur="1.25s"
                                repeatCount="indefinite"
                              />
                            </path>
                            {/* Crisp solid luminous inner rim */}
                            <path
                              d={band.path}
                              fill="none"
                              stroke="#ffffff"
                              strokeWidth="2.4"
                              strokeLinejoin="round"
                            >
                              <animate
                                attributeName="stroke-opacity"
                                values="0.65;1;0.65"
                                dur="1.25s"
                                repeatCount="indefinite"
                              />
                            </path>

                            {/* Triple expanding radar sonar ripples right on the terminal target dot */}
                            {[0, 0.45, 0.9].map((delaySec, rIdx) => (
                              <circle
                                key={`sonar-${band.key}-${rIdx}`}
                                cx={band.dotX}
                                cy={band.cy}
                                r="8"
                                fill="none"
                                stroke={bandTh.lineStroke}
                                strokeWidth="2.4"
                              >
                                <animate
                                  attributeName="r"
                                  values="8;34"
                                  dur="1.5s"
                                  begin={`${delaySec}s`}
                                  repeatCount="indefinite"
                                />
                                <animate
                                  attributeName="opacity"
                                  values="0.9;0"
                                  dur="1.5s"
                                  begin={`${delaySec}s`}
                                  repeatCount="indefinite"
                                />
                              </circle>
                            ))}
                          </g>
                        )
                      })}

                    {/* Continuous Sweeping 3D Glass Sheen + Cascading Pipeline Particles Inside Cone */}
                    <g clipPath="url(#mainConeSilhouetteClip)" style={{ pointerEvents: "none" }}>
                      <polygon
                        points="430,40 520,40 410,485 320,485"
                        fill="url(#coneLiveSheenGrad)"
                        className="animate-cone-sheen"
                      />
                      {[
                        { path: "M 505 64 C 525 180, 548 300, 574 448", dur: "3.4s", begin: "0s" },
                        { path: "M 575 68 L 578 456", dur: "2.9s", begin: "1.1s" },
                        { path: "M 648 64 C 626 180, 604 300, 584 452", dur: "3.6s", begin: "2.1s" },
                      ].map((stream, sIdx) => (
                        <circle key={`cascade-${sIdx}`} r="3.2" fill="#ffffff" opacity="0.65">
                          <animateMotion
                            dur={stream.dur}
                            begin={stream.begin}
                            repeatCount="indefinite"
                            path={stream.path}
                          />
                        </circle>
                      ))}
                    </g>

                    {/* Conversion Tip Pulse Ring at Bottom of Purchase (F) + Live Intake Droplets Above Top Rim */}
                    <g style={{ pointerEvents: "none" }}>
                      <circle
                        cx="590"
                        cy="468"
                        r="8"
                        fill="none"
                        stroke="#9333ea"
                        strokeWidth="2"
                        className="animate-funnel-ping"
                      />
                      {[
                        { x1: 445, x2: 472, color: "#ef4444", dur: "2.2s", begin: "0s" },
                        { x1: 510, x2: 525, color: "#f97316", dur: "2.5s", begin: "0.5s" },
                        { x1: 575, x2: 575, color: "#eab308", dur: "2.0s", begin: "1.0s" },
                        { x1: 640, x2: 625, color: "#22c55e", dur: "2.4s", begin: "1.5s" },
                        { x1: 705, x2: 678, color: "#0284c7", dur: "2.3s", begin: "0.8s" },
                      ].map((drop, dIdx) => (
                        <circle key={`intake-${dIdx}`} r="3.5" fill={drop.color} opacity="0.85">
                          <animateMotion
                            dur={drop.dur}
                            begin={drop.begin}
                            repeatCount="indefinite"
                            path={`M ${drop.x1} 12 Q ${(drop.x1 + drop.x2) / 2} 34 ${drop.x2} 56`}
                          />
                          <animate
                            attributeName="opacity"
                            values="0;0.9;0.9;0"
                            keyTimes="0;0.2;0.82;1"
                            dur={drop.dur}
                            begin={drop.begin}
                            repeatCount="indefinite"
                          />
                        </circle>
                      ))}
                    </g>

                    {/* 3D Hollow Top Opening Rim of Cone (Above Stage A) */}
                    <ellipse
                      cx="575"
                      cy="56"
                      rx="275"
                      ry="18"
                      fill="url(#coneTopRimGrad)"
                      stroke="rgba(255,255,255,0.45)"
                      strokeWidth="1.2"
                      className="cursor-pointer"
                      onClick={() => handleStageClick("A")}
                    />

                    {/* ================================================================= */}
                    {/* STAGE A -> B & B -> C PENDING CALLOUTS (EXPLAINS NON-COLD GAPS)   */}
                    {/* ================================================================= */}
                    <g
                      className={`cursor-pointer ${(searchStopSummary?.calloutCounts.U || 0) > 0 ? "animate-funnel-search-blink" : ""}`}
                      role="button"
                      tabIndex={0}
                      onClick={() => handleStageClick("U")}
                      onMouseEnter={() => setHoveredStageKey("U")}
                      onMouseLeave={() => setHoveredStageKey(null)}
                    >
                      <line
                        x1="846"
                        y1="61"
                        x2="866"
                        y2="61"
                        stroke="#e11d48"
                        strokeWidth={(searchStopSummary?.calloutCounts.U || 0) > 0 ? "2.6" : "1.8"}
                        className="animate-pending-dash"
                      />
                      <circle cx="846" cy="61" r="3.5" fill="#e11d48" stroke="#ffffff" strokeWidth="1.3" />
                      <g transform="translate(866, 50)">
                        <rect
                          x="0"
                          y="0"
                          rx="8"
                          ry="8"
                          width="192"
                          height="22"
                          fill={selectedStageKey === "U" || (searchStopSummary?.calloutCounts.U || 0) > 0 ? "#e11d48" : "#fff1f2"}
                          stroke={(searchStopSummary?.calloutCounts.U || 0) > 0 ? "#facc15" : "#fb7185"}
                          strokeWidth={(searchStopSummary?.calloutCounts.U || 0) > 0 ? "2.4" : "1.3"}
                          filter="url(#badgeDropShadow)"
                        />
                        <text
                          x="96"
                          y="14.5"
                          textAnchor="middle"
                          fill={selectedStageKey === "U" || (searchStopSummary?.calloutCounts.U || 0) > 0 ? "#ffffff" : "#9f1239"}
                          fontSize="10.2"
                          fontWeight="800"
                        >
                          {loading && !funnel
                            ? "1st Unassigned: ..."
                            : `1st Unassigned: ${unassignedCount.toLocaleString("en-IN")} (${unassignedPct}%)`}
                        </text>
                      </g>
                    </g>

                    <g
                      className={`cursor-pointer ${(searchStopSummary?.calloutCounts.P || 0) > 0 ? "animate-funnel-search-blink" : ""}`}
                      role="button"
                      tabIndex={0}
                      onClick={() => handleStageClick("P")}
                      onMouseEnter={() => setHoveredStageKey("P")}
                      onMouseLeave={() => setHoveredStageKey(null)}
                    >
                      <line
                        x1="750"
                        y1="200"
                        x2="768"
                        y2="200"
                        stroke="#d97706"
                        strokeWidth={(searchStopSummary?.calloutCounts.P || 0) > 0 ? "2.6" : "1.8"}
                        className="animate-pending-dash"
                      />
                      <circle cx="750" cy="200" r="3.5" fill="#d97706" stroke="#ffffff" strokeWidth="1.3" />
                      <g transform="translate(768, 190)">
                        <rect
                          x="0"
                          y="0"
                          rx="7"
                          ry="7"
                          width="192"
                          height="20"
                          fill={selectedStageKey === "P" || (searchStopSummary?.calloutCounts.P || 0) > 0 ? "#d97706" : "#fffbeb"}
                          stroke={(searchStopSummary?.calloutCounts.P || 0) > 0 ? "#facc15" : "#fbbf24"}
                          strokeWidth={(searchStopSummary?.calloutCounts.P || 0) > 0 ? "2.4" : "1.3"}
                        />
                        <text
                          x="96"
                          y="13.8"
                          textAnchor="middle"
                          fill={selectedStageKey === "P" || (searchStopSummary?.calloutCounts.P || 0) > 0 ? "#ffffff" : "#92400e"}
                          fontSize="9.8"
                          fontWeight="800"
                        >
                          {loading && !funnel
                            ? "B→C Pending: ..."
                            : `B→C Pending Call: ${pendingCallCount.toLocaleString("en-IN")} (${pendingCallPct}%)`}
                        </text>
                      </g>
                    </g>

                    {/* ================================================================= */}
                    {/* RIGHT-SIDE DROP-OFF / LEAK-OUT BRANCH: STAGE X (COLD / DEAD)      */}
                    {/* 5 Stage Exit Arrows (A Del, B NQ, C, D, E) + 3 Cold Sub-Pills     */}
                    {/* ================================================================= */}
                    <g
                      style={{ animationDelay: "380ms" }}
                      className="animate-funnel-callout cursor-pointer"
                      role="button"
                      tabIndex={0}
                      aria-label={`Stage X: Cold / Dead (Deleted, KServe NQ, Sales Cold) — ${coldCount} leads, ${coldPct}%`}
                      onClick={() => handleStageClick("X")}
                      onMouseEnter={() => setHoveredStageKey("X")}
                      onMouseLeave={() => setHoveredStageKey(null)}
                      onKeyDown={e => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault()
                          handleStageClick("X")
                        }
                      }}
                    >
                      {/* Responsive Contained Header Pill Directly Above Cold/Dead (Far Right of Funnel Cone) */}
                      <g transform="translate(1006, 146)">
                        <rect
                          x="0"
                          y="0"
                          rx="10"
                          ry="10"
                          width="152"
                          height="20"
                          fill="#fff1f2"
                          stroke="#fecdd3"
                          strokeWidth="1.2"
                        />
                        <text
                          x="76"
                          y="13.5"
                          textAnchor="middle"
                          fill="#be123c"
                          fontSize="9.2"
                          fontWeight="800"
                          letterSpacing="0.04em"
                        >
                          STAGE EXIT % OF TOTAL
                        </text>
                      </g>

                      {/* 5 Stage Leak-Out Arrows (A Deleted, B KServe NQ, C, D, E) + Badge Under Each Arrow */}
                      {[
                        {
                          stage: "A (Del)",
                          dotColor: "#dc2626",
                          ox: 816,
                          oy: 104,
                          path: "M 816 104 L 958 104 Q 980 104 988 262",
                          pillX: 830,
                          pillY: 110,
                          pillW: 136,
                          count: exitA,
                          pct: exitAPct,
                        },
                        {
                          stage: "B (NQ)",
                          dotColor: "#f5821f",
                          ox: 776,
                          oy: 156,
                          path: "M 776 156 L 956 156 Q 978 156 990 274",
                          pillX: 796,
                          pillY: 162,
                          pillW: 136,
                          count: exitB,
                          pct: exitBPct,
                        },
                        {
                          stage: "C",
                          dotColor: "#eab308",
                          ox: 722,
                          oy: 232,
                          path: "M 722 232 L 954 232 Q 976 232 994 286",
                          pillX: 748,
                          pillY: 238,
                          pillW: 122,
                          count: exitC,
                          pct: exitCPct,
                        },
                        {
                          stage: "D",
                          dotColor: "#2ea44f",
                          ox: 676,
                          oy: 294,
                          path: "M 676 294 L 948 294 Q 970 294 998 304",
                          pillX: 708,
                          pillY: 300,
                          pillW: 122,
                          count: exitD,
                          pct: exitDPct,
                        },
                        {
                          stage: "E",
                          dotColor: "#0284c7",
                          ox: 642,
                          oy: 358,
                          path: "M 642 358 L 948 358 Q 978 358 1008 326",
                          pillX: 690,
                          pillY: 364,
                          pillW: 122,
                          count: exitE,
                          pct: exitEPct,
                        },
                      ].map((ex, exIdx) => {
                        const hasFlow = ex.count > 0
                        const isSearchExitStopped = Boolean(searchStopSummary?.exitKeys.has(ex.stage as FunnelExitKey))
                        return (
                          <g
                            key={`exit-${ex.stage}`}
                            className={isSearchExitStopped ? "animate-funnel-search-blink" : undefined}
                          >
                            <path
                              d={ex.path}
                              fill="none"
                              stroke={isSearchExitStopped ? "#e11d48" : "#be123c"}
                              strokeWidth={isSearchExitStopped ? 3.2 : isColdSelected || isColdHovered ? 2.5 : hasFlow ? 2 : 1.3}
                              strokeDasharray={hasFlow ? undefined : "5 4"}
                              className={hasFlow ? "animate-exit-dash" : undefined}
                              opacity={hasFlow ? (isColdSelected || isColdHovered || isSearchExitStopped ? 1 : 0.82) : 0.35}
                              markerEnd="url(#coldExitArrow)"
                            />
                            {hasFlow && (
                              <circle r="3" fill="#e11d48" stroke="#ffffff" strokeWidth="1" style={{ pointerEvents: "none" }}>
                                <animateMotion
                                  dur={`${2.4 + exIdx * 0.25}s`}
                                  begin={`${exIdx * 0.45}s`}
                                  repeatCount="indefinite"
                                  path={ex.path}
                                />
                              </circle>
                            )}
                            <circle
                              cx={ex.ox}
                              cy={ex.oy}
                              r={isSearchExitStopped ? "5.2" : "4"}
                              fill={ex.dotColor}
                              stroke="#ffffff"
                              strokeWidth="1.5"
                            />
                            {/* Stage Exit Count & % of Total Leads Badge Directly Underneath Each Arrow */}
                            <g
                              transform={`translate(${ex.pillX}, ${ex.pillY})`}
                              opacity={hasFlow || loading ? 1 : 0.58}
                            >
                              <rect
                                x="0"
                                y="0"
                                rx="6"
                                ry="6"
                                width={ex.pillW}
                                height="18"
                                fill={isSearchExitStopped ? "#ffe4e6" : hasFlow ? "#fff1f2" : "#f8fafc"}
                                stroke={isSearchExitStopped ? "#be123c" : hasFlow ? "#fda4af" : "#cbd5e1"}
                                strokeWidth={isSearchExitStopped ? "1.8" : "1.1"}
                              />
                              <circle cx="9" cy="9" r="3.5" fill={ex.dotColor} />
                              <text
                                x={Math.round(ex.pillW / 2) + 3}
                                y="12.5"
                                textAnchor="middle"
                                fill={hasFlow ? "#881337" : "#64748b"}
                                fontSize="9.6"
                                fontWeight="800"
                              >
                                {loading && !funnel
                                  ? `${ex.stage}: ...`
                                  : `${ex.stage}: ${ex.count.toLocaleString("en-IN")} (${ex.pct}%)`}
                              </text>
                            </g>
                          </g>
                        )
                      })}

                      {/* Heading, Subtitle & Dynamic Count/% Pill Centered Cleanly on Mini-Cone Axis (x = 1062) */}
                      <text
                        x="1062"
                        y="190"
                        textAnchor="middle"
                        fill="#0f2537"
                        fontSize="16.5"
                        fontWeight="800"
                      >
                        Cold / Dead
                      </text>
                      <text
                        x="1068"
                        y="208"
                        textAnchor="middle"
                        fill="#64748b"
                        fontSize="10.2"
                        fontWeight="600"
                      >
                        Deleted · KServe NQ · Sales Cold
                      </text>

                      <g transform="translate(1002, 218)">
                        <rect
                          x="0"
                          y="0"
                          rx="11"
                          ry="11"
                          width="120"
                          height="22"
                          fill={isColdSelected ? "#be123c" : "#fff1f2"}
                          stroke="#be123c"
                          strokeWidth="1.6"
                          filter="url(#badgeDropShadow)"
                        />
                        <text
                          x="60"
                          y="15"
                          textAnchor="middle"
                          fill={isColdSelected ? "#ffffff" : "#881337"}
                          fontSize="11.5"
                          fontWeight="800"
                        >
                          {loading && !funnel ? "..." : `${coldCount.toLocaleString("en-IN")} (${coldPct}%)`}
                        </text>
                      </g>

                      {/* 3D Cold / Dead Side-Exit Funnel Bucket (Balanced Symmetric Cone + Neck + Subtle 3D Shadow) */}
                      <path
                        d="M 1136 270 L 1148 274 C 1138 300, 1126 322, 1118 338 L 1084 362 L 1072 356 L 1110 330 Z"
                        fill="url(#coneSideShadow)"
                      />
                      <g filter={isColdStopped ? "url(#searchSpotlightGlow)" : undefined}>
                        {/* Symmetric 3D Funnel Bowl */}
                        <path
                          d="M 988 264 Q 1062 276 1136 264 C 1130 292, 1118 318, 1106 332 Q 1062 341 1018 332 C 1006 318, 994 292, 988 264 Z"
                          fill="url(#coneGrad-X)"
                          stroke={isColdStopped ? "#ffffff" : isColdSelected ? "#be123c" : "rgba(255,255,255,0.72)"}
                          strokeWidth={isColdStopped ? 2.8 : isColdSelected ? 3 : 1.4}
                          style={{
                            filter: isColdSelected || isColdHovered || isColdStopped ? "brightness(1.1)" : "none",
                            transition: "filter 180ms ease",
                          }}
                        />
                        {/* Clean Symmetric 3D Funnel Neck / Spout Centered on x = 1062 */}
                        <path
                          d="M 1034 334 Q 1062 340 1090 334 L 1076 359 Q 1062 365 1048 359 Z"
                          fill="url(#coneGrad-X)"
                          stroke={isColdStopped ? "#ffffff" : isColdSelected ? "#be123c" : "rgba(255,255,255,0.62)"}
                          strokeWidth={isColdStopped ? 2.2 : isColdSelected ? 2.4 : 1.2}
                        />
                        {isColdStopped && (
                          <>
                            <defs>
                              <clipPath id="stop-cold-bucket-clip">
                                <path d="M 988 264 Q 1062 276 1136 264 C 1130 292, 1118 318, 1106 332 Q 1062 341 1018 332 C 1006 318, 994 292, 988 264 Z" />
                              </clipPath>
                            </defs>
                            <g clipPath="url(#stop-cold-bucket-clip)" style={{ pointerEvents: "none" }}>
                              <path
                                d="M 988 264 Q 1062 276 1136 264 C 1130 292, 1118 318, 1106 332 Q 1062 341 1018 332 C 1006 318, 994 292, 988 264 Z"
                                fill="url(#searchAuroraBeamGrad)"
                              />
                            </g>
                            <path
                              d="M 988 264 Q 1062 276 1136 264 C 1130 292, 1118 318, 1106 332 Q 1062 341 1018 332 C 1006 318, 994 292, 988 264 Z"
                              fill="none"
                              stroke="#f59e0b"
                              strokeWidth="4.6"
                              strokeLinejoin="round"
                              style={{ pointerEvents: "none" }}
                            >
                              <animate attributeName="stroke-opacity" values="0.35;0.9;0.35" dur="1.25s" repeatCount="indefinite" />
                            </path>
                            <path
                              d="M 988 264 Q 1062 276 1136 264 C 1130 292, 1118 318, 1106 332 Q 1062 341 1018 332 C 1006 318, 994 292, 988 264 Z"
                              fill="none"
                              stroke="#ffffff"
                              strokeWidth="2.2"
                              strokeLinejoin="round"
                              style={{ pointerEvents: "none" }}
                            />
                          </>
                        )}
                      </g>
                      <ellipse
                        cx="1062"
                        cy="264"
                        rx="74"
                        ry="9"
                        fill="url(#coldTopRimGrad)"
                        stroke="rgba(255,255,255,0.52)"
                        strokeWidth="1.1"
                      />

                      {/* Clean Count & % Centered Inside Wide Upper Funnel Bowl */}
                      <text
                        x="1062"
                        y="306"
                        textAnchor="middle"
                        fill="#ffffff"
                        fontSize="14.5"
                        fontWeight="800"
                        style={{ textShadow: "0 1px 3px rgba(0,0,0,0.45)", pointerEvents: "none" }}
                      >
                        {loading && !funnel ? "..." : `${coldCount.toLocaleString("en-IN")} · ${coldPct}%`}
                      </text>

                      {/* Crisp High-Contrast Action Pill Directly Below Funnel Spout (Zero Text Clipping/Breaking) */}
                      <g transform="translate(993, 369)">
                        <rect
                          x="0"
                          y="0"
                          rx="10"
                          ry="10"
                          width="138"
                          height="21"
                          fill={isColdSelected || isColdHovered ? "#9f1239" : "#881337"}
                          stroke="#fda4af"
                          strokeWidth="1.25"
                          filter="url(#badgeDropShadow)"
                        />
                        <text
                          x="69"
                          y="14"
                          textAnchor="middle"
                          fill="#ffffff"
                          fontSize="9.8"
                          fontWeight="800"
                          letterSpacing="0.15"
                        >
                          Click for Source Split ▾
                        </text>
                      </g>

                      {/* Right Connector Line, Dot & Circular Badge (X) */}
                      <line
                        x1="1122"
                        y1="300"
                        x2="1170"
                        y2="300"
                        stroke="#be123c"
                        strokeWidth={isColdSelected || isColdHovered || isColdStopped ? 3.4 : 2.5}
                      />
                      <circle
                        cx="1120"
                        cy="300"
                        r={isColdSelected ? 6.5 : 5}
                        fill="#0f2537"
                        stroke="#ffffff"
                        strokeWidth="1.8"
                      />
                      {isColdStopped && (
                        <>
                          <circle
                            cx="1198"
                            cy="300"
                            r="31"
                            fill="none"
                            stroke="#e11d48"
                            strokeWidth="3"
                            style={{ pointerEvents: "none" }}
                          >
                            <animate attributeName="r" values="28;42;28" dur="1.25s" repeatCount="indefinite" />
                            <animate attributeName="opacity" values="0.9;0;0.9" dur="1.25s" repeatCount="indefinite" />
                          </circle>
                          <circle
                            cx="1198"
                            cy="300"
                            r="29"
                            fill="none"
                            stroke="#f59e0b"
                            strokeWidth="2.4"
                            style={{ pointerEvents: "none" }}
                          >
                            <animate attributeName="r" values="27;39;27" dur="1.25s" begin="0.45s" repeatCount="indefinite" />
                            <animate attributeName="opacity" values="0.85;0;0.85" dur="1.25s" begin="0.45s" repeatCount="indefinite" />
                          </circle>
                          <g transform="translate(1152, 244)" style={{ pointerEvents: "none" }}>
                            <rect x="0" y="0" rx="9" ry="9" width="92" height="19" fill="#0f172a" stroke="#fde047" strokeWidth="1.5" />
                            <circle cx="10" cy="9.5" r="3.5" fill="#ef4444">
                              <animate attributeName="opacity" values="1;0.15;1" dur="0.75s" repeatCount="indefinite" />
                            </circle>
                            <text x="52" y="13" textAnchor="middle" fill="#fde047" fontSize="8.8" fontWeight="900">
                              {searchStopSummary?.totalMatched === 1
                                ? "STOPPED HERE"
                                : `${searchStopSummary?.stageCounts.X || 0} HERE`}
                            </text>
                          </g>
                        </>
                      )}
                      <circle
                        cx="1198"
                        cy="300"
                        r={isColdSelected || isColdHovered || isColdStopped ? 28 : 26}
                        fill="#be123c"
                        stroke={isColdStopped ? "#ffffff" : isColdSelected ? "#0f172a" : "#ffffff"}
                        strokeWidth={isColdStopped ? 3.2 : isColdSelected ? 3 : 2}
                        filter={isColdStopped ? "url(#searchSpotlightGlow)" : "url(#badgeDropShadow)"}
                      />
                      <text
                        x="1198"
                        y="309"
                        textAnchor="middle"
                        fill="#ffffff"
                        fontSize="23"
                        fontWeight="900"
                        style={{ textShadow: "0 1px 2px rgba(0,0,0,0.25)" }}
                      >
                        X
                      </text>

                      {/* 3 Breakdown Sub-Pills Below Spout: Deleted + KServe NQ + Sales Cold */}
                      <g transform="translate(810, 398)">
                        <rect
                          x="0"
                          y="0"
                          rx="8"
                          ry="8"
                          width="136"
                          height="24"
                          fill="#f1f5f9"
                          stroke="#cbd5e1"
                          strokeWidth="1.3"
                        />
                        <text
                          x="68"
                          y="15.5"
                          textAnchor="middle"
                          fill="#334155"
                          fontSize="9.8"
                          fontWeight="800"
                        >
                          {loading && !funnel
                            ? "Deleted: ..."
                            : `Deleted: ${coldDeleted.toLocaleString("en-IN")} (${coldDeletedPct}%)`}
                        </text>
                      </g>
                      <g transform="translate(952, 398)">
                        <rect
                          x="0"
                          y="0"
                          rx="8"
                          ry="8"
                          width="148"
                          height="24"
                          fill="#f8fafc"
                          stroke="#cbd5e1"
                          strokeWidth="1.3"
                        />
                        <text
                          x="74"
                          y="15.5"
                          textAnchor="middle"
                          fill="#1e293b"
                          fontSize="9.8"
                          fontWeight="800"
                        >
                          {loading && !funnel
                            ? "KServe NQ: ..."
                            : `KServe NQ: ${coldKserveNq.toLocaleString("en-IN")} (${coldKserveNqPct}%)`}
                        </text>
                      </g>
                      <g transform="translate(1106, 398)">
                        <rect
                          x="0"
                          y="0"
                          rx="8"
                          ry="8"
                          width="146"
                          height="24"
                          fill="#fff1f2"
                          stroke="#fecdd3"
                          strokeWidth="1.3"
                        />
                        <text
                          x="73"
                          y="15.5"
                          textAnchor="middle"
                          fill="#9f1239"
                          fontSize="9.8"
                          fontWeight="800"
                        >
                          {loading && !funnel
                            ? "Sales Cold: ..."
                            : `Sales Cold: ${coldSales.toLocaleString("en-IN")} (${coldSalesPct}%)`}
                        </text>
                      </g>
                    </g>

                    {/* Left A -> F Circular Badges + Stage Titles + Count/% Callout Pills + Horizontal Pointer Lines & Dots */}
                    {CONE_BANDS.map((band, idx) => {
                      const st = stages.find(s => s.key === band.key)
                      const th = STAGE_THEMES[band.key]
                      const count = st?.count ?? 0
                      const pct = st?.pctOfTotal ?? (band.key === "A" ? 100 : 0)
                      const isSelected = selectedStageKey === band.key
                      const isHovered = hoveredStageKey === band.key
                      const stoppedCount = searchStopSummary?.stageCounts[band.key] || 0
                      const isSearchStopped = stoppedCount > 0
                      const isCalloutDimmed = Boolean(searchStopSummary && !isSearchStopped && count === 0)
                      const pinW = band.key === "A" ? 80 : 114

                      return (
                        <g
                          key={`callout-${band.key}`}
                          style={{
                            animationDelay: `${idx * 70 + 40}ms`,
                            opacity: isCalloutDimmed ? 0.36 : 1,
                            transition: "opacity 220ms ease",
                          }}
                          className="animate-funnel-callout cursor-pointer"
                          onClick={() => handleStageClick(band.key)}
                          onMouseEnter={() => setHoveredStageKey(band.key)}
                          onMouseLeave={() => setHoveredStageKey(null)}
                        >
                          {/* Horizontal Colored Pointer Line from Circle to Cone Band + Traveling Signal Bead */}
                          <line
                            x1="84"
                            y1={band.cy}
                            x2={band.dotX}
                            y2={band.cy}
                            stroke={th.lineStroke}
                            strokeWidth={isSearchStopped ? 4.4 : isSelected || isHovered ? 3.6 : 2.6}
                          />
                          {isSearchStopped && (
                            <>
                              <line
                                x1="84"
                                y1={band.cy}
                                x2={band.dotX}
                                y2={band.cy}
                                stroke="#ffffff"
                                strokeWidth="1.5"
                                style={{ pointerEvents: "none" }}
                              >
                                <animate attributeName="opacity" values="0.35;0.95;0.35" dur="1.1s" repeatCount="indefinite" />
                              </line>
                              <circle
                                cy={band.cy}
                                r="4.5"
                                fill="#fde047"
                                stroke="#ffffff"
                                strokeWidth="1.6"
                                filter="url(#searchSpotlightGlow)"
                                style={{ pointerEvents: "none" }}
                              >
                                <animate
                                  attributeName="cx"
                                  from="86"
                                  to={String(band.dotX - 4)}
                                  dur="1.05s"
                                  repeatCount="indefinite"
                                />
                                <animate
                                  attributeName="opacity"
                                  values="0;1;1;0"
                                  keyTimes="0;0.15;0.85;1"
                                  dur="1.05s"
                                  repeatCount="indefinite"
                                />
                              </circle>
                            </>
                          )}
                          <circle
                            cy={band.cy}
                            r="3"
                            fill="#ffffff"
                            stroke={th.lineStroke}
                            strokeWidth="1.6"
                            style={{ pointerEvents: "none" }}
                          >
                            <animate
                              attributeName="cx"
                              from="88"
                              to={String(band.dotX - 6)}
                              dur={`${2.5 + idx * 0.18}s`}
                              begin={`${idx * 0.35}s`}
                              repeatCount="indefinite"
                            />
                            <animate
                              attributeName="opacity"
                              values="0;0.95;0.95;0"
                              keyTimes="0;0.15;0.85;1"
                              dur={`${2.5 + idx * 0.18}s`}
                              begin={`${idx * 0.35}s`}
                              repeatCount="indefinite"
                            />
                          </circle>

                          {/* Terminal Pointer Dot + Soft Halo Ping Inside the 3D Cone */}
                          <circle
                            cx={band.dotX}
                            cy={band.cy}
                            r="7.5"
                            fill="none"
                            stroke={th.lineStroke}
                            strokeWidth="1.5"
                            className="animate-funnel-ping"
                            style={{ animationDelay: `${idx * 320}ms`, pointerEvents: "none" }}
                          />
                          <circle
                            cx={band.dotX}
                            cy={band.cy}
                            r={isSelected ? 7.5 : 5.5}
                            fill="#0f2537"
                            stroke="#ffffff"
                            strokeWidth="2"
                          />

                          {/* Stage Title & CRM Subtitle Above the Connector Line */}
                          <text
                            x="100"
                            y={band.cy - 11}
                            fill="#0f2537"
                            fontSize="16.5"
                            fontWeight="800"
                          >
                            {th.title}
                          </text>
                          <text
                            x="100"
                            y={band.cy + 16}
                            fill="#64748b"
                            fontSize="11.5"
                            fontWeight="600"
                          >
                            {th.crmSubtitle}
                          </text>

                          {/* Clickable Dynamic Count & % Pill on the Callout Line */}
                          <g transform={`translate(242, ${band.cy - 28})`}>
                            <rect
                              x="0"
                              y="0"
                              rx="11"
                              ry="11"
                              width="122"
                              height="22"
                              fill={isSearchStopped ? "#0f172a" : isSelected ? th.badgeBg : "#ffffff"}
                              stroke={isSearchStopped ? "#fde047" : th.lineStroke}
                              strokeWidth={isSearchStopped ? "2.2" : "1.6"}
                              filter={isSearchStopped ? "url(#searchSpotlightGlow)" : "url(#badgeDropShadow)"}
                            />
                            <text
                              x="61"
                              y="15"
                              textAnchor="middle"
                              fill={isSearchStopped ? "#fde047" : isSelected ? (band.key === "C" ? "#0f172a" : "#ffffff") : "#0f172a"}
                              fontSize="11.5"
                              fontWeight="800"
                            >
                              {loading && !funnel ? "..." : `${count.toLocaleString("en-IN")} (${pct}%)`}
                            </text>
                          </g>

                          {/* Unmistakable Bouncing "STOPPED HERE" Pin Directly Below Line Over Clean White Space */}
                          {isSearchStopped && (
                            <g transform={`translate(242, ${band.cy + 5})`} style={{ pointerEvents: "none" }}>
                              <g>
                                <animateTransform
                                  attributeName="transform"
                                  type="translate"
                                  values="0 0; 4 0; 0 0"
                                  dur="0.9s"
                                  repeatCount="indefinite"
                                />
                                <rect
                                  x="0"
                                  y="0"
                                  rx="9"
                                  ry="9"
                                  width={pinW}
                                  height="19"
                                  fill="#0f172a"
                                  stroke="#fde047"
                                  strokeWidth="1.8"
                                  filter="url(#searchSpotlightGlow)"
                                />
                                <circle cx="11" cy="9.5" r="3.8" fill="#ef4444">
                                  <animate attributeName="r" values="3;5.2;3" dur="0.75s" repeatCount="indefinite" />
                                  <animate attributeName="opacity" values="1;0.3;1" dur="0.75s" repeatCount="indefinite" />
                                </circle>
                                <text
                                  x={Math.round((pinW + 14) / 2)}
                                  y="13"
                                  textAnchor="middle"
                                  fill="#fde047"
                                  fontSize={band.key === "A" ? "8.5" : "9.2"}
                                  fontWeight="900"
                                >
                                  {band.key === "A"
                                    ? searchStopSummary?.totalMatched === 1
                                      ? "HERE"
                                      : `${stoppedCount} HERE`
                                    : searchStopSummary?.totalMatched === 1
                                    ? "STOPPED HERE"
                                    : `${stoppedCount} STOPPED`}
                                </text>
                              </g>
                            </g>
                          )}

                          {/* Left Colored Circular Letter Badge (A, B, C, D, E, F) */}
                          {isSearchStopped && (
                            <>
                              <circle
                                cx="54"
                                cy={band.cy}
                                r="32"
                                fill="none"
                                stroke={th.lineStroke}
                                strokeWidth="3.2"
                                style={{ pointerEvents: "none" }}
                              >
                                <animate attributeName="r" values="28;44;28" dur="1.25s" repeatCount="indefinite" />
                                <animate attributeName="opacity" values="0.9;0;0.9" dur="1.25s" repeatCount="indefinite" />
                              </circle>
                              <circle
                                cx="54"
                                cy={band.cy}
                                r="30"
                                fill="none"
                                stroke="#f59e0b"
                                strokeWidth="2.4"
                                style={{ pointerEvents: "none" }}
                              >
                                <animate attributeName="r" values="27;40;27" dur="1.25s" begin="0.45s" repeatCount="indefinite" />
                                <animate attributeName="opacity" values="0.85;0;0.85" dur="1.25s" begin="0.45s" repeatCount="indefinite" />
                              </circle>
                            </>
                          )}
                          <circle
                            cx="54"
                            cy={band.cy}
                            r={isSelected || isHovered || isSearchStopped ? 30 : 28}
                            fill={th.badgeBg}
                            stroke={isSearchStopped ? "#ffffff" : isSelected ? "#0f172a" : "#ffffff"}
                            strokeWidth={isSearchStopped ? 3.2 : isSelected ? 3 : 2}
                            filter={isSearchStopped ? "url(#searchSpotlightGlow)" : "url(#badgeDropShadow)"}
                          />
                          <text
                            x="54"
                            y={band.cy + 9}
                            textAnchor="middle"
                            fill="#ffffff"
                            fontSize="25"
                            fontWeight="900"
                            style={{ textShadow: "0 1px 2px rgba(0,0,0,0.22)" }}
                          >
                            {band.key}
                          </text>
                        </g>
                      )
                    })}
                  </svg>
                </div>

                {/* Interactive Stage Selector Pills (Fast Mobile & Desktop Click Strip) */}
                <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5">
                  {stages.map(st => {
                    const th = STAGE_THEMES[st.key]
                    const active = selectedStageKey === st.key
                    const stoppedHereCount = searchStopSummary?.stageCounts[st.key] || 0
                    const calloutStoppedCount =
                      st.key === "U"
                        ? searchStopSummary?.calloutCounts.U || 0
                        : st.key === "P"
                        ? searchStopSummary?.calloutCounts.P || 0
                        : 0
                    const isStoppedPill = stoppedHereCount > 0 || calloutStoppedCount > 0
                    return (
                      <React.Fragment key={st.key}>
                        {st.key === "X" && (
                          <span className="hidden sm:inline-block h-4 w-px bg-slate-300 mx-1" aria-hidden="true" />
                        )}
                        <button
                          type="button"
                          onClick={() => handleStageClick(st.key)}
                          className={`px-2.5 py-1 rounded-full text-xs font-bold border transition-all cursor-pointer flex items-center gap-1.5 ${
                            active
                              ? "bg-slate-900 text-white border-slate-900 shadow-sm scale-[1.03]"
                              : `${th.pillBg} ${th.pillText} ${th.pillBorder}`
                          } ${isStoppedPill ? "animate-funnel-search-pill ring-2 ring-amber-400 font-extrabold" : ""}`}
                        >
                          <span
                            className="w-4 h-4 rounded-full text-[10px] font-black text-white flex items-center justify-center"
                            style={{ backgroundColor: th.badgeBg }}
                          >
                            {st.key}
                          </span>
                          <span>{st.title}:</span>
                          <span className="tabular-nums font-extrabold">
                            <SmoothCounter value={st.count} />
                          </span>
                          <span className="opacity-80">({st.pctOfTotal}%)</span>
                          {isStoppedPill && (
                            <span className="inline-flex items-center gap-1 ml-0.5 px-1.5 py-0.2 rounded-full bg-amber-400 text-slate-950 text-[9px] font-black uppercase tracking-wider">
                              <span className="h-1.5 w-1.5 rounded-full bg-rose-600 animate-ping" />
                              HERE
                            </span>
                          )}
                        </button>
                      </React.Fragment>
                    )
                  })}
                </div>
                {/* Zero-Gap Stage Reconciliation Strips: A -> B Gap + Consideration 100% Split */}
                {funnel && totalFunnelLeads > 0 && (
                  <div className="mt-2.5 space-y-1.5">
                    {abGapCount > 0 && (
                      <div className="px-3 py-1.5 rounded-xl bg-rose-50/60 border border-rose-200/90 flex flex-wrap items-center justify-center gap-1.5 text-[11px] text-slate-700">
                        <span className="font-extrabold text-rose-950">
                          A → B Gap ({abGapCount.toLocaleString("en-IN")} · {abGapPct}%)
                        </span>
                        <span className="font-bold text-slate-400">=</span>
                        <button
                          type="button"
                          onClick={() => handleStageClick("U")}
                          className="px-2 py-0.5 rounded-md bg-pink-50 hover:bg-pink-100 border border-pink-200 text-pink-900 font-bold cursor-pointer"
                        >
                          1st Unassigned: {unassignedCount.toLocaleString("en-IN")} ({unassignedPct}%)
                        </button>
                        <span className="font-bold text-slate-400">+</span>
                        <button
                          type="button"
                          onClick={() => handleStageClick("X")}
                          className="px-2 py-0.5 rounded-md bg-slate-100 hover:bg-slate-200/80 border border-slate-300 text-slate-800 font-bold cursor-pointer"
                        >
                          Buffer Deleted: {exitA.toLocaleString("en-IN")} ({exitAPct}%)
                        </button>
                        <span className="font-bold text-slate-400">+</span>
                        <button
                          type="button"
                          onClick={() => handleStageClick("X")}
                          className="px-2 py-0.5 rounded-md bg-orange-50 hover:bg-orange-100 border border-orange-200 text-orange-900 font-bold cursor-pointer"
                        >
                          KServe NQ: {exitB.toLocaleString("en-IN")} ({exitBPct}%)
                        </button>
                      </div>
                    )}

                    {cTotal > 0 && (
                      <div className="px-3 py-1.5 rounded-xl bg-amber-50/70 border border-amber-200/90 flex flex-wrap items-center justify-center gap-1.5 text-[11px] text-slate-700">
                        <button
                          type="button"
                          onClick={() => handleStageClick("C")}
                          className="font-extrabold text-amber-950 hover:underline cursor-pointer"
                        >
                          Consideration ({cTotal.toLocaleString("en-IN")} · 100%)
                        </button>
                        <span className="font-bold text-slate-400">=</span>
                        <button
                          type="button"
                          onClick={() => handleStageClick("D")}
                          className="px-2 py-0.5 rounded-md bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 font-bold cursor-pointer"
                        >
                          Intent: {cIntent.toLocaleString("en-IN")} ({cIntentSharePct}%)
                        </button>
                        <span className="font-bold text-slate-400">+</span>
                        <button
                          type="button"
                          onClick={() => handleStageClick("E")}
                          className="px-2 py-0.5 rounded-md bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-800 font-bold cursor-pointer"
                        >
                          Evaluation: {cEval.toLocaleString("en-IN")} ({cEvalSharePct}%)
                        </button>
                        <span className="font-bold text-slate-400">+</span>
                        <button
                          type="button"
                          onClick={() => handleStageClick("F")}
                          className="px-2 py-0.5 rounded-md bg-purple-50 hover:bg-purple-100 border border-purple-200 text-purple-800 font-bold cursor-pointer"
                        >
                          Purchase: {cPurchase.toLocaleString("en-IN")} ({cPurchaseSharePct}%)
                        </button>
                        <span className="font-bold text-slate-400">+</span>
                        <button
                          type="button"
                          onClick={() => handleStageClick("X")}
                          className="px-2 py-0.5 rounded-md bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-800 font-bold cursor-pointer"
                        >
                          Sales Cold: {cSalesCold.toLocaleString("en-IN")} ({cSalesColdSharePct}%)
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
              {/* ================================================================= */}
              {selectedStage && (
                <div
                  key={selectedStage.key}
                  className="xl:col-span-5 rounded-2xl border border-slate-200 bg-white shadow-md overflow-hidden animate-subfunnel-in"
                >
                  {/* Sub-Funnel Header */}
                  <div
                    className="p-4 text-white flex items-start justify-between gap-3"
                    style={{
                      background:
                        selectedStage.key === "X"
                          ? "linear-gradient(135deg, #be123c 0%, #334155 65%, #0f172a 100%)"
                          : `linear-gradient(135deg, ${STAGE_THEMES[selectedStage.key].gradMain}, ${STAGE_THEMES[selectedStage.key].gradShadow})`,
                    }}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2 py-0.5 rounded-md bg-white/20 backdrop-blur-xs text-[11px] font-black uppercase tracking-wider">
                          {selectedStage.key === "X"
                            ? "Stage X · Drop-Off Source Sub-Funnel"
                            : `Stage ${selectedStage.key} · Source-Wise Sub-Funnel`}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-black/20 text-[11px] font-bold">
                          {selectedStage.pctOfTotal}% of Total Leads
                        </span>
                      </div>
                      <h4 className="text-base sm:text-lg font-black leading-tight">
                        {selectedStage.title} — {selectedStage.crmSubtitle}
                      </h4>
                      <p className="text-xs text-white/90 leading-snug">{selectedStage.description}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedStageKey(null)}
                      className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white transition-colors cursor-pointer flex-shrink-0"
                      title="Close Sub-Funnel"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  {/* Sub-Funnel Summary Strip + View All Button */}
                  <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs text-slate-700">
                        <Layers className="h-3.5 w-3.5 text-indigo-600" />
                        <span>
                          Total in {selectedStage.key === "X" ? "Cold / Dead" : `Stage ${selectedStage.key}`}:{" "}
                          <strong className="text-slate-900 font-extrabold">
                            {selectedStage.count.toLocaleString("en-IN")} Leads
                          </strong>{" "}
                          across <strong>{selectedStage.sources.length}</strong> sources
                        </span>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={selectedStage.count === 0}
                        onClick={() => openLeadsPopup(selectedStage.key, "ALL")}
                        className="h-7 px-2.5 text-xs font-bold border-indigo-300 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 cursor-pointer"
                      >
                        <Eye className="h-3.5 w-3.5 mr-1" /> View All {selectedStage.count.toLocaleString("en-IN")} Leads
                      </Button>
                    </div>

                    {selectedStage.key === "C" && cTotal > 0 && (
                      <div className="pt-1.5 border-t border-slate-200/80 flex flex-wrap items-center gap-1.5 text-[10.5px]">
                        <span className="font-bold text-slate-600">100% Split:</span>
                        <span className="px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold">
                          Intent: {cIntent.toLocaleString("en-IN")} ({cIntentSharePct}%)
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-sky-50 border border-sky-200 text-sky-800 font-bold">
                          Evaluation: {cEval.toLocaleString("en-IN")} ({cEvalSharePct}%)
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-purple-50 border border-purple-200 text-purple-800 font-bold">
                          Purchase: {cPurchase.toLocaleString("en-IN")} ({cPurchaseSharePct}%)
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-rose-50 border border-rose-200 text-rose-800 font-bold">
                          Sales Cold: {cSalesCold.toLocaleString("en-IN")} ({cSalesColdSharePct}%)
                        </span>
                      </div>
                    )}

                    {selectedStage.key === "P" && pendingCallCount > 0 && (
                      <div className="pt-1.5 border-t border-slate-200/80 flex flex-wrap items-center gap-2 text-[11px]">
                        <span className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-900 font-bold">
                          Sales Untouched: <strong>{pendingSalesUntouched.toLocaleString("en-IN")}</strong>
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-violet-50 border border-violet-200 text-violet-900 font-bold">
                          KServe Queue / Qualified: <strong>{pendingKserveSide.toLocaleString("en-IN")}</strong>
                        </span>
                      </div>
                    )}

                    {selectedStage.key === "X" && (
                      <div className="pt-1.5 border-t border-slate-200/80 space-y-1.5 text-[11px]">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-300 text-slate-800 font-bold">
                            Deleted:{" "}
                            <strong className="text-slate-950">
                              {coldDeleted.toLocaleString("en-IN")} ({coldDeletedPct}%)
                            </strong>
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-700 font-bold">
                            KServe NQ:{" "}
                            <strong className="text-slate-900">
                              {coldKserveNq.toLocaleString("en-IN")} ({coldKserveNqPct}%)
                            </strong>
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-rose-800 font-bold">
                            Sales Cold:{" "}
                            <strong className="text-rose-950">
                              {coldSales.toLocaleString("en-IN")} ({coldSalesPct}%)
                            </strong>
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
                          <span className="font-bold text-slate-500">Exit % of Total:</span>
                          <span className="px-1.5 py-0.5 rounded bg-red-50 border border-red-200 text-red-800 font-bold">
                            A (Del): {exitA.toLocaleString("en-IN")} ({exitAPct}%)
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-orange-50 border border-orange-200 text-orange-800 font-bold">
                            B (NQ): {exitB.toLocaleString("en-IN")} ({exitBPct}%)
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-900 font-bold">
                            C: {exitC.toLocaleString("en-IN")} ({exitCPct}%)
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold">
                            D: {exitD.toLocaleString("en-IN")} ({exitDPct}%)
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-sky-50 border border-sky-200 text-sky-800 font-bold">
                            E: {exitE.toLocaleString("en-IN")} ({exitEPct}%)
                          </span>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Tapered Source-Wise Sub-Funnel Bars */}
                  <div className="p-4 max-h-[370px] overflow-y-auto space-y-2.5 journey-scroll">
                    {selectedStage.sources.length === 0 ? (
                      <div className="text-center py-10 text-slate-400 text-xs font-semibold">
                        No leads in Stage {selectedStage.key} ({selectedStage.title}) for the active filter.
                      </div>
                    ) : (
                      selectedStage.sources.map((srcItem, idx) => {
                        const maxCount = selectedStage.sources[0]?.count || 1
                        const widthPct = Math.max(18, Math.round((srcItem.count / maxCount) * 100))
                        const th = STAGE_THEMES[selectedStage.key]

                        return (
                          <div
                            key={srcItem.source}
                            role="button"
                            tabIndex={0}
                            onClick={() => openLeadsPopup(selectedStage.key, srcItem.source)}
                            onKeyDown={e => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault()
                                openLeadsPopup(selectedStage.key, srcItem.source)
                              }
                            }}
                            style={{ animationDelay: `${idx * 35}ms` }}
                            className="group rounded-xl border border-slate-200/90 hover:border-indigo-400 bg-white hover:bg-indigo-50/25 p-2.5 shadow-2xs hover:shadow-sm transition-all cursor-pointer animate-subfunnel-bar"
                          >
                            <div className="flex items-center justify-between gap-2 text-xs mb-1.5">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="w-5 h-5 rounded-md bg-slate-100 group-hover:bg-indigo-100 text-slate-700 group-hover:text-indigo-800 text-[10px] font-extrabold flex items-center justify-center flex-shrink-0">
                                  {idx + 1}
                                </span>
                                <Database className="h-3.5 w-3.5 text-slate-400 flex-shrink-0" />
                                <span className="font-bold text-slate-900 truncate" title={srcItem.source}>
                                  {srcItem.source}
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5 flex-shrink-0">
                                <span className="px-2 py-0.5 rounded-full bg-slate-900 text-white text-[11px] font-extrabold tabular-nums">
                                  {srcItem.count.toLocaleString("en-IN")}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold border tabular-nums ${th.pillBg} ${th.pillText} ${th.pillBorder}`}
                                >
                                  {srcItem.pctOfStage}%
                                </span>
                                <ArrowRight className="h-3.5 w-3.5 text-slate-400 group-hover:text-indigo-600 group-hover:translate-x-0.5 transition-transform" />
                              </div>
                            </div>

                            {/* Tapered Sub-Funnel Visual Bar */}
                            <div className="w-full h-5 rounded-lg bg-slate-100 overflow-hidden p-0.5 flex items-center">
                              <div
                                className="h-full rounded-md transition-all duration-500 flex items-center justify-end pr-2"
                                style={{
                                  width: `${widthPct}%`,
                                  background: `linear-gradient(90deg, ${th.barFrom}, ${th.barTo})`,
                                  clipPath: "polygon(0 0, 100% 8%, 98.5% 92%, 0 100%)",
                                }}
                              >
                                <span className="text-[10px] font-bold text-white drop-shadow-xs whitespace-nowrap">
                                  {srcItem.pctOfSourceTotal}% of {srcItem.totalFromSource.toLocaleString("en-IN")} source leads
                                </span>
                              </div>
                            </div>
                          </div>
                        )
                      })
                    )}
                  </div>

                  <div className="px-4 py-2 bg-slate-50 border-t border-slate-100 text-[11px] text-slate-500 flex items-center justify-between">
                    <span>Click any source bar above to open its Lead Details Popup</span>
                    <span className="font-bold text-indigo-600">Interactive Drill-Down</span>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* ===================================================================== */}
      {/* SMALL POPUP MODAL: SOURCE + STAGE DRILL-DOWN LEADS WITH KEY FIELDS    */}
      {/* ===================================================================== */}
      {popupState?.open && (
        <Dialog
          open
          onOpenChange={open => {
            if (!open) setPopupState(null)
          }}
        >
          <DialogContent
            showCloseButton={false}
            className="w-[96vw] max-w-5xl sm:max-w-5xl max-h-[86vh] flex flex-col p-0 rounded-2xl shadow-2xl border border-slate-700 bg-white overflow-hidden"
          >
            {/* Compact Dark/Stage Gradient Header */}
            <div
              className="flex-shrink-0 text-white p-4 border-b border-white/15"
              style={{
                background: `linear-gradient(135deg, #130b2e 0%, #231649 60%, ${popupTheme.gradShadow} 100%)`,
              }}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Badge
                      className="text-white border-white/30 text-xs font-black px-2.5 py-0.5"
                      style={{ backgroundColor: popupTheme.badgeBg }}
                    >
                      Stage {popupState.stageKey} · {popupTheme.title} ({popupTheme.crmSubtitle})
                    </Badge>
                    <Badge className="bg-white/15 text-white border border-white/25 text-xs font-bold px-2.5 py-0.5 flex items-center gap-1">
                      <Database className="h-3 w-3 text-amber-300" />
                      Source: {popupState.source === "ALL" ? "All Sources" : popupState.source}
                    </Badge>
                    <Badge className="bg-emerald-500/20 text-emerald-200 border border-emerald-400/40 text-xs font-extrabold px-2.5 py-0.5">
                      {effectivePopupTotal.toLocaleString("en-IN")} Matching Leads
                    </Badge>
                  </div>
                  <DialogTitle className="text-base sm:text-lg font-black text-white truncate">
                    {popupState.source === "ALL"
                      ? `All ${popupTheme.title} Leads (${filterSummaryLabel})`
                      : `${popupState.source} — ${popupTheme.title} Leads`}
                  </DialogTitle>
                </div>

                <button
                  type="button"
                  onClick={() => setPopupState(null)}
                  className="p-1.5 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                  aria-label="Close popup"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {/* Quick Filter Inside Popup */}
              <div className="mt-3 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2">
                <div className="relative flex-1 max-w-sm">
                  <Search className="h-3.5 w-3.5 text-slate-300 absolute left-3 top-1/2 -translate-y-1/2" />
                  <Input
                    value={popupSearch}
                    onChange={e => setPopupSearch(e.target.value)}
                    placeholder="Filter current page by Name, Mobile, Lead ID, Agent..."
                    className="h-8 pl-8 text-xs bg-white/10 border-white/20 text-white placeholder:text-slate-300 focus-visible:ring-indigo-400"
                  />
                </div>
                <span className="text-[11px] text-slate-200 font-medium">
                  Page <strong>{popupPage}</strong> of <strong>{effectivePopupTotalPages}</strong> ({effectivePopupTotal.toLocaleString("en-IN")} total)
                </span>
              </div>
            </div>

            {/* Scrollable Compact Lead List */}
            <div className="flex-1 overflow-y-auto p-3 sm:p-4 bg-slate-50/80 journey-scroll">
              {effectivePopupLoading ? (
                <div className="flex items-center justify-center py-14 gap-2.5 text-slate-600">
                  <RefreshCcw className="h-5 w-5 animate-spin text-indigo-600" />
                  <span className="text-xs font-bold uppercase tracking-wider">Loading matching stage leads...</span>
                </div>
              ) : filteredPopupLeads.length === 0 ? (
                <div className="text-center py-12 text-xs font-semibold text-slate-500">
                  No leads found matching your filter on this page.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-2xs">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="bg-[#231649] text-white font-bold">
                        <th className="px-3 py-2.5 whitespace-nowrap">Lead ID</th>
                        <th className="px-3 py-2.5 whitespace-nowrap">Client &amp; Contact</th>
                        <th className="px-3 py-2.5 whitespace-nowrap">Company</th>
                        <th className="px-3 py-2.5 whitespace-nowrap">Source</th>
                        <th className="px-3 py-2.5 whitespace-nowrap">Buffer Arrival</th>
                        <th className="px-3 py-2.5 whitespace-nowrap">Assigned / Sales Person</th>
                        <th className="px-3 py-2.5 whitespace-nowrap">Status</th>
                        <th className="px-3 py-2.5 whitespace-nowrap">Remarks</th>
                        <th className="px-3 py-2.5 whitespace-nowrap text-right">Quick View</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredPopupLeads.map(lead => {
                        const remarkText = resolvePopupRemark(lead)
                        return (
                        <tr key={lead.leadId} className="hover:bg-indigo-50/40 transition-colors">
                          <td className="px-3 py-2 font-mono text-[11px] text-slate-700 max-w-[130px] truncate" title={lead.leadId}>
                            {lead.leadId}
                          </td>
                          <td className="px-3 py-2 min-w-[165px]">
                            <p className="font-bold text-slate-900 truncate max-w-[180px]">{lead.clientName || "—"}</p>
                            <div className="flex items-center gap-1 text-[11px] text-slate-600">
                              <Phone className="h-2.5 w-2.5 text-slate-400" />
                              <span>{lead.mobile || "—"}</span>
                            </div>
                            {lead.email && (
                              <div className="flex items-center gap-1 text-[10px] text-slate-400 truncate max-w-[180px]">
                                <Mail className="h-2.5 w-2.5" />
                                <span className="truncate">{lead.email}</span>
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap">
                            {lead.company ? (
                              <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${getCompanyPill(lead.company)}`}>
                                {lead.company}
                              </span>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td className="px-3 py-2 max-w-[140px] truncate text-slate-700 font-medium" title={lead.verifiedSource || lead.dataSource || lead.leadSource}>
                            {lead.verifiedSource || lead.dataSource || lead.leadSource || "—"}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap text-slate-600">
                            {formatPopupDate(lead.bufferArrival)}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap">
                            <div className="flex items-center gap-1 font-semibold text-slate-800">
                              <User className="h-3 w-3 text-indigo-500" />
                              <span>{lead.salesPerson || lead.assignedTo || "—"}</span>
                            </div>
                            {lead.salesPerson && lead.assignedTo && lead.salesPerson.toLowerCase() !== lead.assignedTo.toLowerCase() && (
                              <span className="text-[10px] text-slate-400 block pl-4">Queue: {lead.assignedTo}</span>
                            )}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap">
                            <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-800 border border-slate-200 text-[11px] font-semibold">
                              {lead.finalStatus || lead.leadStatus || "New"}
                            </span>
                            {lead.conversionAmount && lead.conversionAmount > 0 ? (
                              <span className="block text-[11px] font-extrabold text-emerald-700 mt-0.5">
                                ₹{lead.conversionAmount.toLocaleString("en-IN")}
                              </span>
                            ) : null}
                          </td>
                          <td className="px-3 py-2 min-w-[190px] max-w-[260px]" title={remarkText || undefined}>
                            {remarkText ? (
                              <p className="text-[11px] text-slate-700 leading-snug line-clamp-2 break-words">
                                {remarkText}
                              </p>
                            ) : (
                              <span className="text-slate-400 text-[11px]">—</span>
                            )}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => onSelectEnquiry(lead)}
                                className="px-2 py-1 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                title="View Incoming Enquiry"
                              >
                                <FileText className="h-3 w-3 text-emerald-600" /> Enquiry
                              </button>
                              <button
                                type="button"
                                onClick={() => onSelectJourney(lead)}
                                className="px-2 py-1 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                title="View Full Lead Journey"
                              >
                                <Eye className="h-3 w-3" /> Journey
                              </button>
                            </div>
                          </td>
                        </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Popup Pagination Footer */}
            <div className="flex-shrink-0 px-4 py-2.5 bg-white border-t border-slate-200 flex items-center justify-between gap-2 text-xs">
              <span className="text-slate-500 font-medium">
                Showing <strong>{filteredPopupLeads.length}</strong> records on page {popupPage}
              </span>
              <div className="flex items-center gap-1.5">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={effectivePopupLoading || popupPage <= 1}
                  onClick={() => handlePopupPageChange(Math.max(1, popupPage - 1))}
                  className="h-7 px-2.5 text-xs font-semibold"
                >
                  <ChevronLeft className="h-3.5 w-3.5 mr-0.5" /> Prev
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={effectivePopupLoading || popupPage >= effectivePopupTotalPages}
                  onClick={() => handlePopupPageChange(Math.min(effectivePopupTotalPages, popupPage + 1))}
                  className="h-7 px-2.5 text-xs font-semibold"
                >
                  Next <ChevronRight className="h-3.5 w-3.5 ml-0.5" />
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </>
  )
}
