"use client"

import type React from "react"

import { useAuth } from "@/hooks/use-auth"
import { useNotifications } from "@/contexts/notification-context"
import { useLeads } from "@/hooks/use-leads"
import { Button } from "@/components/ui/button"
import {
  LayoutDashboard,
  Users,
  Phone,
  PhoneCall,
  FileText,
  BarChart3,
  Settings,
  LogOut,
  Menu,
  X,
  UserCog,
  UserCheck,
  Activity,
  ChevronDown,
  ChevronRight,
  Calendar,
  AlertTriangle,
  Stethoscope,
  User,
  Database,
  TrendingUp,
  Facebook,
  Search,
  Globe,
  Instagram,
  MessageCircle,
  Mail,
  CalendarDays,
  Target,
  LineChart,
  PieChart,
  MousePointer,
  Eye,
  Share2,
  Filter,
  ShapesIcon as SalesIcon,
  Home,
  Facebook as FacebookIcon,
  IndianRupee,
  Shuffle,
  Building2,
  ExternalLink,
  LayoutGrid,
  Bell,
  RefreshCcw,
  List,
  Receipt,
  Info,
  StickyNote,
  Sparkles,
  Cpu,
  Upload,
  Star,
  PlusCircle,
  Moon,
  Sun,
  Clock,
  Clock3,
  MessageSquare,
  Bot,
  Map,
  Ticket,
  ClipboardCheck,
} from "lucide-react"
import { useState, useEffect, useRef } from "react"
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"


interface DashboardLayoutProps {
  children: React.ReactNode
}

interface Notification {
  id: string
  type: "system" | "lead" | "update"
  title: string
  body: string
  time: string
  link?: string
  read: boolean
  notifId?: string | null
}

export function DashboardLayout({ children }: DashboardLayoutProps) {
  const { user, logout: authLogout, hasPermission, refreshPermissions } = useAuth()
  const { clearLeadsCache, refreshLeads } = useLeads()
  const router = useRouter()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [fmsExpanded, setFmsExpanded] = useState(false)
  const [employeeExpanded, setEmployeeExpanded] = useState(false)
  const [marketingExpanded, setMarketingExpanded] = useState(false)
  const [isEmailMarketingOpen, setIsEmailMarketingOpen] = useState(false)
  const [isGuestExperienceOpen, setIsGuestExperienceOpen] = useState(false)
  const [doctorConsultationExpanded, setDoctorConsultationExpanded] = useState(false)
  const [salesExpanded, setSalesExpanded] = useState(false)
  const [portalHubExpanded, setPortalHubExpanded] = useState(false)
  const [voiceCallExpanded, setVoiceCallExpanded] = useState(false)
  const [dialShreeExpanded, setDialShreeExpanded] = useState(false)
  const [kapplNewOrderExpanded, setKapplNewOrderExpanded] = useState(false)
  const [crrFmsExpanded, setCrrFmsExpanded] = useState(false)
  const [leadManagementExpanded, setLeadManagementExpanded] = useState(false)
  const [clientDatabaseExpanded, setClientDatabaseExpanded] = useState(false)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [isClearingCache, setIsClearingCache] = useState(false)
  const [meetingsExpanded, setMeetingsExpanded] = useState(false)
  const [settingsExpanded, setSettingsExpanded] = useState(false)
  const [automationExpanded, setAutomationExpanded] = useState(false)
  const [searchQuery, setSearchQuery] = useState("")
  const [debouncedQuery, setDebouncedQuery] = useState("")
  const pathname = usePathname()
  const searchParams = useSearchParams()

  const [notifOpen, setNotifOpen] = useState(false)
  const notifRef = useRef<HTMLDivElement>(null)
  const {
    notifications,
    unreadCount,
    markAsRead,
    markAllAsRead,
    removeNotification,
    clearAllNotifications,
    checkForUpdates
  } = useNotifications()

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) setNotifOpen(false)
    }
    document.addEventListener("mousedown", handler)
    return () => document.removeEventListener("mousedown", handler)
  }, [])

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(searchQuery.trim()), 250)
    return () => clearTimeout(timer)
  }, [searchQuery])

  useEffect(() => {
    if (pathname.startsWith("/fms")) setFmsExpanded(true)
    if (pathname.startsWith("/employee")) setEmployeeExpanded(true)
    if (pathname.startsWith("/marketing") || pathname === "/google-adword-reports") setMarketingExpanded(true)
    if (pathname.startsWith("/doctor-consultation")) setDoctorConsultationExpanded(true)
    if (pathname.startsWith("/sales") || pathname.startsWith("/sales-calling")) setSalesExpanded(true)
    if (pathname.startsWith("/voicecall") && pathname !== "/voicecall/kserve-lead-lost") setVoiceCallExpanded(true)
    if ((pathname.startsWith("/dialShree") || pathname.startsWith("/dialshree")) && pathname !== "/dialShree/lead-lost") setDialShreeExpanded(true)
    if (pathname.startsWith("/meetings")) setMeetingsExpanded(true)
    if (pathname.startsWith("/new-order-fms")) setKapplNewOrderExpanded(true)
    if (pathname.startsWith("/crr-fms") || pathname.startsWith("/ktahv-crr-process-report-alert")) setCrrFmsExpanded(true)
    if (
      pathname.startsWith("/leads") ||
      pathname.startsWith("/morning-lead-allocation") ||
      pathname.startsWith("/lead-search") ||
      pathname.startsWith("/good-lead-leakage") ||
      pathname === "/voicecall/kserve-lead-lost" ||
      pathname === "/dialShree/lead-lost" ||
      pathname.startsWith("/lead-lost-monitor")
    ) {
      setLeadManagementExpanded(true)
    }
    if (pathname.startsWith("/client-database")) {
      setClientDatabaseExpanded(true)
    }
    if (pathname.startsWith("/settings")) {
      setSettingsExpanded(true)
      setAutomationExpanded(true)
    }
  }, [pathname])

  const handleLogout = async () => { await authLogout(); router.push("/") }

  const handleRefresh = async () => {
    setIsRefreshing(true)
    await new Promise((resolve) => setTimeout(resolve, 1000))
    setIsRefreshing(false)
    window.location.reload()
  }

  const handleClearCache = async () => {
    setIsClearingCache(true)
    try {
      await clearLeadsCache()
      await refreshLeads({ force: true, silent: true })
      if (refreshPermissions) {
        await refreshPermissions()
      }
    } catch (error) {
      console.error("Clear Cache failed:", error)
    } finally {
      setIsClearingCache(false)
    }
  }

  const getUserInitials = (name: string) =>
    name.split(" ").map((word) => word.charAt(0)).join("").toUpperCase().slice(0, 2)

  const isSuperAdmin = Boolean(
    user?.role === "super_admin" ||
    String(user?.role || "").trim().toLowerCase() === "super_admin" ||
    String(user?.role || "").trim().toLowerCase() === "super admin"
  )

  const navigation = [
    { name: "Dashboard", href: "/dashboard", icon: LayoutDashboard, permission: "dashboard.view" },
    { name: "Trigger Management", href: "/settings/automation/trigger-management", icon: Activity, superAdminOnly: true },
    { name: "Settings", icon: Settings, superAdminOnly: true },
    { name: "User Management", href: "/users", icon: UserCog, superAdminOnly: true },
    { name: "Marketing Reports", icon: TrendingUp, permission: "marketing.view" },
    { name: "AI Chat Reports", href: "/ai-chat-reports", icon: Bot, permission: "marketing.view" },
    { name: "Email Marketing", icon: Mail, permission: "email_marketing.view" },
    { name: "Guest Experience", icon: Star, permission: "guest_experience.view" },
    { name: "Doctor Consultation", icon: Stethoscope, permission: "doctor.consultation.view" },
    { name: "Riya Sharma", href: "/riya-sharma", icon: LayoutGrid, permission: "riya_sharma.view" },
    { name: "FMS Systems", icon: FileText, permission: "fms.view" },
    { name: "Calls Report", href: "/calls/reports", icon: PhoneCall, permission: "calls_report.view" },
    { name: "Sales Call Audit", href: "/sales-call-audit", icon: UserCheck, permission: "sales_call_audit.view" },
    { name: "Sales Reports", icon: IndianRupee, permission: "sales_report.view" },
    { name: "Lead Management", icon: Users, permission: "leads.view" },
    { name: "Client Database", icon: Database, permission: "client_database.view" },
    { name: "AI Deal Assistant", href: "/deal-assistant", icon: Sparkles, permission: "deal_assistant.view" },
    // { name: "K-Serve Billing Auditor", href: "/ksereve-billing-auditer", icon: FileText, permission: "bill_fms.view" },
    { name: "AI Voice Lead Qual.", icon: Phone, permission: "ai_voice_menu.view" },
    { name: "DialShree Lead Qual.", icon: PhoneCall, permission: "dialshree_menu.view" },
    { name: "KTAHV Accounts Tracker", href: "/accounts-tracker", icon: Receipt, permission: "accounts_tracker.view" },
    { name: "Partner Onboarding System", href: "/partners", icon: Building2, permission: "partners.view" },
    { name: "KAPPL New Order", icon: FileText, permission: "new-order-fms.view" },
    { name: "MR FMS", href: "/MR-FMS", icon: FileText, permission: "mr-fms.view" },
    { name: "KTAHV CRR FMS", icon: FileText, permission: "crr_fms.view" },
    // { name: "KTAHV BOOKING FORM", href: "/fms/bookings/ktahv", icon: FileText, permission: "ktahv_booking_form.view", target: "_blank" },
    { name: "Unified Portal Hub", icon: LayoutGrid, permission: "portal_hub.view" },
    { name: "Meetings", href: "/meetings", icon: StickyNote, permission: "meetings.view" },
    { name: "FMS Pending Bottleneck Tracker", href: "/fms/pending-tasks", icon: FileText, permission: "task_fms.view" },
    { name: "Cold Enquiry Reverification", href: "/fms/enquiry-reverification", icon: FileText, permission: "cold_enquiry_reverification.view" },
  ]
  const clientDatabaseSubMenu = [
    { name: "Client Database", href: "/client-database", icon: Database, permission: "client_database.view" },
    { name: "Client Database Upload", href: "/client-database/upload", icon: Upload, permission: "client_database_upload.view" },
  ]
  const leadManagementSubMenu = [
    { name: "Leads Assignment", href: "/leads/assign", icon: Shuffle, permission: "leads.assign" },
    { name: "Morning Lead Allocation", href: "/morning-lead-allocation", icon: Clock3, permission: "leads.view" },
    { name: "Lead Lifecycle & Journey Dashboard", href: "/lead-search", icon: Search, permission: "lead_search.view" },
    { name: "Good Lead Leakage", href: "/good-lead-leakage", icon: Search, permission: "good_lead_leakage.view" },
    { name: "K-Serve Lead Lost", href: "/voicecall/kserve-lead-lost", icon: PhoneCall, permission: "voicecall_kserve_lead_lost.view" },
    { name: "DialShree Lead Lost", href: "/dialShree/lead-lost", icon: PhoneCall, permission: "dialshree_lead_lost.view" },
    { name: "Lead Lost Monitor", href: "/lead-lost-monitor", icon: AlertTriangle, permission: "lead_lost_monitor.view" },
  ]
  const kapplNewOrderSubMenu = [
    { name: "New Order FMS", href: "/new-order-fms", icon: FileText, permission: "new-order-fms.view" },
    { name: "Primary Order Form", href: "/new-order-fms/primary-order-form", icon: FileText, permission: "primary_order_form.view" },
  ]
  const crrFmsSubMenu = [
    { name: "KTAHV CRR Calling FMS", href: "/crr-fms", icon: FileText, permission: "crr_fms.view" },
    { name: "KTAHV CRR Process Report Alert", href: "/ktahv-crr-process-report-alert", icon: AlertTriangle, permission: "crr_report_alert.view" },
  ]

  
  const emailMarketingSubMenu = [
    { name: "Overview", href: "/email-marketing/overview", icon: Mail, permission: "email_marketing.view" },
    { name: "Template Intake", href: "/email-marketing/intake", icon: FileText, permission: "email_marketing.view" },
    { name: "Review & Private Tests", href: "/email-marketing/review", icon: FileText, permission: "email_marketing.view" },
    { name: "Automation & Schedule", href: "/email-marketing/automation", icon: Mail, permission: "email_marketing.view" },
    { name: "Sending Connections", href: "/email-marketing/connections", icon: Settings, permission: "email_marketing.view" },
    { name: "Reports & Insights", href: "/email-marketing/reports", icon: FileText, permission: "email_marketing.view" },
    { name: "Email Templates Library", href: "/email-marketing/templates", icon: FileText, permission: "email_marketing.view" },
    { name: "Email Campaigns", href: "/email-marketing/campaigns", icon: Mail, permission: "email_marketing.view" },
    { name: "Create Campaign", href: "/email-marketing/campaigns/create", icon: PlusCircle, permission: "email_marketing.view" },
    { name: "AI Email Generator", href: "/email-marketing/generator", icon: PlusCircle, permission: "email_marketing.view" },
    { name: "Auto Scheduler (2/Mo)", href: "/email-marketing/scheduler", icon: Mail, permission: "email_marketing.view" },
    { name: "Email Configuration", href: "/admin/email-configuration", icon: Settings, permission: "email_marketing.view" },
  ]
  const guestExperienceSubMenu = [
    { name: "Guest Experience (Dark)", href: "/guest-experience", icon: Moon, permission: "guest_experience.view" },
    { name: "Guest Experience (Light)", href: "/guest-experience-light", icon: Sun, permission: "guest_experience.view" },
    { name: "Kiosk Setup (Config)", href: "/guest-experience/config", icon: Settings, permission: "guest_experience.view" },
    { name: "Guest Feedback", href: "/guest-experience/feedback", icon: MessageSquare, permission: "guest_experience.view" },
    { name: "Guest Explore", href: "/guest-experience/explore", icon: Map, permission: "guest_experience.view" },
    { name: "Arrival Companion (Wireframe)", href: "/arrival-wireframe.html", icon: ExternalLink, permission: "guest_experience.view" },
  ]

  const marketingSubMenu = [
    { name: "Marketing Daily Report", href: "/marketing-daily-report", icon: Search, permission: "marketing_daily_report.view", description: "Marketing daily report" },
    { name: "AI Chat Reports", href: "/ai-chat-reports", icon: Bot, permission: "marketing.view", description: "Consolidated SQL chat, enquiry & conversion report across all 5 AI bots" },
    { name: "Google PPC Reports", href: "/marketing/google-ppc", icon: Search, description: "Google PPC ads reports", permission: "marketing_google_report.view" },
    { name: "Facebook PPC Reports", href: "/marketing/facebook-ppc", icon: Search, description: "Facebook PPC ads reports", permission: "marketing_facebook_report.view" },
    { name: "Google Adword Reports", href: "/google-adword-reports", icon: Search, description: "Google Ads campaign expense data", permission: "google_adword_report.view" },
    { name: "Marketing Funnel", href: "/marketing-funnel", icon: Search, description: "Marketing Funnel", permission: "marketing_funnel.view" },
  ]

  const isMarketingItemVisible = (item: (typeof marketingSubMenu)[number]) => {
    if (item.href === "/ai-chat-reports") {
      return (
        isSuperAdmin ||
        user?.permissions?.includes("all") ||
        user?.role === "admin" ||
        hasPermission("marketing.view") ||
        hasPermission("marketing_daily_report.view") ||
        hasPermission("riya_sharma.view") ||
        hasPermission("sales_report.view")
      )
    }
    if ("superAdminOnly" in item && item.superAdminOnly) return isSuperAdmin
    if ("permission" in item && typeof item.permission === "string") return hasPermission(item.permission)
    return true
  }

  const fmsSubMenu = [
    { name: "KTAHV Booking FMS", href: "/fms/bookings/team", icon: Users, permission: "team.view", description: "KTAHV booking management" },
    { name: "KTAHV Operations Report", href: "/fms/bookings/team/operations-report", icon: BarChart3, permission: "ktahv_opration_report.view", description: "Live occupancy, room board, arrivals, departures & revenue report" },
    { name: "Weekly Booking Audit", href: "/fms/bookings/team/weekly-audit", icon: ClipboardCheck, permission: "team.view", description: "Weekly invoice discrepancies, cancellation reasons & approval HTs" },
    { name: "Villa Raag Booking FMS", href: "/fms/bookings/villa-raag", icon: Home, permission: "villa_raag.view", description: "Villa Raag FMS" },
    { name: "Booking PI Review Tracker", href: "/fms/booking-pi-review-tracker", icon: Receipt, permission: "ktahv_pi_audit_tracker.view", description: "Daily PI review & accounts audit" },
    { name: "Pending Aging Tracker", href: "/fms/bookings/pending-aging", icon: Clock, permission: "team.view", description: "KTAHV pending stage aging by employee" },
  ]

  const employeeSubMenu = [
    { name: "Lead Search", href: "/employee/lead-search", icon: Users, description: "Search and manage leads" },
    { name: "Order Tracking", href: "/employee/order-tracking", icon: Activity, description: "Track order status" },
    { name: "Booking Status Check", href: "/employee/booking-status", icon: Calendar, description: "Check booking status" },
    { name: "Employee Help", href: "/employee/help", icon: Settings, description: "Employee support" },
  ]

  const doctorConsultationSubMenu = [
    { name: "Overview", href: "/doctor-consultation", icon: LayoutDashboard, description: "Consultation overview" },
    { name: "Consultation Report", href: "/doctor-consultation/report", icon: FileText, description: "Doctor consultation management report" },
    { name: "Calendar", href: "/doctor-consultation/calendar", icon: Calendar, description: "Consultation calendar" },
    { name: "History", href: "/doctor-consultation/history", icon: Activity, description: "Consultation history" },
    { name: "New Prescription", href: "/doctor-consultation/prescription/new", icon: FileText, description: "Create prescription" },
  ]

  const salesReportsSubMenu = [
    { name: "Sales Report", href: "/sales/reports", icon: IndianRupee, permission: "sales_report.view", description: "Sales performance reports" },
    { name: "Daily Sales Report Alert", href: "/sales/reports/daily-alert", icon: CalendarDays, permission: "daily_sales_alert.view", description: "Daily sales report alert" },
    { name: "KTAHV Monthly Sales Report – Daily Progress", href: "/sales/reports/ktahv-daily-sales", icon: BarChart3, permission: "sales_report.view", description: "KTAHV Monthly Sales Report with daily progress (Lead, Channel, Agent & Cancellations)" },
    { name: "Sales Calling Master", href: "/sales-calling", icon: PhoneCall, permission: "sales_calling.view", description: "Sales calling master" },
  ]

  const isSalesItemVisible = (item: (typeof salesReportsSubMenu)[number]) => {
    if ("superAdminOnly" in item && item.superAdminOnly) return isSuperAdmin
    if ("permission" in item && typeof item.permission === "string") return hasPermission(item.permission)
    return true
  }

  const portalHubSubMenu = [
    { name: "🎯 Sales Target Portal", description: "KAPPL & KTAHV", url: "https://script.google.com/macros/s/AKfycbxivpk2sKXvyzQBUQKLpJNiijjpYebjJETZn9W1yd3sa5WFvlHjik8c9JkrkC0XX399/exec", permission: "sales_target_portal.view" },
    { name: "📞 Call Recording Tracker", description: "Call recordings management", url: "https://www.kairali.ai/Google/callmanagement/", permission: "call_recording_portal.view" },
    { name: "🩺 Doctor Portal", description: "Doctor consultation CMS", url: "https://www.kairali.ai/Google/doctor_consulatation/doctor.html", permission: "doctor_portal.view" },
    // { name: "🤝 Add New Partner Contact", description: "Partner contact onboarding", url: "https://script.google.com/a/macros/kairali.com/s/AKfycbydtBk2cLDEHoYAA3IOWys3svtc-QWzQbHdRSG5WnTYi8wVRVk36mW2LHxkhveBK0HReQ/exec", permission: "partner_onboard_form.view" },
    { name: "🤝 Add New Partner Contact", description: "Partner contact onboarding", url: "https://script.google.com/macros/s/AKfycbzZx7Qb7mO4FhIkIMcILVsYk1DNsLM7ncmtpzqxBokcpX0_sbd6WeL8CFy82SlqDtdQAw/exec", permission: "partner_onboard_form.view" },
    { name: "📥 Media Download Centre", description: "Kairali media assets", url: "https://www.kairali.com/media-assets.html", permission: "portal_hub.view" },
    { name: "📋 Kairali Audit Platform", description: "Audit & compliance platform", url: "https://kaudit-platform.vercel.app/", permission: "portal_hub.view" },
  ]
  // const meetingsSubMenu = [
  //   { name: "View Meetings", href: "/meetings", icon: StickyNote, description: "View all meetings" },
  //   { name: "Record Meeting", href: "/meetings/record", icon: Phone, description: "Record new meeting" },
  //   { name: "Tasks", href: "/meetings/tasks", icon: List, description: "View meeting tasks" },
  // ]
  const hasNewOrderFmsPermission = () => {
    if (isSuperAdmin || user?.permissions?.includes("all") || user?.role === "admin") return true
    return (
      hasPermission("new-order-fms.view") ||
      hasPermission("new-order-fms.viewSelf") ||
      hasPermission("new-order-fms.viewAll") ||
      hasPermission("new-order-fms.edit") ||
      hasPermission("new-order-fms") ||
      hasPermission("new_order_fms.view") ||
      hasPermission("new_order_fms.viewSelf") ||
      hasPermission("new_order_fms.viewAll") ||
      hasPermission("new_order_fms.edit") ||
      hasPermission("new_order_fms")
    )
  }

  const hasPrimaryOrderFormPermission = () => {
    if (isSuperAdmin || user?.permissions?.includes("all") || user?.role === "admin") return true
    return (
      hasPermission("primary_order_form.view") ||
      hasPermission("primary_order_form.viewSelf") ||
      hasPermission("primary_order_form.viewAll") ||
      hasPermission("primary_order_form.edit") ||
      hasPermission("primary_order_form") ||
      hasPermission("primary-order-form.view") ||
      hasPermission("primary-order-form.viewSelf") ||
      hasPermission("primary-order-form.viewAll") ||
      hasPermission("primary-order-form.edit") ||
      hasPermission("primary-order-form")
    )
  }

  // Unchanged from before this menu was grouped with the report alert page:
  // visibility is gated by exactly `crr_fms.view`, same as when this was a
  // flat top-level nav item — do not widen this to other crr_fms.* variants.
  const hasCrrFmsPermission = () => hasPermission("crr_fms.view")

  const hasCrrReportAlertPermission = () => {
    if (isSuperAdmin || user?.permissions?.includes("all") || user?.role === "admin") return true
    return (
      hasPermission("crr_report_alert.view") ||
      hasPermission("crr_report_alert.viewSelf") ||
      hasPermission("crr_report_alert.viewAll") ||
      hasPermission("crr_report_alert.edit") ||
      hasPermission("crr_report_alert")
    )
  }

  const hasLeadsAssignPermission = () => {
    if (isSuperAdmin || user?.permissions?.includes("all") || user?.role === "admin") return true
    return (
      hasPermission("leads.assign") ||
      hasPermission("leads.view") ||
      hasPermission("leads") ||
      hasPermission("leads_assignment.view")
    )
  }

  const hasLeadSearchPermission = () => {
    if (isSuperAdmin || user?.permissions?.includes("all") || user?.role === "admin") return true
    return (
      hasPermission("lead_search.view") ||
      hasPermission("lead_search.viewSelf") ||
      hasPermission("lead_search.viewAll") ||
      hasPermission("lead_search.edit") ||
      hasPermission("lead_search") ||
      hasPermission("leads.view")
    )
  }

  const hasClientDatabasePermission = () => {
    if (isSuperAdmin || user?.permissions?.includes("all") || user?.role === "admin") return true
    return (
      hasPermission("client_database.view") ||
      hasPermission("client_database.viewSelf") ||
      hasPermission("client_database.viewAll") ||
      hasPermission("client_database.edit") ||
      hasPermission("client_database")
    )
  }

  const hasClientDatabaseUploadPermission = () => {
    if (isSuperAdmin || user?.permissions?.includes("all") || user?.role === "admin") return true
    return (
      hasPermission("client_database_upload.view") ||
      hasPermission("client_database_upload.viewSelf") ||
      hasPermission("client_database_upload.viewAll") ||
      hasPermission("client_database_upload.edit") ||
      hasPermission("client_database_upload") ||
      hasPermission("client_database.edit") ||
      hasPermission("client_database.viewAll")
    )
  }

  const hasGoodLeadLeakagePermission = () => {
    if (isSuperAdmin || user?.permissions?.includes("all") || user?.role === "admin") return true
    return (
      hasPermission("good_lead_leakage.view") ||
      hasPermission("marketing.view") ||
      hasPermission("leads.view") ||
      hasPermission("good_lead_leakage")
    )
  }

  const hasKserveLeadLostPermission = () => {
    if (isSuperAdmin || user?.permissions?.includes("all") || user?.role === "admin") return true
    return (
      hasPermission("voicecall_kserve_lead_lost.view") ||
      hasPermission("voicecall_kserve_lead_lost.viewSelf") ||
      hasPermission("voicecall_kserve_lead_lost.viewAll") ||
      hasPermission("voicecall_kserve_lead_lost.edit") ||
      hasPermission("voicecall_kserve_lead_lost") ||
      hasPermission("kserve_lead_lost.view") ||
      hasPermission("ai_voice_menu.view")
    )
  }

  const hasDialShreeLeadLostPermission = () =>
    isSuperAdmin || Boolean(user?.permissions?.includes("dialshree_lead_lost.view"))

  // Managed by the lead_lost_monitor column (Users → Lead Lost Monitor → View).
  const hasLeadLostMonitorPermission = () =>
    isSuperAdmin || Boolean(user?.permissions?.includes("all")) ||
    hasPermission("lead_lost_monitor.view")

  const hasLeadManagementPermission = () => {
    return (
      hasLeadsAssignPermission() ||
      hasLeadSearchPermission() ||
      hasGoodLeadLeakagePermission() ||
      hasKserveLeadLostPermission() ||
      hasDialShreeLeadLostPermission() ||
      hasLeadLostMonitorPermission()
    )
  }

  const hasAiChatReportsPermission = () => {
    if (isSuperAdmin || user?.permissions?.includes("all") || user?.role === "admin") return true
    return (
      hasPermission("marketing.view") ||
      hasPermission("marketing_daily_report.view") ||
      hasPermission("riya_sharma.view") ||
      hasPermission("sales_report.view") ||
      hasPermission("leads.view")
    )
  }

  const filteredNavigation = navigation.filter((item: any) => {
    if (item.superAdminOnly) {
      return isSuperAdmin
    }
    if (item.name === "AI Chat Reports") {
      return hasAiChatReportsPermission()
    }
    if (item.name === "Sales Reports") {
      return isSuperAdmin || user?.permissions?.includes("all") || salesReportsSubMenu.some(isSalesItemVisible)
    }
    if (item.name === "KAPPL New Order") {
      return hasNewOrderFmsPermission() || hasPrimaryOrderFormPermission()
    }
    if (item.name === "KTAHV CRR FMS") {
      return hasCrrFmsPermission() || hasCrrReportAlertPermission()
    }
    if (item.name === "Lead Management") {
      return hasLeadManagementPermission()
    }
    if (item.name === "Client Database") {
      return hasClientDatabasePermission() || hasClientDatabaseUploadPermission()
    }
    return user?.permissions?.includes("all") || (item.permission && hasPermission(item.permission))
  })

  const searchableItems: any[] = []
  filteredNavigation.forEach((item) => { if (item.href) searchableItems.push({ name: item.name, href: item.href, description: item.name, icon: item.icon }) })
  if (hasPermission("fms.view")) fmsSubMenu.filter((s) => {
    if ("superAdminOnly" in s && s.superAdminOnly) return isSuperAdmin
    if ("permission" in s && typeof s.permission === "string") return hasPermission(s.permission)
    return true
  }).forEach((item) => searchableItems.push({ name: item.name, href: item.href, description: item.description || item.name, icon: item.icon }))
  if (hasNewOrderFmsPermission()) {
    searchableItems.push({ name: "New Order FMS", href: "/new-order-fms", description: "New Order FMS", icon: FileText })
  }
  if (hasPrimaryOrderFormPermission()) {
    searchableItems.push({ name: "Primary Order Form", href: "/new-order-fms/primary-order-form", description: "Primary Order Form", icon: FileText })
  }
  if (hasCrrFmsPermission()) {
    searchableItems.push({ name: "KTAHV CRR Calling FMS", href: "/crr-fms", description: "KTAHV CRR Calling FMS", icon: FileText })
  }
  if (hasCrrReportAlertPermission()) {
    searchableItems.push({ name: "KTAHV CRR Process Report Alert", href: "/ktahv-crr-process-report-alert", description: "KTAHV CRR Process Report Alert", icon: AlertTriangle })
  }
  if (hasPermission("marketing.view") || isSuperAdmin) marketingSubMenu.filter(isMarketingItemVisible).forEach((item) => searchableItems.push({ name: item.name, href: item.href, description: item.description || item.name, icon: item.icon }))
  if (hasPermission("email_marketing.view") || isSuperAdmin) emailMarketingSubMenu.forEach((item: any) => searchableItems.push({ name: item.name, href: item.href, description: item.description || item.name, icon: item.icon }))
  if (hasPermission("guest_experience.view") || isSuperAdmin) guestExperienceSubMenu.forEach((item: any) => searchableItems.push({ name: item.name, href: item.href, description: item.description || item.name, icon: item.icon }))
  if (hasPermission("employee.tools")) employeeSubMenu.forEach((item) => searchableItems.push({ name: item.name, href: item.href, description: item.description || item.name, icon: item.icon }))
  if (hasPermission("doctor.consultation.view")) doctorConsultationSubMenu.forEach((item) => searchableItems.push({ name: item.name, href: item.href, description: item.description || item.name, icon: item.icon }))
  if (isSuperAdmin || user?.permissions?.includes("all") || salesReportsSubMenu.some(isSalesItemVisible)) salesReportsSubMenu.filter(isSalesItemVisible).forEach((item) => searchableItems.push({ name: item.name, href: item.href, description: item.description || item.name, icon: item.icon }))
  if (isSuperAdmin) {
    searchableItems.push({ name: "Automation Settings", href: "/settings/automation", description: "Automation settings and modules hub", icon: Cpu })
    searchableItems.push({ name: "Email Triggers", href: "/settings/automation/email-triggers", description: "Scheduled email trigger configuration", icon: Mail })
    searchableItems.push({ name: "WhatsApp Triggers", href: "/settings/automation/whatsapp", description: "WhatsApp report image trigger configuration", icon: Mail })
    searchableItems.push({ name: "Helpdesk Triggers", href: "/settings/automation/helpdesk", description: "Google Form helpdesk integration", icon: Ticket })
  }
  if (hasLeadManagementPermission()) {
    if (hasLeadsAssignPermission()) searchableItems.push({ name: "Leads Assignment", href: "/leads/assign", description: "Leads Assignment", icon: Shuffle })
    if (hasLeadsAssignPermission()) searchableItems.push({ name: "Morning Lead Allocation", href: "/morning-lead-allocation", description: "Daily pending AppSheet allocation", icon: Clock3 })
    if (hasLeadSearchPermission()) searchableItems.push({ name: "Lead Lifecycle & Journey Dashboard", href: "/lead-search", description: "Lead Lifecycle & Journey Dashboard", icon: Search })
    if (hasGoodLeadLeakagePermission()) searchableItems.push({ name: "Good Lead Leakage", href: "/good-lead-leakage", description: "Good lead leakage report", icon: Search })
    if (hasKserveLeadLostPermission()) searchableItems.push({ name: "K-Serve Lead Lost", href: "/voicecall/kserve-lead-lost", description: "K-Serve lead lost tracker", icon: PhoneCall })
    if (hasDialShreeLeadLostPermission()) searchableItems.push({ name: "DialShree Lead Lost", href: "/dialShree/lead-lost", description: "DialShree lead lost tracker", icon: PhoneCall })
    if (hasLeadLostMonitorPermission()) searchableItems.push({ name: "Lead Lost Monitor", href: "/lead-lost-monitor", description: "Lead Lost Monitor", icon: AlertTriangle })
  }
  if (hasClientDatabasePermission() || hasClientDatabaseUploadPermission()) {
    if (hasClientDatabasePermission()) searchableItems.push({ name: "Client Database", href: "/client-database", description: "Client Database records", icon: Database })
    if (hasClientDatabaseUploadPermission()) searchableItems.push({ name: "Client Database Upload", href: "/client-database/upload", description: "Client Database Upload", icon: Upload })
  }

  const searchResults = debouncedQuery.length > 0
    ? searchableItems.filter((item) => [item.name, item.description, item.href].some((f) => f.toLowerCase().includes(debouncedQuery.toLowerCase())))
    : []

  const renderNavigationItem = (item: any, isMobile = false) => {
    if (item.name === "FMS Systems") {
      const isFmsActive = pathname.startsWith("/fms") || fmsSubMenu.some((sub) => sub.href === pathname)
      return (
        <div key={item.name}>
          <button onClick={() => setFmsExpanded(!fmsExpanded)} className={`group flex items-center w-full px-3 py-2.5 text-sm font-medium rounded-lg transition-all duration-200 ${isFmsActive ? "bg-gradient-to-r from-blue-500 to-blue-600 text-white shadow-md" : "text-gray-700 hover:bg-gradient-to-r hover:from-gray-50 hover:to-gray-100 hover:text-gray-900"}`}>
            <item.icon className={`mr-3 h-5 w-5 ${isFmsActive ? "text-white" : "text-blue-500"}`} />
            {item.name}
            {fmsExpanded ? <ChevronDown className={`ml-auto h-4 w-4 ${isFmsActive ? "text-white" : "text-gray-500"}`} /> : <ChevronRight className={`ml-auto h-4 w-4 ${isFmsActive ? "text-white" : "text-gray-500"}`} />}
          </button>
          {fmsExpanded && (
            <div className="ml-6 mt-2 space-y-1">
              {fmsSubMenu.filter((s) => {
                if ("superAdminOnly" in s && s.superAdminOnly) return isSuperAdmin
                if ("permission" in s && typeof s.permission === "string") return hasPermission(s.permission)
                return true
              }).map((subItem) => (
                <Link key={subItem.name} href={subItem.href} className={`group flex items-center px-3 py-2 text-sm font-medium rounded-lg transition-all duration-200 ${pathname === subItem.href ? "bg-gradient-to-r from-blue-50 to-blue-100 text-blue-700 border-l-4 border-blue-500 shadow-sm" : "text-gray-600 hover:bg-gradient-to-r hover:from-gray-50 hover:to-gray-100 hover:text-gray-900"}`} onClick={() => isMobile && setSidebarOpen(false)}>
                  <subItem.icon className={`mr-3 h-4 w-4 ${pathname === subItem.href ? "text-blue-600" : "text-gray-500"}`} />
                  {subItem.name}
                </Link>
              ))}
            </div>
          )}
        </div>
      )
    }


    if (item.name === "Marketing Reports") {
      const isMarketingActive = pathname.startsWith("/marketing") || marketingSubMenu.some((sub) => sub.href === pathname)
      return (
        <div key={item.name}>
          <button onClick={() => setMarketingExpanded(!marketingExpanded)} className={`group flex items-center w-full px-3 py-2.5 text-sm font-medium rounded-lg transition-all duration-200 ${isMarketingActive ? "bg-gradient-to-r from-purple-500 to-purple-600 text-white shadow-md" : "text-gray-700 hover:bg-gradient-to-r hover:from-gray-50 hover:to-gray-100 hover:text-gray-900"}`}>
            <item.icon className={`mr-3 h-5 w-5 ${isMarketingActive ? "text-white" : "text-purple-500"}`} />
            {item.name}
            {marketingExpanded ? <ChevronDown className={`ml-auto h-4 w-4 ${isMarketingActive ? "text-white" : "text-gray-500"}`} /> : <ChevronRight className={`ml-auto h-4 w-4 ${isMarketingActive ? "text-white" : "text-gray-500"}`} />}
          </button>
          {marketingExpanded && (
            <div className="ml-6 mt-2 space-y-1">
              {marketingSubMenu.filter(isMarketingItemVisible).map((subItem) => (
                <Link key={subItem.name} href={subItem.href} className={`group flex items-center px-3 py-2 text-sm font-medium rounded-lg transition-all duration-200 ${pathname === subItem.href ? "bg-gradient-to-r from-purple-50 to-purple-100 text-purple-700 border-l-4 border-purple-500 shadow-sm" : "text-gray-600 hover:bg-gradient-to-r hover:from-gray-50 hover:to-gray-100 hover:text-gray-900"}`} onClick={() => isMobile && setSidebarOpen(false)}>
                  <subItem.icon className={`mr-3 h-4 w-4 ${pathname === subItem.href ? "text-purple-600" : "text-gray-500"}`} />
                  {subItem.name}
                </Link>
              ))}
            </div>
          )}
        </div>
      )
    }

    if (item.name === "Employee Tools") {
      return (
        <div key={item.name}>
          <button onClick={() => setEmployeeExpanded(!employeeExpanded)} className={`group flex items-center w-full px-3 py-2.5 text-sm font-medium rounded-lg transition-all duration-200 ${pathname.startsWith("/employee") ? "bg-gradient-to-r from-green-500 to-green-600 text-white shadow-md" : "text-gray-700 hover:bg-gradient-to-r hover:from-gray-50 hover:to-gray-100 hover:text-gray-900"}`}>
            <item.icon className={`mr-3 h-5 w-5 ${pathname.startsWith("/employee") ? "text-white" : "text-green-500"}`} />
            {item.name}
            {employeeExpanded ? <ChevronDown className="ml-auto h-4 w-4" /> : <ChevronRight className="ml-auto h-4 w-4" />}
          </button>
          {employeeExpanded && (
            <div className="ml-6 mt-2 space-y-1">
              {employeeSubMenu.map((subItem) => (
                <Link key={subItem.name} href={subItem.href} className={`group flex items-center px-3 py-2 text-sm font-medium rounded-lg transition-all duration-200 ${pathname === subItem.href ? "bg-gradient-to-r from-green-50 to-green-100 text-green-700 border-l-4 border-green-500 shadow-sm" : "text-gray-600 hover:bg-gradient-to-r hover:from-gray-50 hover:to-gray-100 hover:text-gray-900"}`} onClick={() => isMobile && setSidebarOpen(false)}>
                  <subItem.icon className={`mr-3 h-4 w-4 ${pathname === subItem.href ? "text-green-600" : "text-gray-500"}`} />
                  {subItem.name}
                </Link>
              ))}
            </div>
          )}
        </div>
      )
    }

    if (item.name === "Doctor Consultation") {
      return (
        <div key={item.name}>
          <button onClick={() => setDoctorConsultationExpanded(!doctorConsultationExpanded)} className={`group flex items-center w-full px-3 py-2.5 text-sm font-medium rounded-lg transition-all duration-200 ${pathname.startsWith("/doctor-consultation") ? "bg-gradient-to-r from-teal-500 to-teal-600 text-white shadow-md" : "text-gray-700 hover:bg-gradient-to-r hover:from-gray-50 hover:to-gray-100 hover:text-gray-900"}`}>
            <item.icon className={`mr-3 h-5 w-5 ${pathname.startsWith("/doctor-consultation") ? "text-white" : "text-teal-500"}`} />
            {item.name}
            {doctorConsultationExpanded ? <ChevronDown className="ml-auto h-4 w-4" /> : <ChevronRight className="ml-auto h-4 w-4" />}
          </button>
          {doctorConsultationExpanded && (
            <div className="ml-6 mt-2 space-y-1">
              {doctorConsultationSubMenu.map((subItem) => (
                <Link key={subItem.name} href={subItem.href} className={`group flex items-center px-3 py-2 text-sm font-medium rounded-lg transition-all duration-200 ${pathname === subItem.href ? "bg-gradient-to-r from-teal-50 to-teal-100 text-teal-700 border-l-4 border-teal-500 shadow-sm" : "text-gray-600 hover:bg-gradient-to-r hover:from-gray-50 hover:to-gray-100 hover:text-gray-900"}`} onClick={() => isMobile && setSidebarOpen(false)}>
                  <subItem.icon className={`mr-3 h-4 w-4 ${pathname === subItem.href ? "text-teal-600" : "text-gray-500"}`} />
                  {subItem.name}
                </Link>
              ))}
            </div>
          )}
        </div>
      )
    }

    if (item.name === "Sales Reports") {
      const visibleSubMenu = salesReportsSubMenu.filter(isSalesItemVisible)
      if (visibleSubMenu.length === 0) return null
      const isSalesActive = visibleSubMenu.some((sub) => pathname === sub.href || (sub.href !== "/" && pathname.startsWith(sub.href)))
      return (
        <div key={item.name}>
          <button onClick={() => setSalesExpanded(!salesExpanded)} className={`group flex items-center w-full px-3 py-2.5 text-sm font-medium rounded-lg transition-all duration-200 ${isSalesActive ? "bg-gradient-to-r from-orange-500 to-orange-600 text-white shadow-md" : "text-gray-700 hover:bg-gradient-to-r hover:from-gray-50 hover:to-gray-100 hover:text-gray-900"}`}>
            <item.icon className={`mr-3 h-5 w-5 ${isSalesActive ? "text-white" : "text-orange-500"}`} />
            {item.name}
            {salesExpanded ? <ChevronDown className={`ml-auto h-4 w-4 ${isSalesActive ? "text-white" : "text-gray-500"}`} /> : <ChevronRight className={`ml-auto h-4 w-4 ${isSalesActive ? "text-white" : "text-gray-500"}`} />}
          </button>
          {salesExpanded && (
            <div className="ml-6 mt-2 space-y-1">
              {visibleSubMenu.map((subItem) => (
                <Link key={subItem.name} href={subItem.href} className={`group flex items-center px-3 py-2 text-sm font-medium rounded-lg transition-all duration-200 ${pathname === subItem.href ? "bg-gradient-to-r from-orange-50 to-orange-100 text-orange-700 border-l-4 border-orange-500 shadow-sm" : "text-gray-600 hover:bg-gradient-to-r hover:from-gray-50 hover:to-gray-100 hover:text-gray-900"}`} onClick={() => isMobile && setSidebarOpen(false)}>
                  <subItem.icon className={`mr-3 h-4 w-4 ${pathname === subItem.href ? "text-orange-600" : "text-gray-500"}`} />
                  {subItem.name}
                </Link>
              ))}
            </div>
          )}
        </div>
      )
    }

    if (item.name === "Lead Management") {
      const isLeadsAssignRoute = pathname.startsWith("/leads/assign")
      const isMorningAllocationRoute = pathname.startsWith("/morning-lead-allocation")
      const isLeadSearchRoute = pathname.startsWith("/lead-search")
      const isGoodLeadLeakageRoute = pathname.startsWith("/good-lead-leakage")
      const isKserveLeadLostRoute = pathname === "/voicecall/kserve-lead-lost"
      const isDialShreeLeadLostRoute = pathname === "/dialShree/lead-lost"
      const isLeadLostMonitorRoute = pathname.startsWith("/lead-lost-monitor")
      const isActive = (hasLeadsAssignPermission() && isLeadsAssignRoute) ||
                       (hasLeadsAssignPermission() && isMorningAllocationRoute) ||
                       (hasLeadSearchPermission() && isLeadSearchRoute) ||
                       (hasGoodLeadLeakagePermission() && isGoodLeadLeakageRoute) ||
                       (hasKserveLeadLostPermission() && isKserveLeadLostRoute) ||
                       (hasDialShreeLeadLostPermission() && isDialShreeLeadLostRoute) ||
                       (hasLeadLostMonitorPermission() && isLeadLostMonitorRoute)

      const visibleSubMenu = leadManagementSubMenu.filter((subItem) => {
        if (subItem.href === "/leads/assign") return hasLeadsAssignPermission()
        if (subItem.href === "/morning-lead-allocation") return hasLeadsAssignPermission()
        if (subItem.href === "/lead-search") return hasLeadSearchPermission()
        if (subItem.href === "/good-lead-leakage") return hasGoodLeadLeakagePermission()
        if (subItem.href === "/voicecall/kserve-lead-lost") return hasKserveLeadLostPermission()
        if (subItem.href === "/dialShree/lead-lost") return hasDialShreeLeadLostPermission()
        if (subItem.href === "/lead-lost-monitor") return hasLeadLostMonitorPermission()
        return hasPermission(subItem.permission) || hasPermission("all")
      })
      if (visibleSubMenu.length === 0) return null

      return (
        <div key={item.name}>
          <button
            onClick={() => setLeadManagementExpanded(!leadManagementExpanded)}
            className={`group flex items-center w-full px-3 py-2.5 text-sm font-medium rounded-lg transition-all duration-200 ${isActive
              ? "bg-gradient-to-r from-blue-500 to-blue-600 text-white shadow-md"
              : "text-gray-700 hover:bg-gradient-to-r hover:from-gray-50 hover:to-gray-100 hover:text-gray-900"
              }`}
          >
            <item.icon className={`mr-3 h-5 w-5 ${isActive ? "text-white" : "text-blue-500"}`} />
            {item.name}
            {leadManagementExpanded ? (
              <ChevronDown className={`ml-auto h-4 w-4 ${isActive ? "text-white" : "text-gray-500"}`} />
            ) : (
              <ChevronRight className={`ml-auto h-4 w-4 ${isActive ? "text-white" : "text-gray-500"}`} />
            )}
          </button>
          {leadManagementExpanded && (
            <div className="ml-6 mt-2 space-y-1">
              {visibleSubMenu.map((subItem) => (
                <Link
                  key={subItem.name}
                  href={subItem.href}
                  className={`group flex items-center px-3 py-2 text-sm font-medium rounded-lg transition-all duration-200 ${pathname === subItem.href
                    ? "bg-gradient-to-r from-blue-50 to-blue-100 text-blue-700 border-l-4 border-blue-500 shadow-sm font-semibold"
                    : "text-gray-600 hover:bg-gradient-to-r hover:from-gray-50 hover:to-gray-100 hover:text-gray-900"
                    }`}
                  onClick={() => isMobile && setSidebarOpen(false)}
                >
                  <subItem.icon className={`mr-3 h-4 w-4 ${pathname === subItem.href ? "text-blue-600" : "text-gray-400"}`} />
                  {subItem.name}
                </Link>
              ))}
            </div>
          )}
        </div>
      )
    }

    if (item.name === "Client Database") {
      const isUploadRoute = pathname.startsWith("/client-database/upload")
      const isClientDbRoute = pathname === "/client-database" || (pathname.startsWith("/client-database") && !isUploadRoute)
      const isActive = (hasClientDatabaseUploadPermission() && isUploadRoute) ||
                       (hasClientDatabasePermission() && isClientDbRoute)

      const visibleSubMenu = clientDatabaseSubMenu.filter((subItem) => {
        if (subItem.href === "/client-database") return hasClientDatabasePermission()
        if (subItem.href === "/client-database/upload") return hasClientDatabaseUploadPermission()
        return hasPermission(subItem.permission) || hasPermission("all")
      })
      if (visibleSubMenu.length === 0) return null

      return (
        <div key={item.name}>
          <button
            onClick={() => setClientDatabaseExpanded(!clientDatabaseExpanded)}
            className={`group flex items-center w-full px-3 py-2.5 text-sm font-medium rounded-lg transition-all duration-200 ${isActive
              ? "bg-gradient-to-r from-teal-500 to-teal-600 text-white shadow-md"
              : "text-gray-700 hover:bg-gradient-to-r hover:from-gray-50 hover:to-gray-100 hover:text-gray-900"
              }`}
          >
            <item.icon className={`mr-3 h-5 w-5 ${isActive ? "text-white" : "text-teal-600"}`} />
            {item.name}
            {clientDatabaseExpanded ? (
              <ChevronDown className={`ml-auto h-4 w-4 ${isActive ? "text-white" : "text-gray-500"}`} />
            ) : (
              <ChevronRight className={`ml-auto h-4 w-4 ${isActive ? "text-white" : "text-gray-500"}`} />
            )}
          </button>
          {clientDatabaseExpanded && (
            <div className="ml-6 mt-2 space-y-1">
              {visibleSubMenu.map((subItem) => (
                <Link
                  key={subItem.name}
                  href={subItem.href}
                  className={`group flex items-center px-3 py-2 text-sm font-medium rounded-lg transition-all duration-200 ${pathname === subItem.href
                    ? "bg-gradient-to-r from-teal-50 to-teal-100 text-teal-700 border-l-4 border-teal-500 shadow-sm font-semibold"
                    : "text-gray-600 hover:bg-gradient-to-r hover:from-gray-50 hover:to-gray-100 hover:text-gray-900"
                    }`}
                  onClick={() => isMobile && setSidebarOpen(false)}
                >
                  <subItem.icon className={`mr-3 h-4 w-4 ${pathname === subItem.href ? "text-teal-600" : "text-gray-400"}`} />
                  {subItem.name}
                </Link>
              ))}
            </div>
          )}
        </div>
      )
    }

    if (item.name === "AI Voice Lead Qual.") {
      const voiceSubMenu = [
        { name: "Sent", href: "/voicecall/data/sent", icon: Phone, permission: "ai_voice_sent.view" },
        { name: "Received", href: "/voicecall/data/received", icon: Phone, permission: "ai_voice_received.view" },
        { name: "Summary Report", href: "/voicecall/summary", icon: FileText, permission: "ai_voice_summary.view" },
        { name: "Non-Qualified", href: "/voicecall/non-qualified", icon: Phone, permission: "ai_voice_non_qualified.view" },
        { name: "K-Serve Billing Auditor", href: "/ksereve-billing-auditer", icon: FileText, permission: "bill_fms.view" },
      ]
      const isActive = pathname.startsWith("/voicecall") && pathname !== "/voicecall/kserve-lead-lost"
      return (
        <div key={item.name}>
          <button
            onClick={() => setVoiceCallExpanded(!voiceCallExpanded)}
            className={`group flex items-center w-full px-3 py-2.5 text-sm font-medium rounded-lg transition-all duration-200 ${isActive
              ? "bg-gradient-to-r from-cyan-500 to-cyan-600 text-white shadow-md"
              : "text-gray-700 hover:bg-gradient-to-r hover:from-gray-50 hover:to-gray-100 hover:text-gray-900"
              }`}
          >
            <item.icon className={`mr-3 h-5 w-5 ${isActive ? "text-white" : "text-cyan-500"}`} />
            {item.name}
            {voiceCallExpanded
              ? <ChevronDown className={`ml-auto h-4 w-4 ${isActive ? "text-white" : "text-gray-500"}`} />
              : <ChevronRight className={`ml-auto h-4 w-4 ${isActive ? "text-white" : "text-gray-500"}`} />
            }
          </button>
          {voiceCallExpanded && (
            <div className="ml-6 mt-2 space-y-1">
              {voiceSubMenu
                .filter((s) => hasPermission(s.permission))
                .map((subItem) => (
                  <Link
                    key={subItem.name}
                    href={subItem.href}
                    className={`group flex items-center px-3 py-2 text-sm font-medium rounded-lg transition-all duration-200 ${pathname === subItem.href
                      ? "bg-gradient-to-r from-cyan-50 to-cyan-100 text-cyan-700 border-l-4 border-cyan-500 shadow-sm"
                      : "text-gray-600 hover:bg-gradient-to-r hover:from-gray-50 hover:to-gray-100 hover:text-gray-900"
                      }`}
                    onClick={() => isMobile && setSidebarOpen(false)}
                  >
                    <subItem.icon className={`mr-3 h-4 w-4 ${pathname === subItem.href ? "text-cyan-600" : "text-gray-500"}`} />
                    {subItem.name}
                  </Link>
                ))}
            </div>
          )}
        </div>
      )
    }

    if (item.name === "DialShree Lead Qual.") {
      const dialShreeSubMenu = [
        { name: "Summary", href: "/dialShree/summary", icon: BarChart3, permission: "dialshree_menu.view" },
        { name: "Received", href: "/dialShree/received", icon: Phone, permission: "dialshree_received.view" },
        { name: "Sent", href: "/dialShree/sent", icon: Phone, permission: "dialshree_sent.view" },
      ]
      const isActive = (pathname.startsWith("/dialShree") || pathname.startsWith("/dialshree")) && pathname !== "/dialShree/lead-lost"
      return (
        <div key={item.name}>
          <button
            onClick={() => setDialShreeExpanded(!dialShreeExpanded)}
            className={`group flex items-center w-full px-3 py-2.5 text-sm font-medium rounded-lg transition-all duration-200 ${isActive
              ? "bg-gradient-to-r from-indigo-500 to-indigo-600 text-white shadow-md"
              : "text-gray-700 hover:bg-gradient-to-r hover:from-gray-50 hover:to-gray-100 hover:text-gray-900"
              }`}
          >
            <item.icon className={`mr-3 h-5 w-5 ${isActive ? "text-white" : "text-indigo-500"}`} />
            {item.name}
            {dialShreeExpanded
              ? <ChevronDown className={`ml-auto h-4 w-4 ${isActive ? "text-white" : "text-gray-500"}`} />
              : <ChevronRight className={`ml-auto h-4 w-4 ${isActive ? "text-white" : "text-gray-500"}`} />
            }
          </button>
          {dialShreeExpanded && (
            <div className="ml-6 mt-2 space-y-1">
              {dialShreeSubMenu
                .filter((s) => hasPermission(s.permission) || hasPermission("all"))
                .map((subItem) => (
                  <Link
                    key={subItem.name}
                    href={subItem.href}
                    className={`group flex items-center px-3 py-2 text-sm font-medium rounded-lg transition-all duration-200 ${pathname === subItem.href
                      ? "bg-gradient-to-r from-indigo-50 to-indigo-100 text-indigo-700 border-l-4 border-indigo-500 shadow-sm"
                      : "text-gray-600 hover:bg-gradient-to-r hover:from-gray-50 hover:to-gray-100 hover:text-gray-900"
                      }`}
                    onClick={() => isMobile && setSidebarOpen(false)}
                  >
                    <subItem.icon className={`mr-3 h-4 w-4 ${pathname === subItem.href ? "text-indigo-600" : "text-gray-500"}`} />
                    {subItem.name}
                  </Link>
                ))}
            </div>
          )}
        </div>
      )
    }

    if (item.name === "Unified Portal Hub") {
      return (
        <div key={item.name}>
          <button onClick={() => setPortalHubExpanded(!portalHubExpanded)} className={`group flex items-center w-full px-3 py-2.5 text-sm font-medium rounded-lg transition-all duration-200 ${portalHubExpanded ? "bg-gradient-to-r from-violet-500 to-violet-600 text-white shadow-md" : "text-gray-700 hover:bg-gradient-to-r hover:from-gray-50 hover:to-gray-100 hover:text-gray-900"}`}>
            <item.icon className={`mr-3 h-5 w-5 ${portalHubExpanded ? "text-white" : "text-violet-500"}`} />
            {item.name}
            {portalHubExpanded ? <ChevronDown className={`ml-auto h-4 w-4 ${portalHubExpanded ? "text-white" : "text-gray-500"}`} /> : <ChevronRight className="ml-auto h-4 w-4 text-gray-500" />}
          </button>
          {portalHubExpanded && (
            <div className="ml-6 mt-2 space-y-1">
              {portalHubSubMenu.filter((s) => !("permission" in s) || hasPermission(s.permission)).map((subItem) => (
                <a key={subItem.name} href={subItem.url} target="_blank" rel="noopener noreferrer" className="group flex items-center px-3 py-2 text-sm font-medium rounded-lg transition-all duration-200 text-gray-600 hover:bg-gradient-to-r hover:from-violet-50 hover:to-violet-100 hover:text-violet-800" onClick={() => isMobile && setSidebarOpen(false)}>
                  <div className="flex-1 min-w-0">
                    <div className="truncate">{subItem.name}</div>
                    {subItem.description && <div className="text-xs text-gray-400 truncate">{subItem.description}</div>}
                  </div>
                  <ExternalLink className="ml-2 h-3 w-3 text-gray-400 flex-shrink-0 group-hover:text-violet-500" />
                </a>
              ))}
            </div>
          )}
        </div>
      )
    }


    if (item.name === "KAPPL New Order") {
      const isPrimaryOrderFormRoute = pathname.startsWith("/new-order-fms/primary-order-form")
      const isNewOrderFmsRoute = pathname === "/new-order-fms" || (pathname.startsWith("/new-order-fms") && !isPrimaryOrderFormRoute)
      const isActive = (hasPrimaryOrderFormPermission() && isPrimaryOrderFormRoute) ||
                       (hasNewOrderFmsPermission() && isNewOrderFmsRoute)
      const visibleSubMenu = kapplNewOrderSubMenu.filter((subItem) => {
        if (subItem.href === "/new-order-fms") return hasNewOrderFmsPermission()
        if (subItem.href === "/new-order-fms/primary-order-form") return hasPrimaryOrderFormPermission()
        return hasPermission(subItem.permission) || hasPermission("all")
      })
      if (visibleSubMenu.length === 0) return null

      return (
        <div key={item.name}>
          <button
            onClick={() => setKapplNewOrderExpanded(!kapplNewOrderExpanded)}
            className={`group flex items-center w-full px-3 py-2.5 text-sm font-medium rounded-lg transition-all duration-200 ${isActive
              ? "bg-gradient-to-r from-emerald-500 to-emerald-600 text-white shadow-md"
              : "text-gray-700 hover:bg-gradient-to-r hover:from-gray-50 hover:to-gray-100 hover:text-gray-900"
              }`}
          >
            <item.icon className={`mr-3 h-5 w-5 ${isActive ? "text-white" : "text-emerald-600"}`} />
            {item.name}
            {kapplNewOrderExpanded ? (
              <ChevronDown className={`ml-auto h-4 w-4 ${isActive ? "text-white" : "text-gray-500"}`} />
            ) : (
              <ChevronRight className={`ml-auto h-4 w-4 ${isActive ? "text-white" : "text-gray-500"}`} />
            )}
          </button>
          {kapplNewOrderExpanded && (
            <div className="ml-6 mt-2 space-y-1">
              {visibleSubMenu.map((subItem) => (
                <Link
                  key={subItem.name}
                  href={subItem.href}
                  className={`group flex items-center px-3 py-2 text-sm font-medium rounded-lg transition-all duration-200 ${pathname === subItem.href
                    ? "bg-gradient-to-r from-emerald-50 to-emerald-100 text-emerald-700 border-l-4 border-emerald-500 shadow-sm font-semibold"
                    : "text-gray-600 hover:bg-gradient-to-r hover:from-gray-50 hover:to-gray-100 hover:text-gray-900"
                    }`}
                  onClick={() => isMobile && setSidebarOpen(false)}
                >
                  <subItem.icon className={`mr-3 h-4 w-4 ${pathname === subItem.href ? "text-emerald-600" : "text-gray-400"}`} />
                  {subItem.name}
                </Link>
              ))}
            </div>
          )}
        </div>
      )
    }

    if (item.name === "KTAHV CRR FMS") {
      const isReportAlertRoute = pathname.startsWith("/ktahv-crr-process-report-alert")
      const isCrrFmsRoute = pathname === "/crr-fms" || (pathname.startsWith("/crr-fms") && !isReportAlertRoute)
      const isActive = (hasCrrReportAlertPermission() && isReportAlertRoute) ||
                       (hasCrrFmsPermission() && isCrrFmsRoute)
      const visibleSubMenu = crrFmsSubMenu.filter((subItem) => {
        if (subItem.href === "/crr-fms") return hasCrrFmsPermission()
        if (subItem.href === "/ktahv-crr-process-report-alert") return hasCrrReportAlertPermission()
        return hasPermission(subItem.permission) || hasPermission("all")
      })
      if (visibleSubMenu.length === 0) return null

      return (
        <div key={item.name}>
          <button
            onClick={() => setCrrFmsExpanded(!crrFmsExpanded)}
            className={`group flex items-center w-full px-3 py-2.5 text-sm font-medium rounded-lg transition-all duration-200 ${isActive
              ? "bg-gradient-to-r from-sky-500 to-sky-600 text-white shadow-md"
              : "text-gray-700 hover:bg-gradient-to-r hover:from-gray-50 hover:to-gray-100 hover:text-gray-900"
              }`}
          >
            <item.icon className={`mr-3 h-5 w-5 ${isActive ? "text-white" : "text-sky-600"}`} />
            {item.name}
            {crrFmsExpanded ? (
              <ChevronDown className={`ml-auto h-4 w-4 ${isActive ? "text-white" : "text-gray-500"}`} />
            ) : (
              <ChevronRight className={`ml-auto h-4 w-4 ${isActive ? "text-white" : "text-gray-500"}`} />
            )}
          </button>
          {crrFmsExpanded && (
            <div className="ml-6 mt-2 space-y-1">
              {visibleSubMenu.map((subItem) => (
                <Link
                  key={subItem.name}
                  href={subItem.href}
                  className={`group flex items-center px-3 py-2 text-sm font-medium rounded-lg transition-all duration-200 ${pathname === subItem.href
                    ? "bg-gradient-to-r from-sky-50 to-sky-100 text-sky-700 border-l-4 border-sky-500 shadow-sm font-semibold"
                    : "text-gray-600 hover:bg-gradient-to-r hover:from-gray-50 hover:to-gray-100 hover:text-gray-900"
                    }`}
                  onClick={() => isMobile && setSidebarOpen(false)}
                >
                  <subItem.icon className={`mr-3 h-4 w-4 ${pathname === subItem.href ? "text-sky-600" : "text-gray-400"}`} />
                  {subItem.name}
                </Link>
              ))}
            </div>
          )}
        </div>
      )
    }

    if (item.name === "Settings") {
      if (!isSuperAdmin) return null
      const isSettingsActive = pathname.startsWith("/settings")
      const isAutomationActive = pathname.startsWith("/settings/automation")
      const isEmailTriggersActive = pathname === "/settings/automation/email-triggers"

      return (
        <div key={item.name}>
          <button
            onClick={() => setSettingsExpanded(!settingsExpanded)}
            className={`group flex items-center w-full px-3 py-2.5 text-sm font-medium rounded-lg transition-all duration-200 ${
              isSettingsActive
                ? "bg-gradient-to-r from-slate-700 to-slate-800 text-white shadow-md"
                : "text-gray-700 hover:bg-gradient-to-r hover:from-gray-50 hover:to-gray-100 hover:text-gray-900"
            }`}
          >
            <item.icon className={`mr-3 h-5 w-5 ${isSettingsActive ? "text-white" : "text-slate-600"}`} />
            {item.name}
            {settingsExpanded ? (
              <ChevronDown className={`ml-auto h-4 w-4 ${isSettingsActive ? "text-white" : "text-gray-500"}`} />
            ) : (
              <ChevronRight className={`ml-auto h-4 w-4 ${isSettingsActive ? "text-white" : "text-gray-500"}`} />
            )}
          </button>
          {settingsExpanded && (
            <div className="ml-5 mt-2 space-y-1 pl-2 border-l-2 border-slate-200">
              {/* Automation Section */}
              <div>
                <button
                  onClick={() => setAutomationExpanded(!automationExpanded)}
                  className={`group flex items-center w-full px-2.5 py-2 text-xs font-semibold uppercase tracking-wider rounded-md transition-all duration-200 ${
                    isAutomationActive
                      ? "text-indigo-700 bg-indigo-50/70"
                      : "text-gray-600 hover:text-gray-900 hover:bg-gray-100"
                  }`}
                >
                  <Cpu className="mr-2 h-4 w-4 text-indigo-600" />
                  Automation
                  {automationExpanded ? (
                    <ChevronDown className="ml-auto h-3.5 w-3.5 text-gray-500" />
                  ) : (
                    <ChevronRight className="ml-auto h-3.5 w-3.5 text-gray-500" />
                  )}
                </button>
                {automationExpanded && (
                  <div className="ml-3 mt-1 space-y-1 pl-2 border-l border-indigo-200">
                    <Link
                      href="/settings/automation/email-triggers"
                      className={`group flex items-center px-2.5 py-1.5 text-xs font-medium rounded-md transition-all duration-200 ${
                        isEmailTriggersActive
                          ? "bg-indigo-100 text-indigo-800 font-semibold"
                          : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"
                      }`}
                      onClick={() => isMobile && setSidebarOpen(false)}
                    >
                      <Mail className="mr-2 h-3.5 w-3.5 text-indigo-600" />
                      Email Triggers
                    </Link>
                    <Link href="/settings/automation/trigger-management" className={`group flex items-center px-2.5 py-1.5 text-xs font-medium rounded-md ${pathname === '/settings/automation/trigger-management' ? 'bg-indigo-100 text-indigo-800' : 'text-gray-600 hover:bg-gray-100'}`} onClick={() => isMobile && setSidebarOpen(false)}>
                      <Activity className="mr-2 h-3.5 w-3.5 text-indigo-600" />Trigger Management
                    </Link>
                    <Link href="/settings/automation/whatsapp" className={`group flex items-center px-2.5 py-1.5 text-xs font-medium rounded-md ${pathname === '/settings/automation/whatsapp' ? 'bg-emerald-100 text-emerald-800' : 'text-gray-600 hover:bg-gray-100'}`} onClick={() => isMobile && setSidebarOpen(false)}>
                      <Mail className="mr-2 h-3.5 w-3.5 text-emerald-700" />WhatsApp Triggers
                    </Link>
                    <Link href="/settings/automation/helpdesk" className={`group flex items-center px-2.5 py-1.5 text-xs font-medium rounded-md ${pathname === '/settings/automation/helpdesk' ? 'bg-blue-100 text-blue-800' : 'text-gray-600 hover:bg-gray-100'}`} onClick={() => isMobile && setSidebarOpen(false)}>
                      <Ticket className="mr-2 h-3.5 w-3.5 text-blue-600" />Helpdesk Triggers
                    </Link>
                    <Link
                      href="/settings/automation"
                      className={`group flex items-center px-2.5 py-1.5 text-xs font-medium rounded-md transition-all duration-200 ${
                        pathname === "/settings/automation"
                          ? "bg-indigo-100 text-indigo-800 font-semibold"
                          : "text-gray-500 hover:bg-gray-100 hover:text-gray-900"
                      }`}
                      onClick={() => isMobile && setSidebarOpen(false)}
                    >
                      <LayoutGrid className="mr-2 h-3.5 w-3.5 text-slate-400" />
                      All Modules
                    </Link>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )
    }

    if (item.name === "Email Marketing") {
      const isEmailActive = pathname.startsWith("/email-marketing") || pathname.startsWith("/admin/email-configuration")
      return (
        <div key={item.name}>
          <button onClick={() => setIsEmailMarketingOpen(!isEmailMarketingOpen)} className={`group flex items-center w-full px-3 py-2.5 text-sm font-medium rounded-lg transition-all duration-200 ${isEmailActive ? "bg-gradient-to-r from-red-500 to-red-600 text-white shadow-md" : "text-gray-700 hover:bg-gradient-to-r hover:from-gray-50 hover:to-gray-100 hover:text-gray-900"}`}>
            <item.icon className={`mr-3 h-5 w-5 ${isEmailActive ? "text-white" : "text-red-500"}`} />
            {item.name}
            {isEmailMarketingOpen ? <ChevronDown className="ml-auto h-4 w-4" /> : <ChevronRight className="ml-auto h-4 w-4" />}
          </button>
          {isEmailMarketingOpen && (
            <div className="ml-6 mt-2 space-y-1">
              {emailMarketingSubMenu.map((subItem) => (
                <Link key={subItem.name} href={subItem.href} className={`group flex items-center px-3 py-2 text-sm font-medium rounded-lg transition-all duration-200 ${pathname === subItem.href ? "bg-gradient-to-r from-red-50 to-red-100 text-red-700 border-l-4 border-red-500 shadow-sm" : "text-gray-600 hover:bg-gradient-to-r hover:from-gray-50 hover:to-gray-100 hover:text-gray-900"}`} onClick={() => isMobile && setSidebarOpen(false)}>
                  <subItem.icon className={`mr-3 h-4 w-4 ${pathname === subItem.href ? "text-red-600" : "text-gray-500"}`} />
                  {subItem.name}
                </Link>
              ))}
            </div>
          )}
        </div>
      )
    }

    if (item.name === "Guest Experience") {
      const isGuestActive = pathname.startsWith("/guest-experience")
      return (
        <div key={item.name}>
          <button onClick={() => setIsGuestExperienceOpen(!isGuestExperienceOpen)} className={`group flex items-center w-full px-3 py-2.5 text-sm font-medium rounded-lg transition-all duration-200 ${isGuestActive ? "bg-gradient-to-r from-amber-500 to-amber-600 text-white shadow-md" : "text-gray-700 hover:bg-gradient-to-r hover:from-gray-50 hover:to-gray-100 hover:text-gray-900"}`}>
            <item.icon className={`mr-3 h-5 w-5 ${isGuestActive ? "text-white" : "text-amber-500"}`} />
            {item.name}
            {isGuestExperienceOpen ? <ChevronDown className="ml-auto h-4 w-4" /> : <ChevronRight className="ml-auto h-4 w-4" />}
          </button>
          {isGuestExperienceOpen && (
            <div className="ml-6 mt-2 space-y-1">
              {guestExperienceSubMenu.map((subItem) => (
                <Link key={subItem.name} href={subItem.href} className={`group flex items-center px-3 py-2 text-sm font-medium rounded-lg transition-all duration-200 ${pathname === subItem.href ? "bg-gradient-to-r from-amber-50 to-amber-100 text-amber-700 border-l-4 border-amber-500 shadow-sm" : "text-gray-600 hover:bg-gradient-to-r hover:from-gray-50 hover:to-gray-100 hover:text-gray-900"}`} onClick={() => isMobile && setSidebarOpen(false)}>
                  <subItem.icon className={`mr-3 h-4 w-4 ${pathname === subItem.href ? "text-amber-600" : "text-gray-500"}`} />
                  {subItem.name}
                </Link>
              ))}
            </div>
          )}
        </div>
      )
    }

    return (
      <Link key={item.name} href={item.href} {...(item.target ? { target: item.target } : {})} className={`group flex items-center px-3 py-2.5 text-sm font-medium rounded-lg transition-all duration-200 ${pathname === item.href ? "bg-gradient-to-r from-indigo-500 to-indigo-600 text-white shadow-md" : "text-gray-700 hover:bg-gradient-to-r hover:from-gray-50 hover:to-gray-100 hover:text-gray-900"}`} onClick={() => isMobile && setSidebarOpen(false)}>
        <item.icon className={`mr-3 h-5 w-5 ${pathname === item.href ? "text-white" : getIconColor(item.name)}`} />
        {item.name}
      </Link>
    )
  }

  const getIconColor = (itemName: string) => {
    const colorMap: { [key: string]: string } = {
      Dashboard: "text-indigo-500", "User Management": "text-orange-500", "Lead Management": "text-blue-500",
      "Lead Assignment": "text-green-500", "AI Deal Assistant": "text-violet-500", "Marketing Funnel": "text-purple-500", "Sales Conversion Report": "text-orange-500",
      "Calling Panel": "text-green-500", "Sales Report": "text-orange-500", "Calls Report": "text-green-500",
      Performance: "text-red-500", Reports: "text-purple-500", "Help Desk": "text-gray-500",
      "Sales Management": "text-orange-500", "Sales Reports": "text-orange-500", "Partner Onboarding System": "text-emerald-600",
      "KAPPL New Order": "text-emerald-600",
      "Good Lead Leakage Dashboard": "text-teal-600",
      "Marketing Daily Report": "text-purple-600",
      "Daily Sales Report Alert": "text-amber-600",
      "Doctor Consultation": "text-teal-600",
      "Booking PI Review Tracker": "text-indigo-600",
      "Doctor Consultation Report": "text-teal-600",
      "Lead Lifecycle & Journey Dashboard": "text-blue-500",
      "Client Database": "text-blue-600",
      "Client Database Upload": "text-indigo-600",
      "KServe Lead Lost": "text-rose-600",
      Settings: "text-slate-600",
      Automation: "text-indigo-600",
    }
    return colorMap[itemName] || "text-gray-500"
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Mobile sidebar */}
      <div className={`fixed inset-0 z-50 lg:hidden ${sidebarOpen ? "block" : "hidden"}`}>
        <div className="fixed inset-0 bg-gray-600 bg-opacity-75" onClick={() => setSidebarOpen(false)} />
        <div className="fixed inset-y-0 left-0 flex w-64 flex-col bg-white shadow-xl">
          <div className="flex h-16 items-center justify-between px-4 bg-gradient-to-r from-indigo-600 to-indigo-700">
            <div className="flex items-center gap-2">
              <img src="/kairali-logo-green-leaf-ayurveda.png" alt="Kairali Logo" className="w-10 h-10 p-1 bg-white rounded-full shadow" />
              <h1 className="text-xl font-bold text-white">Kairali Group</h1>
            </div>
            <Button variant="ghost" size="sm" onClick={() => setSidebarOpen(false)} aria-label="Close navigation menu" className="text-white hover:bg-white/20">
              <X className="h-4 w-4" />
            </Button>
          </div>
          <nav className="flex-1 space-y-2 px-4 py-6 overflow-y-auto">
            {filteredNavigation.map((item) => renderNavigationItem(item, true))}
          </nav>
          <div className="p-4 border-t bg-gray-50">
            <div className="flex items-center">
              <div className="flex-1">
                <p className="text-sm font-medium text-gray-900">{user?.name}</p>
                <p className="text-xs text-gray-500 capitalize">{user?.role.replace("_", " ")}</p>
                <p className="text-xs text-gray-400">{user?.employeeId}</p>
              </div>
              <Button variant="ghost" size="sm" onClick={handleLogout} aria-label="Log out" className="hover:bg-red-50 hover:text-red-600">
                <LogOut className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Desktop sidebar */}
      <div className="hidden lg:block lg:fixed lg:inset-y-0 lg:left-0 lg:z-50 lg:w-64">
        <div className="flex h-full flex-col bg-gradient-to-b from-white to-gray-50 border-r border-gray-200 shadow-lg">
          <div className="flex h-16 items-center px-6 bg-gradient-to-r from-indigo-600 to-indigo-700 flex-shrink-0">
            <div className="flex items-center gap-2">
              <img src="/kairali-logo-green-leaf-ayurveda.png" alt="Kairali Logo" className="w-10 h-10 p-1 bg-white rounded-full shadow" />
              <h1 className="text-xl font-bold text-white">Kairali Group</h1>
            </div>
          </div>
          <nav className="flex-1 space-y-2 px-4 py-6 overflow-y-auto">
            {filteredNavigation.map((item) => renderNavigationItem(item))}
          </nav>
          <div className="p-4 border-t bg-gray-50 flex-shrink-0">
            <div className="flex items-center">
              <div className="flex-1">
                <p className="text-sm font-medium text-gray-900">{user?.name}</p>
                <p className="text-xs text-gray-500 capitalize">{user?.role.replace("_", " ")}</p>
                <p className="text-xs text-gray-400">{user?.employeeId}</p>
              </div>
              <Button variant="ghost" size="sm" onClick={handleLogout} aria-label="Log out" className="hover:bg-red-50 hover:text-red-600">
                <LogOut className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Main content */}
      <div className="lg:pl-64">
        <div className="sticky top-0 z-40 flex h-16 shrink-0 items-center gap-x-4 border-b border-gray-200 bg-white px-4 shadow-sm sm:gap-x-6 sm:px-6 lg:px-8">
          <Button variant="ghost" size="sm" className="lg:hidden" onClick={() => setSidebarOpen(true)} aria-label="Open navigation menu">
            <Menu className="h-5 w-5" />
          </Button>
          <img src="/kairali-logo-green-leaf-ayurveda.png" alt="Kairali Logo" className="lg:hidden w-8 h-8 p-0.5 bg-white rounded-full shadow flex-shrink-0" />
          <div className="flex flex-1 gap-x-4 self-stretch lg:gap-x-6">
            <div className="flex flex-1 items-center gap-4">
              <h2 className="text-[0.75rem] leading-tight sm:text-lg font-semibold text-gray-900 max-w-[110px] sm:max-w-none"><br className="sm:hidden" /><span className="sm:hidden"> </span> Kairali CRM System</h2>
              <div className="hidden md:flex flex-1 max-w-md relative">
                <div className="relative w-full">
                  <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
                  <input type="text" aria-label="Search modules and reports" placeholder="Search modules, reports..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent" />
                  {searchQuery.length > 0 && (
                    <div className="absolute left-0 right-0 mt-2 bg-white border border-gray-200 rounded-lg shadow-lg z-50 max-h-96 overflow-y-auto">
                      {searchResults.length === 0 ? (
                        <div className="p-3 text-sm text-gray-600">No results for "{searchQuery}"</div>
                      ) : (
                        searchResults.map((result) => {
                          const IconComponent = result.icon
                          return (
                            <Link key={result.name} href={result.href} onClick={() => setSearchQuery("")} className="block px-4 py-3 hover:bg-gray-50 transition-colors border-b last:border-b-0">
                              <div className="flex items-center gap-3">
                                <IconComponent className="h-4 w-4 text-gray-500" />
                                <div className="flex-1">
                                  <div className="text-sm font-medium text-gray-900">{result.name}</div>
                                  <div className="text-xs text-gray-600">{result.description}</div>
                                </div>
                              </div>
                            </Link>
                          )
                        })
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <div className="relative" ref={notifRef}>
                <Button variant="outline" size="sm" onClick={() => setNotifOpen((v) => !v)} aria-label="Toggle notifications" aria-expanded={notifOpen} aria-controls="dashboard-notifications-panel" className="relative hover:bg-yellow-50 hover:text-yellow-600 hover:border-yellow-300 transition-all duration-200 bg-transparent">
                  <Bell className={`h-4 w-4 ${unreadCount > 0 ? "text-yellow-500" : "text-gray-500"} sm:mr-2`} />
                  <span className="hidden sm:inline">Notifications</span>
                  {unreadCount > 0 && (
                    <span className="absolute -top-1.5 -right-1.5 bg-red-500 text-white text-[10px] font-bold rounded-full w-[18px] h-[18px] flex items-center justify-center border-2 border-white leading-none">
                      {unreadCount}
                    </span>
                  )}
                </Button>
                {notifOpen && (
                  <div id="dashboard-notifications-panel" className="fixed sm:absolute top-16 sm:top-[calc(100%+12px)] left-2 right-2 sm:left-auto sm:right-0 sm:w-[400px] bg-white rounded-2xl shadow-[0_20px_50px_rgba(0,0,0,0.15)] border border-slate-200 z-[100] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200 origin-top-right">
                    <div className="px-5 py-4 flex items-center justify-between border-b border-slate-100 bg-slate-50/50">
                      <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                        Notifications
                        {unreadCount > 0 && <span className="bg-blue-600 text-white text-[10px] px-1.5 py-0.5 rounded-full">{unreadCount}</span>}
                      </h3>
                      <div className="flex items-center gap-3">
                        {/* <button onClick={() => triggerDemoNotification?.()} className="text-[11px] font-bold text-emerald-600 hover:text-emerald-700 transition-colors uppercase tracking-wider">Test Alert</button> */}
                        <div className="w-px h-3 bg-slate-200" />
                        <button onClick={markAllAsRead} className="text-[11px] font-bold text-blue-600 hover:text-blue-700 transition-colors uppercase tracking-wider">Mark Read</button>
                        <div className="w-px h-3 bg-slate-200" />
                        <button onClick={clearAllNotifications} className="text-[11px] font-bold text-slate-400 hover:text-red-500 transition-colors uppercase tracking-wider">Clear All</button>
                      </div>
                    </div>
                    <div className="max-h-[70vh] overflow-y-auto custom-scrollbar">
                      {notifications.length === 0 ? (
                        <div className="p-10 text-center flex flex-col items-center gap-3">
                          <div className="w-12 h-12 bg-slate-100 rounded-full flex items-center justify-center text-slate-400 text-xl">🎉</div>
                          <p className="text-sm font-medium text-slate-500">All caught up!</p>
                        </div>
                      ) : (
                        notifications.map((n) => (
                          <div
                            key={n.id}
                            onClick={() => {
                              markAsRead(n.id);
                              if (n.link) window.open(n.link, "_blank");
                              setNotifOpen(false);
                            }}
                            className={`px-5 py-4 border-b border-slate-50 last:border-b-0 flex gap-4 transition-all cursor-pointer hover:bg-slate-50 ${!n.read ? "bg-blue-50/40" : ""}`}
                          >
                            <div className={`flex-shrink-0 w-10 h-10 rounded-full flex items-center justify-center text-lg ${n.type === 'system' ? 'bg-blue-100 text-blue-600' : 'bg-emerald-100 text-emerald-600'}`}>
                              {n.type === 'system' ? <Info className="h-5 w-5" /> : <Bell className="h-5 w-5" />}
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between gap-2 mb-1">
                                <span className="text-[13px] font-bold text-slate-900 truncate pr-4">{n.title}</span>
                                {!n.read && <span className="w-2 h-2 bg-blue-600 rounded-full flex-shrink-0" />}
                              </div>
                              <p className="text-[12px] text-slate-600 line-clamp-2 leading-relaxed mb-2">{n.body}</p>
                              <div className="flex items-center justify-between">
                                <span className="text-[10px] font-bold text-slate-400">{new Date(n.time).toLocaleDateString()} at {new Date(n.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                                {n.notifId && <span className="text-[10px] font-mono bg-slate-100 px-1.5 py-0.5 rounded text-slate-500">#{n.notifId}</span>}
                              </div>
                            </div>
                            <button onClick={(e) => { e.stopPropagation(); removeNotification(n.id) }} aria-label={`Remove notification: ${n.title}`} className="text-slate-300 hover:text-slate-500 transition-colors p-1 -mt-1 -mr-1">
                              <X className="h-4 w-4" />
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                    <div className="px-4 py-3 border-t border-slate-100 bg-slate-50/50">
                      <button onClick={() => checkForUpdates()} className="text-[11px] font-bold text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 py-2 rounded-lg transition-all w-full flex items-center justify-center gap-2 shadow-sm">
                        <RefreshCcw className="h-3 w-3" /> Check for updates now
                      </button>
                    </div>
                  </div>
                )}
              </div>
              <Button variant="outline" size="sm" onClick={handleClearCache} disabled={isClearingCache} aria-label="Clear cache and refresh data" className="hover:bg-amber-50 hover:text-amber-700 hover:border-amber-300 transition-all duration-200 bg-transparent">
                <div className={`h-4 w-4 mr-2 ${isClearingCache ? "animate-spin" : ""}`}>🧹</div>
                <span className="hidden sm:inline">{isClearingCache ? "Clearing cache & refreshing..." : "Clear Cache"}</span>
              </Button>
              <Button variant="outline" size="sm" onClick={handleRefresh} disabled={isRefreshing} aria-label="Refresh page" className="hover:bg-blue-50 hover:text-blue-600 hover:border-blue-300 transition-all duration-200 bg-transparent">
                <div className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`}>🔄</div>
                <span className="hidden sm:inline">Refresh</span>
              </Button>
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 bg-gradient-to-br from-indigo-500 to-indigo-600 rounded-full flex items-center justify-center text-white text-sm font-semibold">
                  {user ? getUserInitials(user.name) : "U"}
                </div>
                <div className="hidden sm:block">
                  <p className="text-sm font-medium text-gray-900">{user?.name}</p>
                  <p className="text-xs text-gray-500 capitalize">{user?.role.replace("_", " ")}</p>
                </div>
              </div>
            </div>
          </div>
        </div>
        <main className="py-6 sm:py-10">
          <div className="px-4 sm:px-6 lg:px-8">{children}</div>
        </main>
      </div>

      <style>{`
        @keyframes slideDown {
          from { opacity: 0; transform: translateY(-8px); }
          to   { opacity: 1; transform: translateY(0); }
        }
      `}</style>
    </div>
  )
}
