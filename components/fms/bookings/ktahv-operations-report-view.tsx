"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowUpRight,
  ArrowDownRight,
  BarChart3,
  BedDouble,
  Bell,
  Calendar,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  LayoutDashboard,
  Loader2,
  Percent,
  Printer,
  RefreshCw,
  Search,
  Sparkles,
  UtensilsCrossed,
  AlertTriangle,
  Users,
  Wallet,
  LogIn,
  LogOut,
  Clock,
} from "lucide-react";
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  ComposedChart,
  Line,
} from "recharts";
import type { Booking } from "@/hooks/use-fms-bookings";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import BookingDetailPopup from "@/components/Bookingdetailpopup";
import {
  addDaysToKey,
  buildOperationsReport,
  formatDisplayDate,
  formatInrCompact,
  formatInrFull,
  formatShortDDMMYYYY,
  getTodayIstKey,
  shiftMonthKey,
  type DailyOccupancySheetRow,
  type OperationsBookingSummary,
  type OperationsReportData,
  type RoomMasterItem,
} from "@/lib/ktahv-operations-report";

type ReportTab =
  | "dashboard"
  | "room_status"
  | "today_movements"
  | "today_report"
  | "occupancy_chart"
  | "guest_alerts"
  | "occupancy_calendar"
  | "programme_mix"
  | "tariff_check";

interface Props {
  bookings: Booking[];
  rooms: RoomMasterItem[];
  loading: boolean;
  error: unknown;
  onRefresh: () => void;
}

// ─── Inline Mini Sparkline (matches reference image KPI cards) ────────────────

function MiniSparkline({
  values,
  stroke = "#4f46e5",
}: {
  values: number[];
  stroke?: string;
}) {
  if (!values || values.length < 2) return null;
  const w = 64;
  const h = 24;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const points = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * (w - 4) + 2;
      const y = h - 3 - ((v - min) / span) * (h - 6);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <svg
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      className="shrink-0 overflow-visible"
      aria-hidden="true"
    >
      <polyline
        fill="none"
        stroke={stroke}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points}
      />
    </svg>
  );
}

function DeltaBadge({
  deltaPct,
  label = "vs day before",
}: {
  deltaPct: number | null;
  label?: string;
}) {
  if (deltaPct === null) {
    return <span className="text-[11px] text-slate-400">No prior day baseline</span>;
  }
  const positive = deltaPct >= 0;
  return (
    <span
      className={`inline-flex items-center gap-0.5 text-[11px] font-semibold ${
        positive ? "text-emerald-600" : "text-rose-600"
      }`}
    >
      {positive ? (
        <ArrowUpRight className="h-3.5 w-3.5" />
      ) : (
        <ArrowDownRight className="h-3.5 w-3.5" />
      )}
      {Math.abs(deltaPct).toFixed(1)}%{" "}
      <span className="font-normal text-slate-500">{label}</span>
    </span>
  );
}

// ─── Custom Tooltips ──────────────────────────────────────────────────────────

function OccupancyTrendTooltip({ active, payload }: any) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  return (
    <div className="rounded-xl border border-slate-200 bg-white/95 backdrop-blur px-3.5 py-2.5 shadow-lg text-xs">
      <div className="flex items-center justify-between gap-4 mb-1">
        <span className="font-bold text-slate-900">{d.fullLabel}</span>
        <span
          className={`px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase ${
            d.kind === "now"
              ? "bg-emerald-100 text-emerald-700"
              : d.kind === "forecast"
              ? "bg-indigo-100 text-indigo-700"
              : "bg-blue-100 text-blue-700"
          }`}
        >
          {d.kind === "now" ? "Today" : d.kind}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-slate-600">
        <span>Occupancy:</span>
        <span className="font-bold text-slate-900 text-right">
          {d.occupancyPct}% ({d.occupiedRooms}/{d.totalRooms})
        </span>
        <span>In-House Guests:</span>
        <span className="font-semibold text-slate-800 text-right">{d.guests} pax</span>
        <span>Arrivals / Dept:</span>
        <span className="font-semibold text-slate-800 text-right">
          {d.arrivals} / {d.departures}
        </span>
        <span>Room Revenue:</span>
        <span className="font-semibold text-emerald-700 text-right">
          {formatInrCompact(d.roomRevenue)}
        </span>
      </div>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function KtahvOperationsReportView({
  bookings,
  rooms,
  loading,
  error,
  onRefresh,
}: Props) {
  const [asOfKey, setAsOfKey] = useState<string>(() => getTodayIstKey());
  const [activeTab, setActiveTab] = useState<ReportTab>("dashboard");
  const [selectedBookingId, setSelectedBookingId] = useState<string | null>(null);
  const [pmsPopupBookingId, setPmsPopupBookingId] = useState<string | null>(null);
  const [showCollectionsModal, setShowCollectionsModal] = useState(false);

  // Room Board filters
  const [roomSearch, setRoomSearch] = useState("");
  const [roomStatusFilter, setRoomStatusFilter] = useState<string>("all");

  // Alerts filter
  const [alertCategoryFilter, setAlertCategoryFilter] = useState<string>("all");

  // Today Arrivals & Checkouts filters
  const [movementFilter, setMovementFilter] = useState<"all" | "arrivals" | "checkouts" | "pending">("all");
  const [movementSearch, setMovementSearch] = useState("");

  // Tariff check search
  const [tariffSearch, setTariffSearch] = useState("");
  const [tariffOnlyPending, setTariffOnlyPending] = useState(false);

  const report: OperationsReportData = useMemo(
    () => buildOperationsReport(bookings, rooms, asOfKey),
    [bookings, rooms, asOfKey]
  );

  const todayKey = useMemo(() => getTodayIstKey(), []);
  const isViewingToday = asOfKey === todayKey;

  const donutData = useMemo(
    () => [
      { name: "Occupied", value: report.roomStatusCounts.occupied, color: "#14b8a6" },
      { name: "Vacant", value: report.roomStatusCounts.vacant, color: "#f1efe8" },
      { name: "Checked out", value: report.roomStatusCounts.checkedOut, color: "#4f46e5" },
      {
        name: "Due Out",
        value: report.roomStatusCounts.departureDue,
        color: "#e879f9",
      },
    ],
    [report.roomStatusCounts]
  );

  const exportDailyCsv = () => {
    const headers = [
      "Section",
      "Booking ID",
      "Guest Name",
      "Room",
      "Category",
      "Check-In",
      "Check-Out",
      "Pax",
      "Programme",
      "Agent",
      "Total (INR)",
      "Collected (INR)",
      "Pending (INR)",
      "Status",
    ];
    const rows: string[][] = [];
    const pushRows = (section: string, list: OperationsBookingSummary[]) => {
      list.forEach((s) => {
        rows.push([
          section,
          s.bookingId,
          s.guestName,
          s.primaryRoom,
          s.roomCategory,
          s.checkInKey,
          s.checkOutKey,
          String(s.pax),
          s.programmeName,
          s.agent,
          String(Math.round(s.totalAmountInr)),
          String(Math.round(s.receivedInr)),
          String(Math.round(s.pendingInr)),
          s.isOverdueCheckout ? "Overdue Checkout" : s.isCheckedIn ? "Checked In" : "Expected",
        ]);
      });
    };
    pushRows("Arrival", report.arrivalsToday);
    pushRows("In-House", report.inHouseList);
    pushRows("Departure", report.departuresList);

    const escapeCell = (v: string) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const csv = [headers.map(escapeCell).join(","), ...rows.map((r) => r.map(escapeCell).join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `KTAHV-Operations-Report-${report.asOfKey}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportOccupancySheetCsv = () => {
    const sheet = report.dailyOccupancySheet;
    const cols = [
      "Sl.No",
      "Villa No",
      "IP ID",
      "Patient Name",
      "M/F",
      "Pax",
      "Bystander Name",
      "Pax",
      "Nation",
      "Admission",
      "Discharge",
      "Treatment Package",
      "Company",
      "Advance Collected",
      "Invoice",
      "Balance to Collect",
      "Remarks",
    ];
    const lines: string[][] = [];
    const pushSection = (title: string, rows: DailyOccupancySheetRow[]) => {
      lines.push([title]);
      lines.push(cols);
      rows.forEach((r) => {
        lines.push([
          r.slNo === null ? "" : String(r.slNo),
          r.villaNo,
          r.ipId,
          r.patientName,
          r.genderCode,
          String(r.pax),
          r.bystanderName,
          r.bystanderPax === "" ? "" : String(r.bystanderPax),
          r.nation,
          r.admissionLabel,
          r.dischargeLabel,
          r.treatmentPackageCode,
          r.company,
          r.advanceCollectedLabel,
          r.invoiceLabel,
          r.balanceToCollectLabel,
          r.remarks,
        ]);
      });
      lines.push([]);
    };

    pushSection(`KTAHV - Daily Occupancy Report (${report.asOfLabel})`, sheet.stayingInPatients);
    pushSection("Expected IP Discharges", sheet.expectedDischarges);
    pushSection("Expected IP Admissions", sheet.expectedAdmissions);
    lines.push(["Villas Occupied By Ktahv Management"]);
    lines.push(["Sl.No", "Villa No", "Name", "M/F", "Pax", "Nation", "OCC.DATE", "DEP. DATE", "DESIGNATION"]);
    sheet.managementOccupied.forEach((m) => {
      lines.push([
        String(m.slNo),
        m.villaNo,
        m.name,
        m.genderCode,
        String(m.pax),
        m.nation,
        m.occDateLabel,
        m.depDateLabel,
        m.designation,
      ]);
    });
    lines.push([]);
    lines.push(["TOTAL IN-PATIENTS", String(sheet.totals.totalInPatients)]);
    lines.push(["TOTAL BY-STANDERS", String(sheet.totals.totalBystanders)]);
    lines.push(["M.T.D IN-PATIENTS", String(sheet.totals.mtdInPatients)]);

    const esc = (v: string) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const csv = lines.map((r) => r.map(esc).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `KTAHV-Daily-Occupancy-Report-${report.asOfKey}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const tabs: Array<{
    id: ReportTab;
    label: string;
    icon: React.ReactNode;
    badge?: number;
  }> = [
    { id: "dashboard", label: "Dashboard", icon: <LayoutDashboard className="h-3.5 w-3.5" /> },
    { id: "room_status", label: "Room Status", icon: <BedDouble className="h-3.5 w-3.5" /> },
    {
      id: "today_movements",
      label: "Today Arrivals & Checkouts",
      icon: <LogIn className="h-3.5 w-3.5" />,
      badge: report.arrivalsExpectedCount + report.departuresDueTodayCount,
    },
    { id: "today_report", label: "Today's Status Report", icon: <FileSpreadsheet className="h-3.5 w-3.5" /> },
    { id: "occupancy_chart", label: "Occupancy Chart", icon: <BarChart3 className="h-3.5 w-3.5" /> },
    {
      id: "guest_alerts",
      label: "Guest Alerts",
      icon: <Bell className="h-3.5 w-3.5" />,
      badge: report.guestAlerts.length,
    },
    { id: "occupancy_calendar", label: "Occupancy Calendar", icon: <CalendarDays className="h-3.5 w-3.5" /> },
    { id: "programme_mix", label: "Programme & Meal Plan", icon: <UtensilsCrossed className="h-3.5 w-3.5" /> },
    { id: "tariff_check", label: "Tariff & Collection Check", icon: <Percent className="h-3.5 w-3.5" /> },
  ];

  // Filtered Room Board grouped by category
  const filteredRoomGroups = useMemo(() => {
    const q = roomSearch.trim().toLowerCase();
    const filtered = report.roomBoard.filter((tile) => {
      if (roomStatusFilter === "vacant") {
        if (tile.status !== "vacant" && tile.status !== "arrival_due") return false;
      } else if (roomStatusFilter !== "all" && tile.status !== roomStatusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        tile.roomNumber.toLowerCase().includes(q) ||
        tile.roomCategory.toLowerCase().includes(q) ||
        (tile.currentBooking?.guestName || "").toLowerCase().includes(q) ||
        (tile.currentBooking?.bookingId || "").toLowerCase().includes(q)
      );
    });
    const groups = new Map<string, typeof filtered>();
    filtered.forEach((tile) => {
      const arr = groups.get(tile.roomCategory) ?? [];
      arr.push(tile);
      groups.set(tile.roomCategory, arr);
    });
    return Array.from(groups.entries());
  }, [report.roomBoard, roomSearch, roomStatusFilter]);

  const filteredAlerts = useMemo(() => {
    if (alertCategoryFilter === "all") return report.guestAlerts;
    return report.guestAlerts.filter((a) => a.category === alertCategoryFilter);
  }, [report.guestAlerts, alertCategoryFilter]);

  const filteredTariffRows = useMemo(() => {
    const q = tariffSearch.trim().toLowerCase();
    return report.tariffAuditRows.filter((r) => {
      if (tariffOnlyPending && r.pendingInr <= 100) return false;
      if (!q) return true;
      return (
        r.bookingId.toLowerCase().includes(q) ||
        r.guestName.toLowerCase().includes(q) ||
        r.primaryRoom.toLowerCase().includes(q) ||
        r.agent.toLowerCase().includes(q)
      );
    });
  }, [report.tariffAuditRows, tariffSearch, tariffOnlyPending]);

  return (
    <div className="min-h-screen bg-[#f4f6fb] text-slate-900">
      {/* ── Top Command Bar ─────────────────────────────────────────────── */}
      <div className="bg-white border-b border-slate-200/90 sticky top-0 z-30 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="max-w-[1600px] mx-auto px-3 sm:px-6 pt-3 pb-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <Link
                href="/fms/bookings/team"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition-colors"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>KTAHV FMS</span>
              </Link>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h1 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 truncate">
                    KTAHV Live Operations &amp; Occupancy Report
                  </h1>
                  <Badge
                    variant="secondary"
                    className="hidden sm:inline-flex bg-indigo-50 text-indigo-700 border border-indigo-200/70 text-[10px] font-semibold"
                  >
                    {report.totalRooms} Rooms{" "}
                    {report.roomMasterSource === "ktahv_room" ? "Master" : "Active"}
                  </Badge>
                </div>
                <p className="text-[11px] text-slate-500">
                  Real-time PMS analytics synced from KTAHV Bookings · As of{" "}
                  <span className="font-semibold text-slate-700">{report.asOfLabel}</span>
                </p>
              </div>
            </div>

            {/* Date Picker + Actions */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50/70 p-0.5">
                <button
                  type="button"
                  onClick={() => setAsOfKey((k) => addDaysToKey(k, -1))}
                  className="p-1.5 rounded-md hover:bg-white text-slate-600 hover:text-slate-900 transition-colors"
                  title="Previous Day"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <div className="flex items-center gap-1.5 px-2">
                  <Calendar className="h-3.5 w-3.5 text-indigo-600" />
                  <input
                    type="date"
                    value={asOfKey}
                    onChange={(e) => e.target.value && setAsOfKey(e.target.value)}
                    className="bg-transparent text-xs font-semibold text-slate-800 focus:outline-none cursor-pointer"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setAsOfKey((k) => addDaysToKey(k, 1))}
                  className="p-1.5 rounded-md hover:bg-white text-slate-600 hover:text-slate-900 transition-colors"
                  title="Next Day"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
                {!isViewingToday && (
                  <button
                    type="button"
                    onClick={() => setAsOfKey(todayKey)}
                    className="ml-1 px-2 py-1 rounded-md bg-indigo-600 text-white text-[11px] font-semibold hover:bg-indigo-700 transition-colors"
                  >
                    Today
                  </button>
                )}
              </div>

              <Button
                variant="outline"
                size="sm"
                onClick={exportDailyCsv}
                className="h-8 text-xs font-semibold border-slate-200 text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5 mr-1.5" />
                Export CSV
              </Button>

              <Button
                variant="outline"
                size="sm"
                onClick={onRefresh}
                disabled={loading}
                className="h-8 text-xs font-semibold border-slate-200 text-slate-700 hover:bg-slate-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${loading ? "animate-spin" : ""}`} />
                Refresh
              </Button>
            </div>
          </div>

          {/* ── Full-Month Daily-Wise Date Tabs (Back-date & Future) ──── */}
          <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center gap-2">
            <div className="shrink-0 inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 px-1 py-0.5">
              <button
                type="button"
                onClick={() => {
                  const prevMonth = shiftMonthKey(report.monthKey, -1);
                  setAsOfKey(`${prevMonth}-01`);
                }}
                className="p-1 rounded hover:bg-white text-slate-600 hover:text-slate-900"
                title="Previous Month"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <span className="px-2 text-[11px] font-bold text-slate-800 whitespace-nowrap">
                {report.monthLabel}
              </span>
              <button
                type="button"
                onClick={() => {
                  const nextMonth = shiftMonthKey(report.monthKey, 1);
                  setAsOfKey(`${nextMonth}-01`);
                }}
                className="p-1 rounded hover:bg-white text-slate-600 hover:text-slate-900"
                title="Next Month"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="flex-1 flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5">
              {report.monthDays.map((md) => {
                const isSelected = md.dateKey === asOfKey;
                return (
                  <button
                    key={md.dateKey}
                    type="button"
                    onClick={() => setAsOfKey(md.dateKey)}
                    title={`${formatDisplayDate(md.dateKey)} · ${md.occupiedRooms}/${report.totalRooms} rooms (${md.occupancyPct}%) · +${md.arrivals} In / -${md.departures} Out`}
                    className={`shrink-0 flex flex-col items-center justify-center rounded-lg px-2 py-1 min-w-[38px] border text-[10px] leading-tight transition-all ${
                      isSelected
                        ? "bg-indigo-600 border-indigo-600 text-white shadow-sm"
                        : md.isToday
                        ? "bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100"
                        : md.isFuture
                        ? "bg-indigo-50/40 border-indigo-100 text-slate-700 hover:bg-indigo-50"
                        : "bg-white border-slate-200/80 text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    <span className={`text-[9px] font-medium ${isSelected ? "text-indigo-100" : "text-slate-400"}`}>
                      {md.weekday}
                    </span>
                    <span className="text-xs font-extrabold">{md.dayNumber}</span>
                    <span
                      className={`text-[9px] font-bold ${
                        isSelected
                          ? "text-indigo-100"
                          : md.occupiedRooms > 0
                          ? "text-teal-700"
                          : "text-slate-300"
                      }`}
                    >
                      {md.occupiedRooms}R
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* ── Tab Horizontal Bar ────────────────────────────────────── */}
          <nav
            className="mt-3 -mb-2 flex items-center gap-1 overflow-x-auto no-scrollbar"
            aria-label="Operations report views"
          >
            {tabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`group relative inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                    active
                      ? "text-indigo-700"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <span className={active ? "text-indigo-600" : "text-slate-400 group-hover:text-slate-600"}>
                    {tab.icon}
                  </span>
                  <span>{tab.label}</span>
                  {typeof tab.badge === "number" && tab.badge > 0 && (
                    <span
                      className={`ml-0.5 rounded-full px-1.5 py-0.2 text-[10px] font-bold ${
                        active
                          ? "bg-indigo-100 text-indigo-700"
                          : "bg-rose-100 text-rose-700"
                      }`}
                    >
                      {tab.badge}
                    </span>
                  )}
                  {active && (
                    <span className="absolute bottom-0 left-2 right-2 h-[2.5px] rounded-full bg-indigo-600" />
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      </div>

      {/* ── Main Content ────────────────────────────────────────────────── */}
      <div className="max-w-[1600px] mx-auto px-3 sm:px-6 py-4 sm:py-5 space-y-4">
        {Boolean(error) && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-rose-800 text-xs font-medium">
              <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
              <span>Could not refresh live bookings data. Showing last loaded records.</span>
            </div>
            <Button size="sm" variant="outline" onClick={onRefresh} className="h-7 text-xs bg-white">
              Retry
            </Button>
          </div>
        )}

        {loading && bookings.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-14 flex flex-col items-center justify-center gap-3">
            <Loader2 className="h-8 w-8 animate-spin text-indigo-600" />
            <p className="text-sm font-semibold text-slate-800">Building live operations report…</p>
            <p className="text-xs text-slate-500">Fetching KTAHV reservations, rooms, and collection history</p>
          </div>
        ) : (
          <>
            {/* ============================================================
                TAB 1: DASHBOARD (Matches & Elevates Reference Image)
            ============================================================ */}
            {activeTab === "dashboard" && (
              <div className="space-y-4">
                {/* ── ROW 1: 5 Operational KPI Cards ───────────────────── */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
                  {/* 1. OCCUPANCY */}
                  <div
                    onClick={() => setActiveTab("room_status")}
                    className="cursor-pointer rounded-2xl bg-white border border-slate-200/80 p-4 shadow-[0_1px_3px_rgba(15,23,42,0.04)] hover:border-indigo-300 hover:shadow-md transition-all"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                          Occupancy
                        </p>
                        <p className="mt-1 text-3xl font-extrabold tracking-tight text-indigo-700">
                          {report.occupancyPctNow.toFixed(1)}%
                        </p>
                        <p className="text-xs font-medium text-slate-500 mt-0.5">
                          {report.occupiedRoomsNow} of {report.totalRooms} rooms
                        </p>
                      </div>
                      <MiniSparkline values={report.occupancySparkline} stroke="#4f46e5" />
                    </div>
                    <div className="mt-3 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-indigo-600 transition-all duration-500"
                        style={{ width: `${Math.min(100, report.occupancyPctNow)}%` }}
                      />
                    </div>
                    <p className="mt-2 text-[11px] text-slate-500">
                      {report.unassignedOccupiedCount > 0
                        ? `${report.unassignedOccupiedCount} room unassigned`
                        : `${report.roomStatusCounts.vacant} vacant right now`}
                    </p>
                  </div>

                  {/* 2. IN HOUSE */}
                  <div
                    onClick={() => setActiveTab("today_report")}
                    className="cursor-pointer rounded-2xl bg-white border border-slate-200/80 p-4 shadow-[0_1px_3px_rgba(15,23,42,0.04)] hover:border-blue-300 hover:shadow-md transition-all"
                  >
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      In House
                    </p>
                    <p className="mt-1 text-3xl font-extrabold tracking-tight text-blue-700">
                      {report.inHouseBookingsCount}
                    </p>
                    <p className="text-xs font-medium text-slate-500 mt-0.5">
                      {report.inHouseGuestsCount} guests
                    </p>
                    <div className="mt-4 pt-2 border-t border-slate-100 flex items-center gap-1.5 text-[11px]">
                      {report.overdueCheckoutsCount > 0 ? (
                        <>
                          <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                          <span className="font-semibold text-rose-600">
                            {report.overdueCheckoutsCount} overdue checkouts
                          </span>
                        </>
                      ) : (
                        <>
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                          <span className="font-medium text-emerald-700">
                            All checkouts on schedule
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* 3. ARRIVALS */}
                  <div
                    onClick={() => {
                      setMovementFilter("arrivals");
                      setActiveTab("today_movements");
                    }}
                    className="cursor-pointer rounded-2xl bg-white border border-slate-200/80 p-4 shadow-[0_1px_3px_rgba(15,23,42,0.04)] hover:border-emerald-300 hover:shadow-md transition-all"
                  >
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Arrivals
                    </p>
                    <p className="mt-1 text-3xl font-extrabold tracking-tight text-emerald-700">
                      {report.arrivalsCheckedInCount}{" "}
                      <span className="text-xl font-bold text-slate-400">
                        / {report.arrivalsExpectedCount}
                      </span>
                    </p>
                    <p className="text-xs font-medium text-slate-500 mt-0.5">
                      arrived of expected
                    </p>
                    <p className="mt-4 pt-2 border-t border-slate-100 text-[11px] text-slate-500">
                      {Math.max(0, report.arrivalsExpectedCount - report.arrivalsCheckedInCount)} pending check-in today
                    </p>
                  </div>

                  {/* 4. DEPARTURES */}
                  <div
                    onClick={() => {
                      setMovementFilter("checkouts");
                      setActiveTab("today_movements");
                    }}
                    className="cursor-pointer rounded-2xl bg-white border border-slate-200/80 p-4 shadow-[0_1px_3px_rgba(15,23,42,0.04)] hover:border-rose-300 hover:shadow-md transition-all"
                  >
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Departures
                    </p>
                    <p className="mt-1 text-3xl font-extrabold tracking-tight text-rose-600">
                      {report.departuresTotalCount}
                    </p>
                    <p className="text-xs font-medium text-slate-500 mt-0.5">
                      {report.departuresDueTodayCount} due today
                    </p>
                    <div className="mt-4 pt-2 border-t border-slate-100 flex items-center gap-1.5 text-[11px]">
                      {report.overdueCheckoutsCount > 0 ? (
                        <>
                          <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                          <span className="font-semibold text-rose-600">
                            {report.overdueCheckoutsCount} overdue
                          </span>
                        </>
                      ) : (
                        <span className="text-slate-500">0 overdue checkouts</span>
                      )}
                    </div>
                  </div>

                  {/* 5. EXPECTED CLOSING */}
                  <div
                    onClick={() => setActiveTab("occupancy_chart")}
                    className="cursor-pointer rounded-2xl bg-white border border-slate-200/80 p-4 shadow-[0_1px_3px_rgba(15,23,42,0.04)] hover:border-teal-300 hover:shadow-md transition-all"
                  >
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Expected Closing
                    </p>
                    <p className="mt-1 text-3xl font-extrabold tracking-tight text-teal-700">
                      {report.expectedClosingRooms}
                    </p>
                    <p className="text-xs font-medium text-slate-500 mt-0.5">
                      {report.expectedClosingPct.toFixed(1)}% of {report.totalRooms} rooms
                    </p>
                    <div className="mt-3 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-teal-600 transition-all duration-500"
                        style={{ width: `${Math.min(100, report.expectedClosingPct)}%` }}
                      />
                    </div>
                    <p className="mt-2 text-[11px] text-slate-500">
                      {report.stayingThroughRooms} staying + {report.toArriveRooms} to arrive
                    </p>
                  </div>
                </div>

                {/* ── ROW 2: 4 Financial / Revenue KPI Cards ───────────── */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                  {/* ROOM REVENUE */}
                  <div className="rounded-2xl bg-white border border-slate-200/80 p-4 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                          Room Revenue
                        </p>
                        <p className="mt-1 text-2xl sm:text-3xl font-extrabold tracking-tight text-emerald-700">
                          {formatInrCompact(report.roomRevenueToday)}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {report.roomsSoldToday} rooms sold {formatShortDDMMYYYY(report.asOfKey)}
                        </p>
                      </div>
                      <MiniSparkline values={report.revenueSparkline} stroke="#059669" />
                    </div>
                    <div className="mt-3 pt-2 border-t border-slate-100">
                      <DeltaBadge deltaPct={report.roomRevenueDeltaPct} />
                    </div>
                  </div>

                  {/* ADR */}
                  <div className="rounded-2xl bg-white border border-slate-200/80 p-4 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      ADR
                    </p>
                    <p className="mt-1 text-2xl sm:text-3xl font-extrabold tracking-tight text-indigo-700">
                      {formatInrFull(report.adrToday)}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      average room rate {formatShortDDMMYYYY(report.asOfKey)}
                    </p>
                    <div className="mt-3 pt-2 border-t border-slate-100">
                      <DeltaBadge deltaPct={report.adrDeltaPct} />
                    </div>
                  </div>

                  {/* REVPAR */}
                  <div className="rounded-2xl bg-white border border-slate-200/80 p-4 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      RevPAR
                    </p>
                    <p className="mt-1 text-2xl sm:text-3xl font-extrabold tracking-tight text-rose-600">
                      {formatInrFull(report.revparToday)}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      revenue per available room
                    </p>
                    <div className="mt-3 pt-2 border-t border-slate-100 text-[11px] text-slate-500">
                      Across {report.totalRooms} inventory rooms
                    </div>
                  </div>

                  {/* COLLECTIONS TODAY */}
                  <div
                    onClick={() => setShowCollectionsModal(true)}
                    className="cursor-pointer rounded-2xl bg-white border border-slate-200/80 p-4 shadow-[0_1px_3px_rgba(15,23,42,0.04)] hover:border-amber-300 hover:shadow-md transition-all"
                  >
                    <div className="flex items-center justify-between">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Collections Today
                      </p>
                      <Wallet className="h-4 w-4 text-amber-500" />
                    </div>
                    <p className="mt-1 text-2xl sm:text-3xl font-extrabold tracking-tight text-amber-600">
                      {report.collectionsTodayInr > 0
                        ? formatInrCompact(report.collectionsTodayInr)
                        : "₹0"}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      bills {report.collectionsBillsCount} · advances {report.collectionsAdvancesCount}
                    </p>
                    <div className="mt-3 pt-2 border-t border-slate-100 text-[11px] text-slate-500 flex items-center justify-between">
                      <span>{report.collectionsTodayCount} receipts recorded</span>
                      {report.collectionsTodayCount > 0 && (
                        <span className="font-semibold text-amber-700">View →</span>
                      )}
                    </div>
                  </div>
                </div>

                {/* ── ROW 3: Room Status Donut + Occupancy Trend Bar Chart ── */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                  {/* Room Status Donut */}
                  <div
                    onClick={() => setActiveTab("room_status")}
                    className="lg:col-span-4 cursor-pointer rounded-2xl bg-white border border-slate-200/80 p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)] hover:border-indigo-300 transition-all flex flex-col justify-between"
                  >
                    <div className="flex items-start justify-between">
                      <div>
                        <h2 className="text-sm font-bold text-slate-900">Room Status</h2>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Right now · click for the room board
                        </p>
                      </div>
                      <span className="text-xs font-bold text-slate-700">
                        {report.totalRooms} rooms
                      </span>
                    </div>

                    <div className="mt-4 flex flex-col sm:flex-row items-center gap-5">
                      <div className="relative h-44 w-44 shrink-0">
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie
                              data={donutData}
                              dataKey="value"
                              nameKey="name"
                              cx="50%"
                              cy="50%"
                              innerRadius={52}
                              outerRadius={74}
                              paddingAngle={2}
                              stroke="none"
                            >
                              {donutData.map((entry, index) => (
                                <Cell key={`cell-${index}`} fill={entry.color} />
                              ))}
                            </Pie>
                            <Tooltip
                              formatter={(value: any, name: any) => [`${value} rooms`, name]}
                              contentStyle={{
                                borderRadius: "10px",
                                border: "1px solid #e2e8f0",
                                fontSize: "12px",
                              }}
                            />
                          </PieChart>
                        </ResponsiveContainer>
                        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                          <span className="text-xl font-extrabold text-slate-900">
                            {report.occupancyPctNow.toFixed(1)}%
                          </span>
                          <span className="text-[11px] font-medium text-slate-500">occupied</span>
                        </div>
                      </div>

                      <div className="flex-1 w-full grid grid-cols-1 gap-2.5 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="flex items-center gap-2 text-slate-600">
                            <span className="h-2.5 w-2.5 rounded-sm bg-[#f1efe8] border border-slate-300" />
                            Vacant
                          </span>
                          <span className="font-bold text-slate-900">
                            {report.roomStatusCounts.vacant}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="flex items-center gap-2 text-slate-600">
                            <span className="h-2.5 w-2.5 rounded-sm bg-teal-500" />
                            Occupied
                          </span>
                          <span className="font-bold text-slate-900">
                            {report.roomStatusCounts.occupied}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="flex items-center gap-2 text-slate-600">
                            <span className="h-2.5 w-2.5 rounded-sm bg-indigo-600" />
                            Checked out
                          </span>
                          <span className="font-bold text-slate-900">
                            {report.roomStatusCounts.checkedOut}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="flex items-center gap-2 text-slate-600">
                            <span className="h-2.5 w-2.5 rounded-sm bg-fuchsia-400" />
                            Due Out Today
                          </span>
                          <span className="font-bold text-slate-900">
                            {report.roomStatusCounts.departureDue}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Occupancy Trend (22 nights: -14 actual, now, +7 forecast) */}
                  <div className="lg:col-span-8 rounded-2xl bg-white border border-slate-200/80 p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
                    <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
                      <div>
                        <h2 className="text-sm font-bold text-slate-900">Occupancy Trend</h2>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Last 14 nights (actual), now, next 7 nights (on the books)
                        </p>
                      </div>
                      <div className="flex items-center gap-4 text-[11px] font-medium text-slate-600">
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-2.5 w-2.5 rounded-sm bg-blue-600" /> Actual
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-2.5 w-2.5 rounded-sm bg-emerald-600" /> Now
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-2.5 w-2.5 rounded-sm bg-indigo-300" /> Forecast
                        </span>
                      </div>
                    </div>

                    <div className="h-52 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={report.occupancyTrend}
                          margin={{ top: 8, right: 8, left: -24, bottom: 0 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eef2f6" />
                          <XAxis
                            dataKey="shortLabel"
                            tick={{ fontSize: 10, fill: "#64748b" }}
                            axisLine={{ stroke: "#e2e8f0" }}
                            tickLine={false}
                          />
                          <YAxis
                            domain={[0, 100]}
                            tick={{ fontSize: 10, fill: "#94a3b8" }}
                            axisLine={false}
                            tickLine={false}
                            tickFormatter={(v) => `${v}%`}
                          />
                          <Tooltip content={<OccupancyTrendTooltip />} />
                          <ReferenceLine x="Now" stroke="#94a3b8" strokeDasharray="4 4" />
                          <Bar dataKey="occupancyPct" radius={[4, 4, 0, 0]} maxBarSize={26}>
                            {report.occupancyTrend.map((entry, index) => (
                              <Cell
                                key={`bar-${index}`}
                                fill={
                                  entry.kind === "now"
                                    ? "#059669"
                                    : entry.kind === "forecast"
                                    ? "#a5b4fc"
                                    : "#2563eb"
                                }
                              />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </div>

                {/* ── ROW 4: Arrivals Today | Departures | Guest Mix ────── */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                  {/* ARRIVALS TODAY */}
                  <div className="rounded-2xl bg-white border border-slate-200/80 p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)] flex flex-col">
                    <div className="flex items-start justify-between mb-3">
                      <div>
                        <h2 className="text-sm font-bold text-slate-900">Arrivals Today</h2>
                        <p className="text-xs text-slate-500">
                          Reservations arriving {report.asOfLabel}
                        </p>
                      </div>
                      <span className="text-sm font-extrabold text-slate-800">
                        {report.arrivalsToday.length}
                      </span>
                    </div>

                    <div className="flex-1 max-h-[300px] overflow-y-auto divide-y divide-slate-100 pr-1">
                      {report.arrivalsToday.length === 0 ? (
                        <div className="py-12 text-center text-xs text-slate-400">
                          No arrivals scheduled for {report.asOfLabel}
                        </div>
                      ) : (
                        report.arrivalsToday.map((item) => (
                          <button
                            key={item.bookingId}
                            type="button"
                            onClick={() => setSelectedBookingId(item.bookingId)}
                            className="w-full py-2.5 flex items-center justify-between gap-2.5 text-left hover:bg-slate-50/80 px-1.5 rounded-lg transition-colors"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className="shrink-0 rounded-md bg-blue-50 border border-blue-200/70 px-2 py-1 text-[10px] font-bold text-blue-700">
                                {item.bookingId.replace(/^KTAHV-PMS-/i, "#")}
                              </span>
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-slate-900 truncate">
                                  {item.guestName}
                                </p>
                                <p className="text-[11px] text-slate-500 truncate">
                                  {item.roomCategory} · {item.pax} pax · {item.agent}
                                </p>
                              </div>
                            </div>
                            <span
                              className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                                item.isCheckedIn
                                  ? "bg-emerald-600 text-white"
                                  : "bg-emerald-100 text-emerald-800"
                              }`}
                            >
                              {item.isCheckedIn ? "Arrived" : `${item.pax} due`}
                            </span>
                          </button>
                        ))
                      )}
                    </div>
                  </div>

                  {/* DEPARTURES */}
                  <div className="rounded-2xl bg-white border border-slate-200/80 p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)] flex flex-col">
                    <div className="flex items-start justify-between mb-3">
                      <div>
                        <h2 className="text-sm font-bold text-slate-900">Departures</h2>
                        <p className="text-xs text-slate-500">Due out and overdue</p>
                      </div>
                      <span className="text-sm font-extrabold text-slate-800">
                        {report.departuresList.length}
                      </span>
                    </div>

                    <div className="flex-1 max-h-[300px] overflow-y-auto divide-y divide-slate-100 pr-1">
                      {report.departuresList.length === 0 ? (
                        <div className="py-12 text-center text-xs text-slate-400">
                          No departures due or overdue for {report.asOfLabel}
                        </div>
                      ) : (
                        report.departuresList.map((item) => (
                          <button
                            key={item.bookingId}
                            type="button"
                            onClick={() => setSelectedBookingId(item.bookingId)}
                            className="w-full py-2.5 flex items-center justify-between gap-2.5 text-left hover:bg-slate-50/80 px-1.5 rounded-lg transition-colors"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className="shrink-0 rounded-md bg-indigo-50 border border-indigo-200/70 px-2 py-1 text-[10px] font-bold text-indigo-700 min-w-[44px] text-center">
                                {item.primaryRoom}
                              </span>
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-slate-900 truncate">
                                  {item.guestName}
                                </p>
                                <p className="text-[11px] text-slate-500 truncate">
                                  {item.pax} pax · departs {formatShortDDMMYYYY(item.checkOutKey)}
                                </p>
                              </div>
                            </div>
                            <span
                              className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                                item.isOverdueCheckout
                                  ? "bg-rose-600 text-white"
                                  : item.isCheckedOut
                                  ? "bg-slate-200 text-slate-700"
                                  : "bg-amber-100 text-amber-800"
                              }`}
                            >
                              {item.isOverdueCheckout
                                ? "Overdue"
                                : item.isCheckedOut
                                ? "Checked Out"
                                : "Due Today"}
                            </span>
                          </button>
                        ))
                      )}
                    </div>
                  </div>

                  {/* GUEST MIX */}
                  <div className="rounded-2xl bg-white border border-slate-200/80 p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)] flex flex-col justify-between">
                    <div>
                      <div className="flex items-start justify-between mb-3">
                        <div>
                          <h2 className="text-sm font-bold text-slate-900">Guest Mix</h2>
                          <p className="text-xs text-slate-500">In-house rooms by guest type</p>
                        </div>
                        <span className="text-sm font-extrabold text-slate-800">
                          {report.inHouseGuestsCount} guests
                        </span>
                      </div>

                      {/* Stacked bar: Guest Type */}
                      <div className="h-3 w-full rounded-full bg-slate-100 overflow-hidden flex">
                        {report.guestTypeMix.map((bucket) => (
                          <div
                            key={bucket.label}
                            style={{ width: `${bucket.pct}%`, backgroundColor: bucket.color }}
                            title={`${bucket.label}: ${bucket.count} (${bucket.pct}%)`}
                          />
                        ))}
                      </div>

                      <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                        {report.guestTypeMix.length === 0 ? (
                          <span className="col-span-2 text-slate-400">No in-house rooms</span>
                        ) : (
                          report.guestTypeMix.map((bucket) => (
                            <div key={bucket.label} className="flex items-center justify-between gap-2">
                              <span className="flex items-center gap-1.5 text-slate-600 truncate">
                                <span
                                  className="h-2 w-2 rounded-sm shrink-0"
                                  style={{ backgroundColor: bucket.color }}
                                />
                                <span className="truncate">{bucket.label}</span>
                              </span>
                              <span className="font-bold text-slate-900">{bucket.count}</span>
                            </div>
                          ))
                        )}
                      </div>
                    </div>

                    {/* Stacked bar: Nationality */}
                    <div className="mt-6 pt-4 border-t border-slate-100">
                      <p className="text-xs font-semibold text-slate-600 mb-2">
                        Nationality (guests)
                      </p>
                      <div className="h-3 w-full rounded-full bg-slate-100 overflow-hidden flex">
                        <div
                          className="bg-blue-600 transition-all"
                          style={{ width: `${report.nationalityMix.domesticPct}%` }}
                          title={`Domestic: ${report.nationalityMix.domesticGuests}`}
                        />
                        <div
                          className="bg-orange-500 transition-all"
                          style={{ width: `${report.nationalityMix.foreignPct}%` }}
                          title={`Foreign: ${report.nationalityMix.foreignGuests}`}
                        />
                      </div>

                      <div className="mt-3 flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2">
                          <span className="h-2.5 w-2.5 rounded-sm bg-blue-600" />
                          <span className="text-slate-600">Domestic</span>
                          <span className="font-bold text-slate-900">
                            {report.nationalityMix.domesticGuests}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="h-2.5 w-2.5 rounded-sm bg-orange-500" />
                          <span className="text-slate-600">Foreign</span>
                          <span className="font-bold text-slate-900">
                            {report.nationalityMix.foreignGuests}
                          </span>
                        </div>
                      </div>

                      {report.nationalityMix.topForeignCountries.length > 0 && (
                        <p className="mt-2.5 text-[11px] text-slate-500">
                          {report.nationalityMix.topForeignCountries
                            .map((c) => `${c.country} ${c.guests}`)
                            .join(" · ")}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ============================================================
                TAB 2: ROOM STATUS BOARD
            ============================================================ */}
            {activeTab === "room_status" && (
              <div className="space-y-4">
                <div className="rounded-2xl bg-white border border-slate-200/80 p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {[
                      { id: "all", label: `All (${report.roomBoard.length})` },
                      {
                        id: "occupied",
                        label: `Occupied (${report.roomBoard.filter((t) => t.status === "occupied").length})`,
                      },
                      {
                        id: "vacant",
                        label: `Vacant (${report.roomBoard.filter((t) => t.status === "vacant" || t.status === "arrival_due").length})`,
                      },
                      {
                        id: "checked_out",
                        label: `Checked Out (${report.roomBoard.filter((t) => t.status === "checked_out").length})`,
                      },
                      {
                        id: "departure_due",
                        label: `Departure Due (${report.roomBoard.filter((t) => t.status === "departure_due").length})`,
                      },
                    ].map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setRoomStatusFilter(f.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                          roomStatusFilter === f.id
                            ? "bg-indigo-600 text-white"
                            : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                  <div className="relative w-full sm:w-64">
                    <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <Input
                      value={roomSearch}
                      onChange={(e) => setRoomSearch(e.target.value)}
                      placeholder="Search room, guest, booking..."
                      className="h-8 pl-8 text-xs"
                    />
                  </div>
                </div>

                {filteredRoomGroups.length === 0 ? (
                  <div className="rounded-2xl bg-white border border-slate-200/80 p-10 text-center">
                    <p className="text-sm font-semibold text-slate-800">No rooms match this filter</p>
                    <p className="text-xs text-slate-500 mt-1">
                      Try switching the status filter or clearing the search box.
                    </p>
                  </div>
                ) : (
                  filteredRoomGroups.map(([category, tiles]) => (
                  <div
                    key={category}
                    className="rounded-2xl bg-white border border-slate-200/80 p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-slate-900">{category}</h3>
                      <span className="text-xs font-semibold text-slate-500">
                        {tiles.filter((t) => t.status === "occupied" || t.status === "overdue").length} /{" "}
                        {tiles.length} occupied
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-6 gap-2.5">
                      {tiles.map((tile) => {
                        const styleMap = {
                          occupied: "border-teal-300 bg-teal-50/70 text-teal-950",
                          vacant: "border-slate-200 bg-slate-50/60 text-slate-700",
                          arrival_due: "border-emerald-300 bg-emerald-50/70 text-emerald-950",
                          departure_due: "border-amber-300 bg-amber-50/70 text-amber-950",
                          checked_out: "border-blue-300 bg-blue-50/70 text-blue-950",
                          overdue: "border-rose-300 bg-rose-50/80 text-rose-950",
                        }[tile.status];

                        const badgeMap = {
                          occupied: { label: "Occupied", cls: "bg-teal-600 text-white" },
                          vacant: { label: "Vacant", cls: "bg-slate-200 text-slate-700" },
                          arrival_due: { label: "Arrival Due", cls: "bg-emerald-600 text-white" },
                          departure_due: { label: "Due Out", cls: "bg-amber-600 text-white" },
                          checked_out: { label: "Checked Out", cls: "bg-blue-600 text-white" },
                          overdue: { label: "Overdue", cls: "bg-rose-600 text-white" },
                        }[tile.status];

                        const targetBooking = tile.currentBooking || tile.arrivingBooking;
                        return (
                          <button
                            key={tile.roomNumber}
                            type="button"
                            disabled={!targetBooking}
                            onClick={() =>
                              targetBooking && setSelectedBookingId(targetBooking.bookingId)
                            }
                            className={`rounded-xl border p-3 text-left transition-all ${styleMap} ${
                              targetBooking ? "hover:shadow-md cursor-pointer" : "cursor-default"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-sm font-extrabold">{tile.roomNumber}</span>
                              <span
                                className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold ${badgeMap.cls}`}
                              >
                                {badgeMap.label}
                              </span>
                            </div>
                            {targetBooking ? (
                              <div className="mt-2 space-y-0.5">
                                <p className="text-xs font-bold truncate">
                                  {targetBooking.guestName}
                                </p>
                                <p className="text-[10px] opacity-75 truncate">
                                  {targetBooking.pax} pax · Out{" "}
                                  {formatShortDDMMYYYY(targetBooking.checkOutKey)}
                                </p>
                              </div>
                            ) : (
                              <p className="mt-2 text-[11px] text-slate-400">
                                Ready · Max {tile.maxCapacityAdult} adults
                              </p>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )))}
              </div>
            )}

            {/* ============================================================
                TAB: TODAY ARRIVALS & CHECKOUTS (LIVE STATUS)
            ============================================================ */}
            {activeTab === "today_movements" && (() => {
              const q = movementSearch.trim().toLowerCase();
              const matchesSearch = (s: OperationsBookingSummary) =>
                !q ||
                s.bookingId.toLowerCase().includes(q) ||
                s.guestName.toLowerCase().includes(q) ||
                s.primaryRoom.toLowerCase().includes(q) ||
                s.roomCategory.toLowerCase().includes(q) ||
                s.agent.toLowerCase().includes(q);

              const arrivalsFiltered = report.arrivalsToday.filter((s) => {
                if (movementFilter === "pending" && s.isCheckedIn) return false;
                return matchesSearch(s);
              });
              const checkoutsFiltered = report.departuresList.filter((s) => {
                if (movementFilter === "pending" && s.isCheckedOut) return false;
                return matchesSearch(s);
              });

              const arrivedCount = report.arrivalsToday.filter((s) => s.isCheckedIn).length;
              const pendingArrivalsCount = Math.max(0, report.arrivalsToday.length - arrivedCount);
              const checkedOutCount = report.departuresList.filter((s) => s.isCheckedOut).length;
              const dueOutCount = Math.max(0, report.departuresList.length - checkedOutCount);

              const showArrivals = movementFilter !== "checkouts";
              const showCheckouts = movementFilter !== "arrivals";

              return (
                <div className="space-y-4">
                  {/* Live Status Summary Cards */}
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="rounded-2xl bg-white border border-emerald-200/80 p-4 shadow-xs">
                      <div className="flex items-center justify-between">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                          Today Arrivals
                        </p>
                        <LogIn className="h-4 w-4 text-emerald-600" />
                      </div>
                      <p className="mt-1 text-2xl sm:text-3xl font-extrabold text-slate-900">
                        {report.arrivalsToday.length}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
                        <span className="rounded-full bg-emerald-100 text-emerald-800 px-2 py-0.5 font-semibold">
                          {arrivedCount} Checked In
                        </span>
                        <span className="rounded-full bg-amber-100 text-amber-800 px-2 py-0.5 font-semibold">
                          {pendingArrivalsCount} Pending
                        </span>
                      </div>
                    </div>

                    <div className="rounded-2xl bg-white border border-blue-200/80 p-4 shadow-xs">
                      <div className="flex items-center justify-between">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-blue-700">
                          Today Checkouts
                        </p>
                        <LogOut className="h-4 w-4 text-blue-600" />
                      </div>
                      <p className="mt-1 text-2xl sm:text-3xl font-extrabold text-slate-900">
                        {report.departuresList.length}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
                        <span className="rounded-full bg-blue-100 text-blue-800 px-2 py-0.5 font-semibold">
                          {checkedOutCount} Checked Out
                        </span>
                        <span className="rounded-full bg-rose-100 text-rose-800 px-2 py-0.5 font-semibold">
                          {dueOutCount} Due Out
                        </span>
                      </div>
                    </div>

                    <div className="rounded-2xl bg-white border border-indigo-200/80 p-4 shadow-xs">
                      <div className="flex items-center justify-between">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-700">
                          In-House Live
                        </p>
                        <Users className="h-4 w-4 text-indigo-600" />
                      </div>
                      <p className="mt-1 text-2xl sm:text-3xl font-extrabold text-slate-900">
                        {report.inHouseBookingsCount}
                      </p>
                      <p className="mt-2 text-[11px] text-slate-600 font-medium">
                        {report.inHouseGuestsCount} active guests staying
                      </p>
                    </div>

                    <div className="rounded-2xl bg-white border border-teal-200/80 p-4 shadow-xs">
                      <div className="flex items-center justify-between">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-teal-700">
                          Live Room Status
                        </p>
                        <BedDouble className="h-4 w-4 text-teal-600" />
                      </div>
                      <p className="mt-1 text-2xl sm:text-3xl font-extrabold text-slate-900">
                        {report.occupiedRoomsNow}{" "}
                        <span className="text-base font-bold text-slate-400">
                          / {report.totalRooms}
                        </span>
                      </p>
                      <p className="mt-2 text-[11px] text-slate-600 font-medium">
                        {report.occupancyPctNow.toFixed(1)}% occupied · {report.roomStatusCounts.vacant} vacant
                      </p>
                    </div>
                  </div>

                  {/* Filter Bar */}
                  <div className="rounded-2xl bg-white border border-slate-200/80 p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      {[
                        {
                          id: "all" as const,
                          label: `All Today (${report.arrivalsToday.length + report.departuresList.length})`,
                        },
                        {
                          id: "arrivals" as const,
                          label: `Arrivals (${report.arrivalsToday.length})`,
                        },
                        {
                          id: "checkouts" as const,
                          label: `Checkouts (${report.departuresList.length})`,
                        },
                        {
                          id: "pending" as const,
                          label: `Pending Action (${pendingArrivalsCount + dueOutCount})`,
                        },
                      ].map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setMovementFilter(f.id)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                            movementFilter === f.id
                              ? "bg-indigo-600 text-white"
                              : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                    <div className="relative w-full sm:w-64">
                      <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <Input
                        value={movementSearch}
                        onChange={(e) => setMovementSearch(e.target.value)}
                        placeholder="Search guest, room, booking..."
                        className="h-8 pl-8 text-xs"
                      />
                    </div>
                  </div>

                  {/* Tables Grid */}
                  <div
                    className={`grid grid-cols-1 ${
                      showArrivals && showCheckouts ? "xl:grid-cols-2" : ""
                    } gap-4`}
                  >
                    {/* TODAY'S ARRIVALS */}
                    {showArrivals && (
                      <div className="rounded-2xl bg-white border border-slate-200/80 overflow-hidden">
                        <div className="px-5 py-3.5 border-b border-slate-100 bg-emerald-50/60 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <LogIn className="h-4 w-4 text-emerald-700" />
                            <div>
                              <h3 className="text-sm font-bold text-slate-900">
                                Today&apos;s Arrivals — {report.asOfLabel}
                              </h3>
                              <p className="text-[11px] text-slate-600">
                                {arrivedCount} checked in · {pendingArrivalsCount} awaiting check-in
                              </p>
                            </div>
                          </div>
                          <Badge className="bg-emerald-600 text-white text-xs font-bold">
                            {arrivalsFiltered.length}
                          </Badge>
                        </div>
                        <div className="overflow-x-auto">
                          <table className="w-full text-xs">
                            <thead className="bg-slate-50 text-slate-500 uppercase text-[10px] font-bold">
                              <tr>
                                <th className="px-3.5 py-2.5 text-left">Booking / Room</th>
                                <th className="px-3.5 py-2.5 text-left">Guest</th>
                                <th className="px-3.5 py-2.5 text-left">Stay</th>
                                <th className="px-3.5 py-2.5 text-left">Live Status</th>
                                <th className="px-3.5 py-2.5 text-right">Balance</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {arrivalsFiltered.length === 0 ? (
                                <tr>
                                  <td colSpan={5} className="px-4 py-10 text-center text-slate-400">
                                    No arrivals matching this filter for {report.asOfLabel}.
                                  </td>
                                </tr>
                              ) : (
                                arrivalsFiltered.map((s) => (
                                  <tr
                                    key={s.bookingId}
                                    onClick={() => setSelectedBookingId(s.bookingId)}
                                    className="hover:bg-emerald-50/40 cursor-pointer transition-colors"
                                  >
                                    <td className="px-3.5 py-2.5 whitespace-nowrap">
                                      <div className="font-bold text-indigo-700">
                                        {s.bookingId}
                                      </div>
                                      <div className="text-[10px] font-semibold text-slate-600">
                                        Room {s.primaryRoom} · {s.roomCategory}
                                      </div>
                                    </td>
                                    <td className="px-3.5 py-2.5">
                                      <div className="font-semibold text-slate-900">
                                        {s.guestName}
                                      </div>
                                      <div className="text-[10px] text-slate-500">
                                        {s.pax} pax · {s.agent}
                                      </div>
                                    </td>
                                    <td className="px-3.5 py-2.5 whitespace-nowrap text-slate-600">
                                      <div>{s.nights} nights</div>
                                      <div className="text-[10px] text-slate-400">
                                        Out {formatShortDDMMYYYY(s.checkOutKey)}
                                      </div>
                                    </td>
                                    <td className="px-3.5 py-2.5 whitespace-nowrap">
                                      {s.isCheckedIn ? (
                                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 text-white px-2.5 py-0.5 text-[10px] font-bold">
                                          <CheckCircle2 className="h-3 w-3" /> Checked In
                                        </span>
                                      ) : (
                                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 text-amber-800 px-2.5 py-0.5 text-[10px] font-bold">
                                          <Clock className="h-3 w-3" /> Pending Arrival
                                        </span>
                                      )}
                                      <div className="text-[10px] text-slate-400 mt-0.5">
                                        FO: {s.booking.frontOfficeStatus || "Pending"}
                                      </div>
                                    </td>
                                    <td
                                      className={`px-3.5 py-2.5 text-right font-bold whitespace-nowrap ${
                                        s.pendingInr > 100 ? "text-rose-600" : "text-emerald-600"
                                      }`}
                                    >
                                      {s.pendingInr > 100 ? formatInrFull(s.pendingInr) : "Settled"}
                                    </td>
                                  </tr>
                                ))
                              )}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}

                    {/* TODAY'S CHECKOUTS */}
                    {showCheckouts && (
                      <div className="rounded-2xl bg-white border border-slate-200/80 overflow-hidden">
                        <div className="px-5 py-3.5 border-b border-slate-100 bg-blue-50/60 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <LogOut className="h-4 w-4 text-blue-700" />
                            <div>
                              <h3 className="text-sm font-bold text-slate-900">
                                Today&apos;s Checkouts — {report.asOfLabel}
                              </h3>
                              <p className="text-[11px] text-slate-600">
                                {checkedOutCount} checked out · {dueOutCount} due out today
                              </p>
                            </div>
                          </div>
                          <Badge className="bg-blue-600 text-white text-xs font-bold">
                            {checkoutsFiltered.length}
                          </Badge>
                        </div>
                        <div className="overflow-x-auto">
                          <table className="w-full text-xs">
                            <thead className="bg-slate-50 text-slate-500 uppercase text-[10px] font-bold">
                              <tr>
                                <th className="px-3.5 py-2.5 text-left">Room / Booking</th>
                                <th className="px-3.5 py-2.5 text-left">Guest</th>
                                <th className="px-3.5 py-2.5 text-left">Stay</th>
                                <th className="px-3.5 py-2.5 text-left">Live Status</th>
                                <th className="px-3.5 py-2.5 text-right">Balance</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {checkoutsFiltered.length === 0 ? (
                                <tr>
                                  <td colSpan={5} className="px-4 py-10 text-center text-slate-400">
                                    No checkouts matching this filter for {report.asOfLabel}.
                                  </td>
                                </tr>
                              ) : (
                                checkoutsFiltered.map((s) => (
                                  <tr
                                    key={s.bookingId}
                                    onClick={() => setSelectedBookingId(s.bookingId)}
                                    className="hover:bg-blue-50/40 cursor-pointer transition-colors"
                                  >
                                    <td className="px-3.5 py-2.5 whitespace-nowrap">
                                      <div className="font-bold text-slate-900">
                                        Room {s.primaryRoom}
                                      </div>
                                      <div className="text-[10px] font-semibold text-indigo-700">
                                        {s.bookingId}
                                      </div>
                                    </td>
                                    <td className="px-3.5 py-2.5">
                                      <div className="font-semibold text-slate-900">
                                        {s.guestName}
                                      </div>
                                      <div className="text-[10px] text-slate-500">
                                        {s.pax} pax · {s.roomCategory}
                                      </div>
                                    </td>
                                    <td className="px-3.5 py-2.5 whitespace-nowrap text-slate-600">
                                      <div>{s.nights} nights</div>
                                      <div className="text-[10px] text-slate-400">
                                        In {formatShortDDMMYYYY(s.checkInKey)}
                                      </div>
                                    </td>
                                    <td className="px-3.5 py-2.5 whitespace-nowrap">
                                      {s.isCheckedOut ? (
                                        <span className="inline-flex items-center gap-1 rounded-full bg-blue-600 text-white px-2.5 py-0.5 text-[10px] font-bold">
                                          <CheckCircle2 className="h-3 w-3" /> Checked Out
                                        </span>
                                      ) : (
                                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 text-amber-800 px-2.5 py-0.5 text-[10px] font-bold">
                                          <Clock className="h-3 w-3" /> Due Out Today
                                        </span>
                                      )}
                                      <div className="text-[10px] text-slate-400 mt-0.5">
                                        Acc: {s.booking.accountsVerifyStatus || "Pending"}
                                      </div>
                                    </td>
                                    <td
                                      className={`px-3.5 py-2.5 text-right font-bold whitespace-nowrap ${
                                        s.pendingInr > 100 ? "text-rose-600" : "text-emerald-600"
                                      }`}
                                    >
                                      {s.pendingInr > 100 ? formatInrFull(s.pendingInr) : "Settled"}
                                    </td>
                                  </tr>
                                ))
                              )}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}

            {/* ============================================================
                TAB 3: TODAY'S STATUS REPORT (Printable Executive Summary)
            ============================================================ */}
            {activeTab === "today_report" && (
              <div className="space-y-4">
                <div className="rounded-2xl bg-white border border-slate-200/80 p-5 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      Daily Operations Status Report — {report.asOfLabel}
                    </h2>
                    <p className="text-xs text-slate-500">
                      Complete roster of Arrivals, In-House Guests, Departures &amp; Collections
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => window.print()}
                      className="h-8 text-xs font-semibold"
                    >
                      <Printer className="h-3.5 w-3.5 mr-1.5" />
                      Print Report
                    </Button>
                    <Button
                      size="sm"
                      onClick={exportDailyCsv}
                      className="h-8 text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white"
                    >
                      <Download className="h-3.5 w-3.5 mr-1.5" />
                      Download CSV
                    </Button>
                  </div>
                </div>

                {[
                  { title: "Arrivals Scheduled Today", list: report.arrivalsToday, tone: "emerald" },
                  { title: "Currently In-House", list: report.inHouseList, tone: "blue" },
                  { title: "Departures Scheduled Today", list: report.departuresList, tone: "rose" },
                ].map((section) => (
                  <div
                    key={section.title}
                    className="rounded-2xl bg-white border border-slate-200/80 overflow-hidden"
                  >
                    <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
                      <h3 className="text-sm font-bold text-slate-900">{section.title}</h3>
                      <Badge variant="secondary" className="text-xs font-bold">
                        {section.list.length} reservations ·{" "}
                        {section.list.reduce((a, b) => a + b.pax, 0)} pax
                      </Badge>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead className="bg-slate-50 text-slate-500 uppercase text-[10px] font-bold">
                          <tr>
                            <th className="px-4 py-2.5 text-left">Booking ID</th>
                            <th className="px-4 py-2.5 text-left">Guest</th>
                            <th className="px-4 py-2.5 text-left">Room</th>
                            <th className="px-4 py-2.5 text-left">Stay</th>
                            <th className="px-4 py-2.5 text-left">Pax</th>
                            <th className="px-4 py-2.5 text-left">Programme</th>
                            <th className="px-4 py-2.5 text-left">Agent</th>
                            <th className="px-4 py-2.5 text-right">Invoice</th>
                            <th className="px-4 py-2.5 text-right">Pending</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {section.list.length === 0 ? (
                            <tr>
                              <td colSpan={9} className="px-4 py-8 text-center text-slate-400">
                                No records in this section for {report.asOfLabel}.
                              </td>
                            </tr>
                          ) : (
                            section.list.map((s) => (
                              <tr
                                key={s.bookingId}
                                onClick={() => setSelectedBookingId(s.bookingId)}
                                className="hover:bg-indigo-50/40 cursor-pointer transition-colors"
                              >
                                <td className="px-4 py-2.5 font-bold text-indigo-700 whitespace-nowrap">
                                  {s.bookingId}
                                </td>
                                <td className="px-4 py-2.5">
                                  <div className="font-semibold text-slate-900">{s.guestName}</div>
                                  <div className="text-[10px] text-slate-500">{s.country}</div>
                                </td>
                                <td className="px-4 py-2.5 whitespace-nowrap">
                                  <span className="font-bold text-slate-800">{s.primaryRoom}</span>
                                  <div className="text-[10px] text-slate-500">{s.roomCategory}</div>
                                </td>
                                <td className="px-4 py-2.5 whitespace-nowrap text-slate-600">
                                  {formatShortDDMMYYYY(s.checkInKey)} → {formatShortDDMMYYYY(s.checkOutKey)}
                                  <div className="text-[10px] text-slate-400">{s.nights} nights</div>
                                </td>
                                <td className="px-4 py-2.5 font-semibold">{s.pax}</td>
                                <td className="px-4 py-2.5 max-w-[180px] truncate text-slate-700">
                                  {s.programmeName}
                                </td>
                                <td className="px-4 py-2.5 text-slate-600">{s.agent}</td>
                                <td className="px-4 py-2.5 text-right font-semibold text-slate-800">
                                  {formatInrFull(s.totalAmountInr)}
                                </td>
                                <td
                                  className={`px-4 py-2.5 text-right font-bold ${
                                    s.pendingInr > 100 ? "text-rose-600" : "text-emerald-600"
                                  }`}
                                >
                                  {s.pendingInr > 100 ? formatInrFull(s.pendingInr) : "Settled"}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* ============================================================
                TAB 4: OCCUPANCY CHART (Daily Occupancy Sheet + 30-Day Trend)
            ============================================================ */}
            {activeTab === "occupancy_chart" && (() => {
              const sheet = report.dailyOccupancySheet;
              const renderSheetTable = (
                title: string,
                subtitle: string,
                rows: DailyOccupancySheetRow[],
                accent: "teal" | "amber" | "emerald"
              ) => {
                const headerBg =
                  accent === "teal"
                    ? "bg-teal-700 text-white"
                    : accent === "amber"
                    ? "bg-amber-600 text-white"
                    : "bg-emerald-700 text-white";
                const totalPax = rows.reduce((a, r) => a + r.pax, 0);
                const totalBys = rows.reduce(
                  (a, r) => a + (typeof r.bystanderPax === "number" ? r.bystanderPax : 0),
                  0
                );
                return (
                  <div className="rounded-2xl bg-white border border-slate-200/90 overflow-hidden shadow-xs">
                    <div className={`px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 ${headerBg}`}>
                      <div>
                        <h3 className="text-sm font-extrabold tracking-tight">{title}</h3>
                        <p className="text-[11px] opacity-90">{subtitle}</p>
                      </div>
                      <div className="flex items-center gap-2 text-xs font-bold">
                        <span className="rounded-md bg-white/20 px-2.5 py-0.5">
                          {rows.filter((r) => !r.isCompanionRow).length} Villas · {totalPax} Pax
                        </span>
                      </div>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-[11px] border-collapse">
                        <thead className="bg-slate-100 text-slate-700 uppercase text-[10px] font-bold border-b border-slate-200">
                          <tr>
                            <th className="px-2.5 py-2 text-center border-r border-slate-200/70">Sl.No</th>
                            <th className="px-2.5 py-2 text-center border-r border-slate-200/70">Villa No</th>
                            <th className="px-2.5 py-2 text-left border-r border-slate-200/70">IP ID</th>
                            <th className="px-2.5 py-2 text-left border-r border-slate-200/70 min-w-[160px]">Patient Name</th>
                            <th className="px-2.5 py-2 text-center border-r border-slate-200/70">M/F</th>
                            <th className="px-2.5 py-2 text-center border-r border-slate-200/70">Pax</th>
                            <th className="px-2.5 py-2 text-left border-r border-slate-200/70">Bystander Name</th>
                            <th className="px-2.5 py-2 text-center border-r border-slate-200/70">Pax</th>
                            <th className="px-2.5 py-2 text-left border-r border-slate-200/70">Nation</th>
                            <th className="px-2.5 py-2 text-center border-r border-slate-200/70 whitespace-nowrap">Admission</th>
                            <th className="px-2.5 py-2 text-center border-r border-slate-200/70 whitespace-nowrap">Discharge</th>
                            <th className="px-2.5 py-2 text-center border-r border-slate-200/70">Treatment Package</th>
                            <th className="px-2.5 py-2 text-left border-r border-slate-200/70 min-w-[140px]">Company</th>
                            <th className="px-2.5 py-2 text-right border-r border-slate-200/70 whitespace-nowrap">Advance Collected</th>
                            <th className="px-2.5 py-2 text-right border-r border-slate-200/70 whitespace-nowrap">Invoice</th>
                            <th className="px-2.5 py-2 text-right border-r border-slate-200/70 whitespace-nowrap">Balance to Collect</th>
                            <th className="px-2.5 py-2 text-left min-w-[150px]">Remarks</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200/70">
                          {rows.length === 0 ? (
                            <tr>
                              <td colSpan={17} className="px-4 py-8 text-center text-slate-400">
                                No entries for {report.asOfLabel}.
                              </td>
                            </tr>
                          ) : (
                            <>
                              {rows.map((r, idx) => (
                                <tr
                                  key={`${r.bookingId}-${idx}`}
                                  onClick={() => setSelectedBookingId(r.bookingId)}
                                  className="hover:bg-indigo-50/50 cursor-pointer transition-colors"
                                >
                                  <td className="px-2.5 py-2 text-center font-bold text-slate-600 border-r border-slate-100">
                                    {r.slNo ?? ""}
                                  </td>
                                  <td className="px-2.5 py-2 text-center font-extrabold text-slate-900 border-r border-slate-100 whitespace-nowrap">
                                    {r.villaNo}
                                  </td>
                                  <td
                                    className="px-2.5 py-2 font-semibold text-indigo-700 border-r border-slate-100 whitespace-nowrap"
                                    title={r.bookingId}
                                  >
                                    {r.ipId}
                                  </td>
                                  <td className="px-2.5 py-2 font-semibold text-slate-900 border-r border-slate-100">
                                    {r.patientName}
                                  </td>
                                  <td className="px-2.5 py-2 text-center font-medium text-slate-700 border-r border-slate-100">
                                    {r.genderCode}
                                  </td>
                                  <td className="px-2.5 py-2 text-center font-bold text-slate-900 border-r border-slate-100">
                                    {r.pax}
                                  </td>
                                  <td className="px-2.5 py-2 text-slate-700 border-r border-slate-100">
                                    {r.bystanderName || "-"}
                                  </td>
                                  <td className="px-2.5 py-2 text-center font-semibold text-slate-700 border-r border-slate-100">
                                    {r.bystanderPax === "" ? "-" : r.bystanderPax}
                                  </td>
                                  <td className="px-2.5 py-2 text-slate-700 border-r border-slate-100 whitespace-nowrap">
                                    {r.nation}
                                  </td>
                                  <td className="px-2.5 py-2 text-center text-slate-700 border-r border-slate-100 whitespace-nowrap">
                                    {r.admissionLabel}
                                  </td>
                                  <td className="px-2.5 py-2 text-center text-slate-700 border-r border-slate-100 whitespace-nowrap">
                                    {r.dischargeLabel}
                                  </td>
                                  <td
                                    className="px-2.5 py-2 text-center font-bold text-teal-800 border-r border-slate-100 whitespace-nowrap"
                                    title={r.treatmentPackageFull}
                                  >
                                    {r.treatmentPackageCode}
                                  </td>
                                  <td className="px-2.5 py-2 text-slate-700 border-r border-slate-100">
                                    {r.company}
                                  </td>
                                  <td className="px-2.5 py-2 text-right font-semibold text-emerald-700 border-r border-slate-100 whitespace-nowrap">
                                    {r.advanceCollectedLabel}
                                  </td>
                                  <td className="px-2.5 py-2 text-right font-semibold text-slate-900 border-r border-slate-100 whitespace-nowrap">
                                    {r.invoiceLabel}
                                  </td>
                                  <td
                                    className={`px-2.5 py-2 text-right font-bold border-r border-slate-100 whitespace-nowrap ${
                                      r.pendingInr > 100 ? "text-rose-600" : "text-slate-600"
                                    }`}
                                  >
                                    {r.balanceToCollectLabel}
                                  </td>
                                  <td className="px-2.5 py-2 text-slate-600">
                                    {r.remarks || "-"}
                                  </td>
                                </tr>
                              ))}
                              <tr className="bg-slate-50 font-bold text-slate-800 border-t-2 border-slate-200">
                                <td colSpan={5} className="px-3 py-2 text-right uppercase text-[10px]">
                                  Total
                                </td>
                                <td className="px-2.5 py-2 text-center text-indigo-700">{totalPax}</td>
                                <td className="px-2.5 py-2" />
                                <td className="px-2.5 py-2 text-center">{totalBys}</td>
                                <td colSpan={9} />
                              </tr>
                            </>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              };

              return (
              <div className="space-y-4">
                {/* Daily Sheet Action Header & Summary Boxes */}
                <div className="rounded-2xl bg-white border border-slate-200/80 p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-extrabold text-slate-900">
                      KTAHV - Daily Occupancy Report ({report.asOfLabel})
                    </h2>
                    <p className="text-xs text-slate-500">
                      Live daily sheet synced with KTAHV PMS · Use month date tabs above to inspect any past or future date
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => window.print()}
                      className="h-8 text-xs font-semibold"
                    >
                      <Printer className="h-3.5 w-3.5 mr-1.5" />
                      Print Sheet
                    </Button>
                    <Button
                      size="sm"
                      onClick={exportOccupancySheetCsv}
                      className="h-8 text-xs font-semibold bg-teal-700 hover:bg-teal-800 text-white"
                    >
                      <Download className="h-3.5 w-3.5 mr-1.5" />
                      Export Sheet CSV
                    </Button>
                  </div>
                </div>

                {/* Sheet Summary KPI Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                  <div className="rounded-xl bg-white border border-teal-200/80 p-3.5">
                    <p className="text-[10px] font-bold uppercase text-teal-700">Total In-Patients</p>
                    <p className="text-2xl font-extrabold text-slate-900 mt-0.5">
                      {sheet.totals.totalInPatients}
                    </p>
                    <p className="text-[11px] text-slate-500">{sheet.totals.stayingRooms} villas staying</p>
                  </div>
                  <div className="rounded-xl bg-white border border-slate-200/80 p-3.5">
                    <p className="text-[10px] font-bold uppercase text-slate-500">Total By-Standers</p>
                    <p className="text-2xl font-extrabold text-slate-900 mt-0.5">
                      {sheet.totals.totalBystanders}
                    </p>
                    <p className="text-[11px] text-slate-500">In-house attendants</p>
                  </div>
                  <div className="rounded-xl bg-white border border-amber-200/80 p-3.5">
                    <p className="text-[10px] font-bold uppercase text-amber-700">Expected IP Discharges</p>
                    <p className="text-2xl font-extrabold text-amber-700 mt-0.5">
                      {sheet.totals.expectedDischargesPax}
                    </p>
                    <p className="text-[11px] text-slate-500">{sheet.totals.expectedDischargesRooms} villas due out</p>
                  </div>
                  <div className="rounded-xl bg-white border border-emerald-200/80 p-3.5">
                    <p className="text-[10px] font-bold uppercase text-emerald-700">Expected IP Admissions</p>
                    <p className="text-2xl font-extrabold text-emerald-700 mt-0.5">
                      {sheet.totals.expectedAdmissionsPax}
                    </p>
                    <p className="text-[11px] text-slate-500">{sheet.totals.expectedAdmissionsRooms} villas arriving</p>
                  </div>
                  <div className="rounded-xl bg-white border border-indigo-200/80 p-3.5">
                    <p className="text-[10px] font-bold uppercase text-indigo-700">Closing In-Patients</p>
                    <p className="text-2xl font-extrabold text-indigo-700 mt-0.5">
                      {sheet.totals.closingInPatients}
                    </p>
                    <p className="text-[11px] text-slate-500">Staying + Admissions</p>
                  </div>
                  <div className="rounded-xl bg-white border border-violet-200/80 p-3.5">
                    <p className="text-[10px] font-bold uppercase text-violet-700">M.T.D In-Patients</p>
                    <p className="text-2xl font-extrabold text-violet-700 mt-0.5">
                      {sheet.totals.mtdInPatients}
                    </p>
                    <p className="text-[11px] text-slate-500">{sheet.totals.mtdBookings} bookings in {report.monthLabel}</p>
                  </div>
                </div>

                {/* 1. KTAHV - Daily Occupancy Report */}
                {renderSheetTable(
                  "KTAHV - Daily Occupancy Report",
                  `In-house staying patients as of ${report.asOfLabel} (click any row for details)`,
                  sheet.stayingInPatients,
                  "teal"
                )}

                {/* 2. Expected IP Discharges */}
                {renderSheetTable(
                  "Expected IP Discharges",
                  `Patients scheduled for discharge on ${report.asOfLabel}`,
                  sheet.expectedDischarges,
                  "amber"
                )}

                {/* 3. Expected IP Admissions */}
                {renderSheetTable(
                  "Expected IP Admissions",
                  `Patients scheduled for admission on ${report.asOfLabel}`,
                  sheet.expectedAdmissions,
                  "emerald"
                )}

                {/* 4. Villas Occupied By Ktahv Management */}
                <div className="rounded-2xl bg-white border border-slate-200/90 overflow-hidden shadow-xs">
                  <div className="px-4 py-2.5 bg-slate-800 text-white flex items-center justify-between">
                    <h3 className="text-sm font-extrabold">Villas Occupied By Ktahv Management</h3>
                    <span className="rounded-md bg-white/15 px-2.5 py-0.5 text-xs font-bold">
                      {sheet.managementOccupied.length} Villas
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-[11px] border-collapse">
                      <thead className="bg-slate-100 text-slate-700 uppercase text-[10px] font-bold border-b border-slate-200">
                        <tr>
                          <th className="px-3 py-2 text-center">Sl.No</th>
                          <th className="px-3 py-2 text-center">Villa No</th>
                          <th className="px-3 py-2 text-left">Name</th>
                          <th className="px-3 py-2 text-center">M/F</th>
                          <th className="px-3 py-2 text-center">Pax</th>
                          <th className="px-3 py-2 text-left">Nation</th>
                          <th className="px-3 py-2 text-center">OCC.DATE</th>
                          <th className="px-3 py-2 text-center">DEP. DATE</th>
                          <th className="px-3 py-2 text-left">DESIGNATION</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/70">
                        {sheet.managementOccupied.length === 0 ? (
                          <tr>
                            <td colSpan={9} className="px-4 py-5 text-center text-slate-400">
                              No management-occupied villas recorded in PMS for {report.asOfLabel}.
                            </td>
                          </tr>
                        ) : (
                          sheet.managementOccupied.map((m) => (
                            <tr
                              key={m.bookingId}
                              onClick={() => setSelectedBookingId(m.bookingId)}
                              className="hover:bg-slate-50 cursor-pointer"
                            >
                              <td className="px-3 py-2 text-center font-bold">{m.slNo}</td>
                              <td className="px-3 py-2 text-center font-extrabold">{m.villaNo}</td>
                              <td className="px-3 py-2 font-semibold">{m.name}</td>
                              <td className="px-3 py-2 text-center">{m.genderCode}</td>
                              <td className="px-3 py-2 text-center font-bold">{m.pax}</td>
                              <td className="px-3 py-2">{m.nation}</td>
                              <td className="px-3 py-2 text-center">{m.occDateLabel}</td>
                              <td className="px-3 py-2 text-center">{m.depDateLabel}</td>
                              <td className="px-3 py-2 font-semibold text-indigo-700">{m.designation}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="rounded-2xl bg-white border border-slate-200/80 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                    <div>
                      <h2 className="text-sm font-bold text-slate-900">
                        30-Day Occupancy % &amp; Nightly Room Revenue
                      </h2>
                      <p className="text-xs text-slate-500">
                        Last 20 nights actual + Today + Next 9 nights on the books
                      </p>
                    </div>
                  </div>
                  <div className="h-72 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart
                        data={report.extendedTrend30d}
                        margin={{ top: 10, right: 12, left: -12, bottom: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eef2f6" />
                        <XAxis dataKey="shortLabel" tick={{ fontSize: 10, fill: "#64748b" }} />
                        <YAxis
                          yAxisId="left"
                          domain={[0, 100]}
                          tick={{ fontSize: 10, fill: "#64748b" }}
                          tickFormatter={(v) => `${v}%`}
                        />
                        <YAxis
                          yAxisId="right"
                          orientation="right"
                          tick={{ fontSize: 10, fill: "#059669" }}
                          tickFormatter={(v) => formatInrCompact(v)}
                        />
                        <Tooltip content={<OccupancyTrendTooltip />} />
                        <ReferenceLine yAxisId="left" x="Now" stroke="#94a3b8" strokeDasharray="4 4" />
                        <Bar
                          yAxisId="left"
                          dataKey="occupancyPct"
                          radius={[4, 4, 0, 0]}
                          maxBarSize={20}
                        >
                          {report.extendedTrend30d.map((entry, idx) => (
                            <Cell
                              key={idx}
                              fill={
                                entry.kind === "now"
                                  ? "#059669"
                                  : entry.kind === "forecast"
                                  ? "#a5b4fc"
                                  : "#2563eb"
                              }
                            />
                          ))}
                        </Bar>
                        <Line
                          yAxisId="right"
                          type="monotone"
                          dataKey="roomRevenue"
                          stroke="#059669"
                          strokeWidth={2}
                          dot={false}
                        />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {/* Category Occupancy */}
                  <div className="rounded-2xl bg-white border border-slate-200/80 p-5">
                    <h3 className="text-sm font-bold text-slate-900 mb-3">
                      Occupancy by Room Category ({report.asOfLabel})
                    </h3>
                    <div className="space-y-3">
                      {report.categoryOccupancy.map((c) => (
                        <div key={c.category} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-slate-800">{c.category}</span>
                            <span className="text-slate-600">
                              <strong className="text-slate-900">{c.occupiedRooms}</strong> / {c.totalRooms} rooms (
                              {c.occupancyPct}%) ·{" "}
                              <span className="text-emerald-700 font-semibold">
                                {formatInrCompact(c.revenue)}
                              </span>
                            </span>
                          </div>
                          <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-indigo-600"
                              style={{ width: `${Math.min(100, c.occupancyPct)}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Booking Channel / Source Mix */}
                  <div className="rounded-2xl bg-white border border-slate-200/80 p-5">
                    <h3 className="text-sm font-bold text-slate-900 mb-3">
                      Active Stay Channel / Source Mix
                    </h3>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead className="text-[10px] uppercase text-slate-500 border-b border-slate-100">
                          <tr>
                            <th className="py-2 text-left">Source</th>
                            <th className="py-2 text-right">Bookings</th>
                            <th className="py-2 text-right">Guests</th>
                            <th className="py-2 text-right">Total Value</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {report.sourceMix.map((s) => (
                            <tr key={s.source}>
                              <td className="py-2.5 font-semibold text-slate-800">{s.source}</td>
                              <td className="py-2.5 text-right">{s.bookings}</td>
                              <td className="py-2.5 text-right">{s.guests}</td>
                              <td className="py-2.5 text-right font-bold text-emerald-700">
                                {formatInrCompact(s.revenue)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              </div>
              );
            })()}

            {/* ============================================================
                TAB 5: GUEST ALERTS
            ============================================================ */}
            {activeTab === "guest_alerts" && (
              <div className="space-y-4">
                <div className="rounded-2xl bg-white border border-slate-200/80 p-4 flex flex-wrap items-center gap-2">
                  {[
                    "all",
                    "Overdue Checkout",
                    "Payment Pending",
                    "Verification Pending",
                    "Special Request",
                    "VIP / Repeat",
                  ].map((cat) => {
                    const count =
                      cat === "all"
                        ? report.guestAlerts.length
                        : report.guestAlerts.filter((a) => a.category === cat).length;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setAlertCategoryFilter(cat)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                          alertCategoryFilter === cat
                            ? "bg-indigo-600 text-white"
                            : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                        }`}
                      >
                        {cat === "all" ? "All Alerts" : cat} ({count})
                      </button>
                    );
                  })}
                </div>

                <div className="rounded-2xl bg-white border border-slate-200/80 divide-y divide-slate-100 overflow-hidden">
                  {filteredAlerts.length === 0 ? (
                    <div className="p-12 text-center">
                      <CheckCircle2 className="h-8 w-8 text-emerald-500 mx-auto mb-2" />
                      <p className="text-sm font-semibold text-slate-800">All clear!</p>
                      <p className="text-xs text-slate-500">
                        No active alerts matching this filter for {report.asOfLabel}.
                      </p>
                    </div>
                  ) : (
                    filteredAlerts.map((alert) => {
                      const sevStyle = {
                        critical: "bg-rose-100 text-rose-700 border-rose-200",
                        warning: "bg-amber-100 text-amber-800 border-amber-200",
                        info: "bg-indigo-100 text-indigo-700 border-indigo-200",
                      }[alert.severity];
                      return (
                        <button
                          key={alert.id}
                          type="button"
                          onClick={() => setSelectedBookingId(alert.bookingId)}
                          className="w-full px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-left hover:bg-slate-50 transition-colors"
                        >
                          <div className="flex items-start gap-3 min-w-0">
                            <span
                              className={`shrink-0 rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase ${sevStyle}`}
                            >
                              {alert.category}
                            </span>
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-slate-900">
                                {alert.guestName}{" "}
                                <span className="font-normal text-slate-500">
                                  · {alert.bookingId} · Room {alert.roomNumber}
                                </span>
                              </p>
                              <p className="text-xs text-slate-600 mt-0.5">{alert.detail}</p>
                            </div>
                          </div>
                          <span className="text-[11px] font-semibold text-indigo-600">
                            Inspect →
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {/* ============================================================
                TAB 6: OCCUPANCY CALENDAR (14-Day Room × Date Matrix)
            ============================================================ */}
            {activeTab === "occupancy_calendar" && (
              <div className="rounded-2xl bg-white border border-slate-200/80 overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">
                      14-Day Room Occupancy Calendar
                    </h2>
                    <p className="text-xs text-slate-500">
                      Click any occupied cell to inspect the reservation
                    </p>
                  </div>
                  <div className="flex items-center gap-3 text-[11px] text-slate-600">
                    <span className="inline-flex items-center gap-1">
                      <span className="h-3 w-3 rounded bg-teal-500" /> Occupied
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="h-3 w-3 rounded bg-emerald-100 border border-emerald-300" /> Today
                    </span>
                  </div>
                </div>
                <div className="overflow-x-auto max-h-[620px]">
                  <table className="w-full text-[11px] border-collapse">
                    <thead className="sticky top-0 z-20 bg-slate-50 border-b border-slate-200">
                      <tr>
                        <th className="sticky left-0 z-30 bg-slate-50 px-3 py-2 text-left font-bold text-slate-700 border-r border-slate-200 min-w-[130px]">
                          Room
                        </th>
                        {report.calendarDates.map((d) => (
                          <th
                            key={d.dateKey}
                            className={`px-2 py-2 text-center font-semibold min-w-[68px] border-r border-slate-100 ${
                              d.isToday
                                ? "bg-emerald-50 text-emerald-800 font-extrabold"
                                : "text-slate-600"
                            }`}
                          >
                            <div>{d.dayName}</div>
                            <div className="text-[10px]">{d.label}</div>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {report.calendarRows.map((row) => (
                        <tr key={row.roomNumber} className="hover:bg-slate-50/60">
                          <td className="sticky left-0 z-10 bg-white px-3 py-2 border-r border-slate-200">
                            <div className="font-bold text-slate-900">{row.roomNumber}</div>
                            <div className="text-[10px] text-slate-400 truncate max-w-[120px]">
                              {row.roomCategory}
                            </div>
                          </td>
                          {report.calendarDates.map((d) => {
                            const b = row.cells[d.dateKey];
                            return (
                              <td
                                key={d.dateKey}
                                className={`p-1 border-r border-slate-100 text-center ${
                                  d.isToday ? "bg-emerald-50/40" : ""
                                }`}
                              >
                                {b ? (
                                  <button
                                    type="button"
                                    onClick={() => setSelectedBookingId(b.bookingId)}
                                    title={`${b.guestName} (${b.bookingId}) · ${b.pax} pax · ${b.checkInKey} to ${b.checkOutKey}`}
                                    className="w-full rounded-md bg-teal-600 hover:bg-teal-700 text-white px-1.5 py-1 text-[10px] font-semibold truncate transition-colors"
                                  >
                                    {b.guestName.split(" ")[0]}
                                  </button>
                                ) : (
                                  <span className="text-slate-200">·</span>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* ============================================================
                TAB 7: PROGRAMME & MEAL PLAN (KTAHV Ayurvedic Packages)
            ============================================================ */}
            {activeTab === "programme_mix" && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div className="lg:col-span-2 rounded-2xl bg-white border border-slate-200/80 overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
                    <div>
                      <h2 className="text-sm font-bold text-slate-900">
                        Active Ayurvedic Programmes &amp; Packages
                      </h2>
                      <p className="text-xs text-slate-500">
                        In-house &amp; arriving guests grouped by treatment / meal plan package
                      </p>
                    </div>
                    <Sparkles className="h-4 w-4 text-teal-600" />
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 text-[10px] uppercase text-slate-500">
                        <tr>
                          <th className="px-4 py-2.5 text-left">Programme / Package</th>
                          <th className="px-4 py-2.5 text-right">Bookings</th>
                          <th className="px-4 py-2.5 text-right">Adults</th>
                          <th className="px-4 py-2.5 text-right">Children</th>
                          <th className="px-4 py-2.5 text-right">Total Guests</th>
                          <th className="px-4 py-2.5 text-right">Package Value</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {report.programmeMix.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                              No active programmes for {report.asOfLabel}.
                            </td>
                          </tr>
                        ) : (
                          report.programmeMix.map((p) => (
                            <tr key={p.programme}>
                              <td className="px-4 py-2.5 font-semibold text-slate-900">
                                {p.programme}
                              </td>
                              <td className="px-4 py-2.5 text-right">{p.bookings}</td>
                              <td className="px-4 py-2.5 text-right">{p.adults}</td>
                              <td className="px-4 py-2.5 text-right">{p.children}</td>
                              <td className="px-4 py-2.5 text-right font-bold text-indigo-700">
                                {p.guests}
                              </td>
                              <td className="px-4 py-2.5 text-right font-bold text-emerald-700">
                                {formatInrCompact(p.revenue)}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="rounded-2xl bg-white border border-slate-200/80 p-5">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-sm font-bold text-slate-900">Purpose of Stay</h3>
                    <Users className="h-4 w-4 text-indigo-600" />
                  </div>
                  <div className="space-y-3">
                    {report.purposeMix.map((pm) => (
                      <div
                        key={pm.purpose}
                        className="flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs"
                      >
                        <span className="font-semibold text-slate-800">{pm.purpose}</span>
                        <span className="text-slate-600">
                          <strong className="text-slate-900">{pm.guests}</strong> pax ({pm.bookings})
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* ============================================================
                TAB 8: TARIFF & COLLECTION CHECK
            ============================================================ */}
            {activeTab === "tariff_check" && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                  <div className="rounded-xl bg-white border border-slate-200/80 p-3.5">
                    <p className="text-[10px] font-bold uppercase text-slate-500">Gross Tariff</p>
                    <p className="text-lg font-extrabold text-slate-900 mt-0.5">
                      {formatInrCompact(report.tariffAuditTotals.totalBeforeDiscount)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-white border border-slate-200/80 p-3.5">
                    <p className="text-[10px] font-bold uppercase text-slate-500">Total Discount</p>
                    <p className="text-lg font-extrabold text-amber-600 mt-0.5">
                      {formatInrCompact(report.tariffAuditTotals.totalDiscount)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-white border border-slate-200/80 p-3.5">
                    <p className="text-[10px] font-bold uppercase text-slate-500">Net Invoice</p>
                    <p className="text-lg font-extrabold text-indigo-700 mt-0.5">
                      {formatInrCompact(report.tariffAuditTotals.totalInvoice)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-white border border-slate-200/80 p-3.5">
                    <p className="text-[10px] font-bold uppercase text-slate-500">Collected</p>
                    <p className="text-lg font-extrabold text-emerald-700 mt-0.5">
                      {formatInrCompact(report.tariffAuditTotals.totalCollected)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-white border border-slate-200/80 p-3.5">
                    <p className="text-[10px] font-bold uppercase text-slate-500">Pending Balance</p>
                    <p className="text-lg font-extrabold text-rose-600 mt-0.5">
                      {formatInrCompact(report.tariffAuditTotals.totalPending)}
                    </p>
                  </div>
                </div>

                <div className="rounded-2xl bg-white border border-slate-200/80 overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={tariffOnlyPending}
                        onChange={(e) => setTariffOnlyPending(e.target.checked)}
                        className="rounded border-slate-300"
                      />
                      Show only pending balances ({report.tariffAuditTotals.pendingPaymentCount})
                    </label>
                    <div className="relative w-full sm:w-64">
                      <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <Input
                        value={tariffSearch}
                        onChange={(e) => setTariffSearch(e.target.value)}
                        placeholder="Search booking, guest, room..."
                        className="h-8 pl-8 text-xs"
                      />
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 text-[10px] uppercase text-slate-500">
                        <tr>
                          <th className="px-4 py-2.5 text-left">Booking</th>
                          <th className="px-4 py-2.5 text-left">Guest &amp; Room</th>
                          <th className="px-4 py-2.5 text-right">Nights</th>
                          <th className="px-4 py-2.5 text-right">Nightly ADR</th>
                          <th className="px-4 py-2.5 text-right">Discount</th>
                          <th className="px-4 py-2.5 text-right">Net Invoice</th>
                          <th className="px-4 py-2.5 text-right">Collected</th>
                          <th className="px-4 py-2.5 text-right">Balance</th>
                          <th className="px-4 py-2.5 text-center">Accounts</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredTariffRows.map((r) => (
                          <tr
                            key={r.bookingId}
                            onClick={() => setSelectedBookingId(r.bookingId)}
                            className="hover:bg-indigo-50/40 cursor-pointer"
                          >
                            <td className="px-4 py-2.5 font-bold text-indigo-700 whitespace-nowrap">
                              {r.bookingId}
                            </td>
                            <td className="px-4 py-2.5">
                              <div className="font-semibold text-slate-900">{r.guestName}</div>
                              <div className="text-[10px] text-slate-500">
                                Room {r.primaryRoom} · {r.roomCategory}
                              </div>
                            </td>
                            <td className="px-4 py-2.5 text-right">{r.nights}</td>
                            <td className="px-4 py-2.5 text-right font-medium">
                              {formatInrFull(r.nightlyRateInr)}
                            </td>
                            <td className="px-4 py-2.5 text-right text-amber-700">
                              {r.discountPercent > 0 ? `${r.discountPercent}%` : "-"}
                            </td>
                            <td className="px-4 py-2.5 text-right font-semibold">
                              {formatInrFull(r.totalAmountInr)}
                            </td>
                            <td className="px-4 py-2.5 text-right font-semibold text-emerald-700">
                              {formatInrFull(r.receivedInr)}
                            </td>
                            <td
                              className={`px-4 py-2.5 text-right font-bold ${
                                r.pendingInr > 100 ? "text-rose-600" : "text-emerald-600"
                              }`}
                            >
                              {r.pendingInr > 100 ? formatInrFull(r.pendingInr) : "Settled"}
                            </td>
                            <td className="px-4 py-2.5 text-center">
                              <span
                                className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                  (r.booking.accountsVerifyStatus || "").toLowerCase() === "pending"
                                    ? "bg-amber-100 text-amber-800"
                                    : "bg-emerald-100 text-emerald-800"
                                }`}
                              >
                                {r.booking.accountsVerifyStatus || "Pending"}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* ── Collections Today Modal ─────────────────────────────────────── */}
      {showCollectionsModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          onClick={() => setShowCollectionsModal(false)}
        >
          <div
            className="w-full max-w-3xl max-h-[80vh] rounded-2xl bg-white shadow-2xl overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Collections Recorded — {report.asOfLabel}
                </h3>
                <p className="text-xs text-slate-500">
                  Total {formatInrFull(report.collectionsTodayInr)} across{" "}
                  {report.collectionsTodayCount} receipts
                </p>
              </div>
              <Button size="sm" variant="outline" onClick={() => setShowCollectionsModal(false)}>
                Close
              </Button>
            </div>
            <div className="flex-1 overflow-auto">
              {report.collectionsTodayDetails.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-400">
                  No payment receipts recorded on {report.asOfLabel}.
                </div>
              ) : (
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 sticky top-0">
                    <tr>
                      <th className="px-4 py-2.5 text-left">Booking</th>
                      <th className="px-4 py-2.5 text-left">Guest</th>
                      <th className="px-4 py-2.5 text-left">Type</th>
                      <th className="px-4 py-2.5 text-left">Mode / Receipt</th>
                      <th className="px-4 py-2.5 text-right">Amount (INR)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {report.collectionsTodayDetails.map((c, i) => (
                      <tr key={`${c.bookingId}-${i}`}>
                        <td className="px-4 py-2.5 font-bold text-indigo-700">{c.bookingId}</td>
                        <td className="px-4 py-2.5 font-medium text-slate-800">{c.guestName}</td>
                        <td className="px-4 py-2.5 capitalize">{c.kind}</td>
                        <td className="px-4 py-2.5 text-slate-600">
                          {c.paymentMode} · {c.receiptNumber}
                        </td>
                        <td className="px-4 py-2.5 text-right font-bold text-emerald-700">
                          {formatInrFull(c.amountInr)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── Instant Live Booking & Room Inspector Modal (MySQL-backed) ─── */}
      {selectedBookingId && (() => {
        const summary =
          report.departuresList.find((s) => s.bookingId === selectedBookingId) ||
          report.inHouseList.find((s) => s.bookingId === selectedBookingId) ||
          report.arrivalsToday.find((s) => s.bookingId === selectedBookingId) ||
          report.roomBoard.find((t) => t.currentBooking?.bookingId === selectedBookingId)?.currentBooking ||
          report.roomBoard.find((t) => t.arrivingBooking?.bookingId === selectedBookingId)?.arrivingBooking ||
          report.tariffAuditRows.find((s) => s.bookingId === selectedBookingId) ||
          null;
        const rawBooking =
          summary?.booking ||
          bookings.find((b) => b.bookingId === selectedBookingId || b.id === selectedBookingId) ||
          null;

        const guestName = summary?.guestName || rawBooking?.guestName || "Guest";
        const roomLabel = summary?.primaryRoom || rawBooking?.roomNumber || "Unassigned";
        const roomCat = summary?.roomCategory || rawBooking?.roomCategory || rawBooking?.roomType || "-";
        const checkIn = summary ? formatDisplayDate(summary.checkInKey) : (rawBooking?.checkIn || "-");
        const checkOut = summary ? formatDisplayDate(summary.checkOutKey) : (rawBooking?.checkOut || "-");
        const totalInr = summary ? summary.totalAmountInr : Number(rawBooking?.amount || 0);
        const receivedInr = summary ? summary.receivedInr : Number(rawBooking?.amountRecieved || 0);
        const pendingInr = summary ? summary.pendingInr : Math.max(0, totalInr - receivedInr);
        const piLink = rawBooking?.piLink;
        const mobile = rawBooking?.mobile || "-";
        const email = rawBooking?.email || "-";

        return (
          <div
            className="fixed inset-0 z-[9999] bg-slate-900/60 backdrop-blur-[1px] flex items-center justify-center p-4"
            onClick={() => setSelectedBookingId(null)}
          >
            <div
              className="w-full max-w-2xl max-h-[88vh] rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div
                className={`px-5 py-4 border-b flex flex-wrap items-center justify-between gap-3 ${
                  summary?.isOverdueCheckout
                    ? "bg-rose-50 border-rose-200"
                    : "bg-indigo-50/70 border-indigo-100"
                }`}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-white border border-slate-200 px-2 py-0.5 text-xs font-extrabold text-indigo-700">
                      {selectedBookingId}
                    </span>
                    <span className="rounded-md bg-slate-900 text-white px-2 py-0.5 text-xs font-bold">
                      Room {roomLabel}
                    </span>
                    {summary?.isOverdueCheckout && (
                      <span className="rounded-full bg-rose-600 text-white px-2.5 py-0.5 text-[11px] font-bold">
                        Overdue ({summary.overdueDays}d)
                      </span>
                    )}
                    {summary?.isCheckedOut && (
                      <span className="rounded-full bg-blue-600 text-white px-2.5 py-0.5 text-[11px] font-bold">
                        Checked Out
                      </span>
                    )}
                    {summary && !summary.isOverdueCheckout && !summary.isCheckedOut && summary.isCheckedIn && (
                      <span className="rounded-full bg-emerald-600 text-white px-2.5 py-0.5 text-[11px] font-bold">
                        Checked In
                      </span>
                    )}
                  </div>
                  <h3 className="text-base font-extrabold text-slate-900 mt-1.5 truncate">
                    {guestName}
                  </h3>
                  <p className="text-xs text-slate-600">
                    {roomCat} · {summary?.pax ?? 1} pax · {summary?.country || rawBooking?.country || "India"}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setSelectedBookingId(null)}
                  className="bg-white"
                >
                  Close
                </Button>
              </div>

              {/* Body */}
              <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-3">
                    <p className="text-[10px] font-bold uppercase text-slate-500">Check-In</p>
                    <p className="font-bold text-slate-900 mt-0.5">{checkIn}</p>
                  </div>
                  <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-3">
                    <p className="text-[10px] font-bold uppercase text-slate-500">Check-Out</p>
                    <p className={`font-bold mt-0.5 ${summary?.isOverdueCheckout ? "text-rose-600" : "text-slate-900"}`}>
                      {checkOut}
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-3">
                    <p className="text-[10px] font-bold uppercase text-slate-500">Nights</p>
                    <p className="font-bold text-slate-900 mt-0.5">{summary?.nights ?? "-"}</p>
                  </div>
                  <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-3">
                    <p className="text-[10px] font-bold uppercase text-slate-500">Booking Agent</p>
                    <p className="font-bold text-slate-900 mt-0.5 truncate">
                      {summary?.agent || rawBooking?.bookingTakenBy || "-"}
                    </p>
                  </div>
                </div>

                {/* Financial Summary */}
                <div className="grid grid-cols-3 gap-3">
                  <div className="rounded-xl border border-slate-200 p-3">
                    <p className="text-[10px] font-bold uppercase text-slate-500">Invoice Total</p>
                    <p className="text-sm font-extrabold text-slate-900 mt-0.5">
                      {formatInrFull(totalInr)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3">
                    <p className="text-[10px] font-bold uppercase text-emerald-700">Collected</p>
                    <p className="text-sm font-extrabold text-emerald-700 mt-0.5">
                      {formatInrFull(receivedInr)}
                    </p>
                  </div>
                  <div
                    className={`rounded-xl border p-3 ${
                      pendingInr > 100
                        ? "border-rose-200 bg-rose-50/50"
                        : "border-emerald-200 bg-emerald-50/40"
                    }`}
                  >
                    <p className="text-[10px] font-bold uppercase text-slate-600">Pending Balance</p>
                    <p
                      className={`text-sm font-extrabold mt-0.5 ${
                        pendingInr > 100 ? "text-rose-600" : "text-emerald-700"
                      }`}
                    >
                      {pendingInr > 100 ? formatInrFull(pendingInr) : "Settled"}
                    </p>
                  </div>
                </div>

                {/* Guest & Programme Details */}
                <div className="rounded-xl border border-slate-200 divide-y divide-slate-100">
                  <div className="px-3.5 py-2.5 flex justify-between gap-4">
                    <span className="text-slate-500 shrink-0">Contact</span>
                    <span className="font-semibold text-slate-900 text-right min-w-0 break-words">
                      {mobile} {email !== "-" ? `· ${email}` : ""}
                    </span>
                  </div>
                  <div className="px-3.5 py-2.5 flex justify-between gap-4">
                    <span className="text-slate-500 shrink-0">Programme / Package</span>
                    <span className="font-semibold text-slate-900 text-right min-w-0 break-words">
                      {summary?.programmeName || rawBooking?.programmeName || "-"}
                    </span>
                  </div>
                  <div className="px-3.5 py-2.5 flex justify-between gap-4">
                    <span className="text-slate-500 shrink-0">Accounts / Front Office Status</span>
                    <span className="font-semibold text-slate-900 text-right min-w-0 break-words">
                      Accounts: {rawBooking?.accountsVerifyStatus || "Pending"} · FO:{" "}
                      {rawBooking?.frontOfficeStatus || "Pending"}
                    </span>
                  </div>
                  <div className="px-3.5 py-2.5 flex justify-between gap-4">
                    <span className="text-slate-500 shrink-0">Source</span>
                    <span className="font-semibold text-slate-900 text-right min-w-0 break-words">
                      {summary?.source || rawBooking?.bSource || rawBooking?.source || "-"}
                    </span>
                  </div>
                  {summary && summary.specialRequests.length > 0 && (
                    <div className="px-3.5 py-2.5 flex justify-between gap-4 bg-amber-50/50">
                      <span className="text-amber-800 font-semibold shrink-0">Special Requests</span>
                      <span className="font-semibold text-amber-950 text-right min-w-0 break-words">
                        {summary.specialRequests.join(" · ")}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Footer Actions */}
              <div className="px-5 py-3 border-t border-slate-100 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {piLink && (
                    <a
                      href={piLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 text-xs font-semibold transition-colors"
                    >
                      View PI
                    </a>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const id = selectedBookingId;
                      setSelectedBookingId(null);
                      setPmsPopupBookingId(id);
                    }}
                    className="h-8 text-xs font-semibold bg-white"
                  >
                    Open Full PMS Sheet
                  </Button>
                </div>
                <Button size="sm" variant="outline" onClick={() => setSelectedBookingId(null)} className="h-8 text-xs bg-white">
                  Close
                </Button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ── Optional Legacy PMS Detail Popup ───────────────────────────── */}
      {pmsPopupBookingId && (
        <BookingDetailPopup
          isOpen={true}
          onClose={() => setPmsPopupBookingId(null)}
          bookingId={pmsPopupBookingId}
        />
      )}
    </div>
  );
}
