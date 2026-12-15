import type { Booking } from "@/hooks/use-fms-bookings";
import { CONVERSION_RATES, isBookingCancelled } from "@/lib/ltv";

export interface RoomMasterItem {
  roomNumber: string;
  roomCategory: string;
  bedCategory: string;
  shortForm: string;
  maxCapacityAdult: number;
}

export interface OperationsBookingSummary {
  booking: Booking;
  bookingId: string;
  guestName: string;
  roomNumbers: string[];
  primaryRoom: string;
  roomType: string;
  roomCategory: string;
  checkInKey: string;
  checkOutKey: string;
  nights: number;
  pax: number;
  adults: number;
  children: number;
  male: number;
  female: number;
  agent: string;
  country: string;
  isForeign: boolean;
  guestType: string;
  programmeName: string;
  purposeOfStay: string;
  source: string;
  totalAmountInr: number;
  beforeDiscountInr: number;
  discountInr: number;
  discountPercent: number;
  receivedInr: number;
  pendingInr: number;
  nightlyRateInr: number;
  isCheckedIn: boolean;
  isCheckedOut: boolean;
  isOverdueCheckout: boolean;
  overdueDays: number;
  isVipOrRepeat: boolean;
  isGroup: boolean;
  specialRequests: string[];
}

export interface DailyTrendPoint {
  dateKey: string;
  shortLabel: string;
  fullLabel: string;
  occupiedRooms: number;
  totalRooms: number;
  occupancyPct: number;
  guests: number;
  arrivals: number;
  departures: number;
  roomRevenue: number;
  adr: number;
  revpar: number;
  kind: "actual" | "now" | "forecast";
}

export interface RoomBoardTile {
  roomNumber: string;
  roomCategory: string;
  bedCategory: string;
  maxCapacityAdult: number;
  status: "occupied" | "vacant" | "arrival_due" | "departure_due" | "checked_out" | "overdue";
  currentBooking?: OperationsBookingSummary;
  arrivingBooking?: OperationsBookingSummary;
}

export interface GuestAlertItem {
  id: string;
  severity: "critical" | "warning" | "info";
  category: "Overdue Checkout" | "Payment Pending" | "Verification Pending" | "Special Request" | "VIP / Repeat";
  bookingId: string;
  guestName: string;
  roomNumber: string;
  detail: string;
  booking: Booking;
}

export interface MixBucket {
  label: string;
  count: number;
  pct: number;
  color: string;
}

export interface CollectionTodayDetail {
  bookingId: string;
  guestName: string;
  amountInr: number;
  currency: string;
  paymentMode: string;
  receiptNumber: string;
  collectedBy: string;
  kind: "advance" | "bill";
}

export interface MonthDaySummary {
  dateKey: string;
  dayNumber: number;
  weekday: string;
  occupiedRooms: number;
  occupancyPct: number;
  arrivals: number;
  departures: number;
  isToday: boolean;
  isPast: boolean;
  isFuture: boolean;
}

export interface DailyOccupancySheetRow {
  slNo: number | null;
  villaNo: string;
  isCompanionRow: boolean;
  bookingId: string;
  ipId: string;
  patientName: string;
  genderCode: string;
  pax: number;
  bystanderName: string;
  bystanderPax: number | "";
  nation: string;
  admissionLabel: string;
  dischargeLabel: string;
  treatmentPackageCode: string;
  treatmentPackageFull: string;
  company: string;
  advanceCollectedLabel: string;
  invoiceLabel: string;
  balanceToCollectLabel: string;
  pendingInr: number;
  remarks: string;
}

export interface DailyOccupancyManagementRow {
  slNo: number;
  villaNo: string;
  bookingId: string;
  name: string;
  genderCode: string;
  pax: number;
  nation: string;
  occDateLabel: string;
  depDateLabel: string;
  designation: string;
}

export interface DailyOccupancySheetData {
  stayingInPatients: DailyOccupancySheetRow[];
  expectedDischarges: DailyOccupancySheetRow[];
  expectedAdmissions: DailyOccupancySheetRow[];
  managementOccupied: DailyOccupancyManagementRow[];
  totals: {
    stayingRooms: number;
    totalInPatients: number;
    totalBystanders: number;
    expectedDischargesRooms: number;
    expectedDischargesPax: number;
    expectedAdmissionsRooms: number;
    expectedAdmissionsPax: number;
    closingInPatients: number;
    mtdInPatients: number;
    mtdBookings: number;
  };
}

export interface OperationsReportData {
  asOfKey: string;
  asOfLabel: string;
  dayBeforeKey: string;
  totalRooms: number;
  roomMasterSource: "ktahv_room" | "bookings_derived";

  // Row 1 KPIs
  occupiedRoomsNow: number;
  occupancyPctNow: number;
  unassignedOccupiedCount: number;
  inHouseBookingsCount: number;
  inHouseGuestsCount: number;
  overdueCheckoutsCount: number;
  arrivalsExpectedCount: number;
  arrivalsCheckedInCount: number;
  departuresDueTodayCount: number;
  departuresTotalCount: number;
  expectedClosingRooms: number;
  expectedClosingPct: number;
  stayingThroughRooms: number;
  toArriveRooms: number;
  occupancySparkline: number[];

  // Row 2 KPIs
  roomRevenueToday: number;
  roomRevenueYesterday: number;
  roomRevenueDeltaPct: number | null;
  roomsSoldToday: number;
  revenueSparkline: number[];
  adrToday: number;
  adrYesterday: number;
  adrDeltaPct: number | null;
  revparToday: number;
  collectionsTodayInr: number;
  collectionsTodayCount: number;
  collectionsBillsCount: number;
  collectionsAdvancesCount: number;
  collectionsTodayDetails: CollectionTodayDetail[];

  // Row 3: Room Status & Occupancy Trend
  roomStatusCounts: {
    occupied: number;
    vacant: number;
    checkedOut: number;
    departureDue: number;
    unassignedOrOverdue: number;
  };
  occupancyTrend: DailyTrendPoint[];
  extendedTrend30d: DailyTrendPoint[];

  // Row 4: Arrivals, Departures, Guest Mix
  arrivalsToday: OperationsBookingSummary[];
  departuresList: OperationsBookingSummary[];
  inHouseList: OperationsBookingSummary[];
  guestTypeMix: MixBucket[];
  nationalityMix: {
    domesticGuests: number;
    foreignGuests: number;
    domesticPct: number;
    foreignPct: number;
    topForeignCountries: Array<{ country: string; guests: number }>;
  };

  // Sub-tabs data
  roomBoard: RoomBoardTile[];
  categoryOccupancy: Array<{
    category: string;
    totalRooms: number;
    occupiedRooms: number;
    occupancyPct: number;
    revenue: number;
  }>;
  sourceMix: Array<{
    source: string;
    bookings: number;
    guests: number;
    revenue: number;
  }>;
  guestAlerts: GuestAlertItem[];
  calendarDates: Array<{ dateKey: string; label: string; dayName: string; isToday: boolean }>;
  calendarRows: Array<{
    roomNumber: string;
    roomCategory: string;
    cells: Record<string, OperationsBookingSummary | null>;
  }>;
  programmeMix: Array<{
    programme: string;
    bookings: number;
    guests: number;
    adults: number;
    children: number;
    revenue: number;
  }>;
  purposeMix: Array<{
    purpose: string;
    bookings: number;
    guests: number;
  }>;
  tariffAuditRows: OperationsBookingSummary[];
  tariffAuditTotals: {
    totalBeforeDiscount: number;
    totalDiscount: number;
    totalInvoice: number;
    totalCollected: number;
    totalPending: number;
    unverifiedAccountsCount: number;
    pendingPaymentCount: number;
  };
  monthLabel: string;
  monthKey: string;
  monthDays: MonthDaySummary[];
  dailyOccupancySheet: DailyOccupancySheetData;
}

// ─── Date Utilities (Calendar-safe, IST-aligned) ──────────────────────────────

const MONTH_MAP: Record<string, number> = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
};

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function getTodayIstKey(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === "year")?.value ?? "2026";
  const m = parts.find((p) => p.type === "month")?.value ?? "01";
  const d = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${y}-${m}-${d}`;
}

export function toDateKey(raw: unknown): string {
  if (!raw) return "";
  if (raw instanceof Date) {
    if (isNaN(raw.getTime())) return "";
    return `${raw.getFullYear()}-${pad2(raw.getMonth() + 1)}-${pad2(raw.getDate())}`;
  }
  const s = String(raw).trim();
  if (!s || s === "-" || s.toLowerCase() === "null" || s.toLowerCase() === "undefined") return "";

  // 1. YYYY-MM-DD (or ISO string)
  const isoMatch = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${pad2(Number(isoMatch[2]))}-${pad2(Number(isoMatch[3]))}`;
  }

  // 2. DD/MM/YYYY or DD-MM-YYYY (with optional time)
  const dmyMatch = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    const year = Number(dmyMatch[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${pad2(month)}-${pad2(day)}`;
    }
  }

  // 3. "29 November 2026" or "29 Nov 2026"
  const textMatch = s.match(/^(\d{1,2})\s+([A-Za-z]+),?\s+(\d{4})/);
  if (textMatch) {
    const day = Number(textMatch[1]);
    const month = MONTH_MAP[textMatch[2].toLowerCase()];
    const year = Number(textMatch[3]);
    if (month && day >= 1 && day <= 31) {
      return `${year}-${pad2(month)}-${pad2(day)}`;
    }
  }

  // 4. "November 29, 2026"
  const mdyText = s.match(/^([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})/);
  if (mdyText) {
    const month = MONTH_MAP[mdyText[1].toLowerCase()];
    const day = Number(mdyText[2]);
    const year = Number(mdyText[3]);
    if (month && day >= 1 && day <= 31) {
      return `${year}-${pad2(month)}-${pad2(day)}`;
    }
  }

  // Fallback JS Date
  const parsed = new Date(s);
  if (!isNaN(parsed.getTime())) {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(parsed);
    const y = parts.find((p) => p.type === "year")?.value;
    const m = parts.find((p) => p.type === "month")?.value;
    const d = parts.find((p) => p.type === "day")?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  }
  return "";
}

export function addDaysToKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

export function diffDaysKeys(startKey: string, endKey: string): number {
  if (!startKey || !endKey) return 0;
  const [y1, m1, d1] = startKey.split("-").map(Number);
  const [y2, m2, d2] = endKey.split("-").map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((t2 - t1) / 86400000);
}

export function formatDisplayDate(dateKey: string): string {
  if (!dateKey) return "-";
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function formatShortDDMMYYYY(dateKey: string): string {
  if (!dateKey) return "-";
  const [y, m, d] = dateKey.split("-");
  return `${d}-${m}-${y}`;
}

export function formatSheetDate(dateKey: string): string {
  if (!dateKey) return "-";
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const day = pad2(d);
  const mon = dt.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" });
  const yr = String(y).slice(-2);
  return `${day}-${mon}-${yr}`;
}

export function formatMonthYearLabel(monthKey: string): string {
  const [y, m] = monthKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, 1));
  return dt.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
}

export function shiftMonthKey(monthKey: string, deltaMonths: number): string {
  const [y, m] = monthKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1 + deltaMonths, 1));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}`;
}

function getWeekdayShort(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" });
}

// ─── Numeric & Currency Helpers ───────────────────────────────────────────────

function toNum(v: unknown): number {
  if (v === null || v === undefined || v === "") return 0;
  if (typeof v === "number") return isFinite(v) ? v : 0;
  const n = Number(String(v).replace(/[₹$,\s]/g, ""));
  return isFinite(n) ? n : 0;
}

function toInr(amount: number, currency?: string): number {
  const cur = (currency || "INR").trim().toUpperCase();
  const rate = CONVERSION_RATES[cur] ?? 1;
  return amount * rate;
}

export function formatInrCompact(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? "-" : "";
  if (abs >= 10000000) return `${sign}₹${(abs / 10000000).toFixed(2)} Cr`;
  if (abs >= 100000) return `${sign}₹${(abs / 100000).toFixed(2)} L`;
  if (abs >= 1000) return `${sign}₹${Math.round(abs).toLocaleString("en-IN")}`;
  return `${sign}₹${Math.round(abs).toLocaleString("en-IN")}`;
}

export function formatInrFull(amount: number): string {
  return `₹${Math.round(amount).toLocaleString("en-IN")}`;
}

// ─── Room & Guest Normalization ───────────────────────────────────────────────

function extractRoomNumbers(rawRoom: string | undefined, knownRoomsUpper: Map<string, string>): string[] {
  if (!rawRoom) return [];
  const cleaned = String(rawRoom).trim();
  if (!cleaned || cleaned === "-" || cleaned.toLowerCase() === "tbd" || cleaned.toLowerCase() === "na") {
    return [];
  }
  const tokens = cleaned
    .split(/[,/&+]+/)
    .map((t) => t.trim())
    .filter((t) => t && t !== "-");

  const resolved: string[] = [];
  for (const token of tokens) {
    const upper = token.toUpperCase();
    if (knownRoomsUpper.has(upper)) {
      resolved.push(knownRoomsUpper.get(upper)!);
      continue;
    }
    // Try stripping "-SHORTFORM" or "(...)" suffix (e.g. "101-DLX", "101 (Deluxe)")
    const base = upper.split(/[-(\s]+/)[0]?.trim();
    if (base && knownRoomsUpper.has(base)) {
      resolved.push(knownRoomsUpper.get(base)!);
      continue;
    }
    // Try extracting leading/embedded room number (e.g. "Room 101" / "Villa 12")
    const numMatch = upper.match(/\b([A-Z]?\d+[A-Z]?)\b/);
    if (numMatch && knownRoomsUpper.has(numMatch[1])) {
      resolved.push(knownRoomsUpper.get(numMatch[1])!);
      continue;
    }
    resolved.push(token);
  }
  return Array.from(new Set(resolved));
}

function isForeignGuest(b: Booking): boolean {
  const country = (b.country || b.nationality || "").trim().toLowerCase();
  if (country) {
    if (country === "india" || country === "in" || country === "ind" || country.includes("india")) {
      return false;
    }
    return true;
  }
  const dial = (b.countryCode || "").trim();
  if (dial && dial !== "+91" && dial !== "91") {
    return true;
  }
  return false;
}

function isStageCompleted(stageObj: any, key = "1"): boolean {
  if (!stageObj) return false;
  const entry = stageObj instanceof Map ? stageObj.get(key) : stageObj?.[key];
  if (!entry) return false;
  const actual = typeof entry === "object" ? entry.actual : entry;
  return Boolean(actual && String(actual).trim() !== "" && String(actual).trim() !== "-");
}

function staysOnNight(checkInKey: string, checkOutKey: string, nightKey: string): boolean {
  if (!checkInKey || !checkOutKey) return false;
  if (checkInKey === checkOutKey) return checkInKey === nightKey;
  return checkInKey <= nightKey && checkOutKey > nightKey;
}

const MIX_COLORS = ["#1e3a8a", "#0d9488", "#6366f1", "#f59e0b", "#ec4899", "#64748b"];

// ─── Main Report Builder ──────────────────────────────────────────────────────

export function buildOperationsReport(
  allBookings: Booking[],
  roomMaster: RoomMasterItem[],
  asOfKeyInput?: string
): OperationsReportData {
  const asOfKey = asOfKeyInput && /^\d{4}-\d{2}-\d{2}$/.test(asOfKeyInput)
    ? asOfKeyInput
    : getTodayIstKey();
  const dayBeforeKey = addDaysToKey(asOfKey, -1);

  // 1. Build known room lookup from ktahv_room master
  const knownRoomsUpper = new Map<string, string>();
  const roomMasterMap = new Map<string, RoomMasterItem>();
  for (const rm of roomMaster) {
    const rn = rm.roomNumber.trim();
    if (!rn) continue;
    knownRoomsUpper.set(rn.toUpperCase(), rn);
    roomMasterMap.set(rn, rm);
  }

  // 2. Filter to operationally active bookings (exclude cancelled & auto-released)
  const activeBookings = allBookings.filter(
    (b) => !isBookingCancelled(b) && b.isAutoReleased !== "Auto Released"
  );

  // 3. Summarize each active booking
  const summaries: OperationsBookingSummary[] = [];
  const discoveredRooms = new Map<string, RoomMasterItem>();

  for (const b of activeBookings) {
    const checkInKey = toDateKey(b.checkIn);
    const checkOutKey = toDateKey(b.checkOut);
    if (!checkInKey || !checkOutKey) continue;

    const nights = Math.max(1, diffDaysKeys(checkInKey, checkOutKey));
    const roomNumbers = extractRoomNumbers(b.roomNumber, knownRoomsUpper);
    const primaryRoom = roomNumbers[0] || "Unassigned";

    for (const rn of roomNumbers) {
      if (!roomMasterMap.has(rn) && !discoveredRooms.has(rn)) {
        discoveredRooms.set(rn, {
          roomNumber: rn,
          roomCategory: b.roomCategory || b.roomType || "Standard",
          bedCategory: b.roomType || "",
          shortForm: "",
          maxCapacityAdult: 2,
        });
      }
    }

    const adults = toNum(b.adults);
    const children = toNum(b.children);
    const male = toNum(b.male);
    const female = toNum(b.female);
    const pax = adults + children > 0 ? adults + children : male + female > 0 ? male + female : 1;

    // `b.amount` is already INR-converted by /api/ktahv-bookings
    const totalAmountInr = toNum(b.amount);
    const currency = b.currency || "INR";
    const beforeDiscountInr = b.totalAmountBeforeDiscount
      ? toInr(toNum(b.totalAmountBeforeDiscount), currency)
      : totalAmountInr;
    const discountInr = b.discount ? toInr(toNum(b.discount), currency) : 0;
    const receivedInr = toInr(toNum(b.amountRecieved || b.receivedAmount), currency);
    const pendingInr = Math.max(0, totalAmountInr - receivedInr);
    const nightlyRateInr = totalAmountInr / nights;

    const statusText = `${b.guestStatus || ""} ${b.bookingStatus || ""}`.toLowerCase();
    const hasCheckinDash =
      b.checkinMasterDash === true || String(b.checkinMasterRoomNo ?? "").trim() === "-";

    const isCheckedIn =
      !hasCheckinDash &&
      (b.checkInIdExist === true ||
        Boolean(b.guesttrackerdata?.arrivalstage?.arrival_actual?.trim()) ||
        statusText.includes("checked in") ||
        statusText.includes("checkedin"));

    const explicitCheckedOut =
      hasCheckinDash ||
      isStageCompleted(b.checkOutPersonStage, "1") ||
      Boolean(b.guesttrackerdata?.departurestage?.departure_actual?.trim()) ||
      statusText.includes("checked out") ||
      statusText.includes("checkedout");

    const overdueDays = checkOutKey < asOfKey ? diffDaysKeys(checkOutKey, asOfKey) : 0;

    // Business rule:
    // 1. Entries with '-' in checkinmasterfms are treated as checked out (never overdue).
    // 2. Once checkout date has passed (checkOutKey < asOfKey), auto-checkout & vacate
    //    (ktahv_checkinmasterfms does not carry a separate checkout timestamp).
    const isCheckedOut = explicitCheckedOut || overdueDays > 0;
    const isOverdueCheckout = false;

    const isVipOrRepeat =
      (b.repeat || "").toLowerCase() === "yes" ||
      (b.guestHistory || "").toLowerCase().includes("repeat") ||
      (b.clientCategory || "").toLowerCase().includes("vip");

    const isGroup = (b.groupBooking || "").toLowerCase() === "yes";

    const specialRequests: string[] = [];
    const arrStage: any = b.guesttrackerdata?.arrivalstage;
    const isMeaningfulNote = (val: unknown): string | null => {
      const s = String(val ?? "").trim();
      if (!s) return null;
      if (/^https?:\/\//i.test(s)) return null;
      const lower = s.toLowerCase();
      if (["-", "no", "na", "n/a", "nil", "nill", "none", "nothing", "no need"].includes(lower)) {
        return null;
      }
      return s;
    };
    const srNote = isMeaningfulNote(arrStage?.special_request_or_requirement_noted);
    if (srNote) {
      specialRequests.push(srNote);
    }
    const wcNote = isMeaningfulNote(arrStage?.wheel_chair_requirement_noted);
    if (wcNote) {
      specialRequests.push(wcNote.toLowerCase() === "yes" ? "Wheelchair Required" : `Wheelchair: ${wcNote}`);
    }

    const guestType =
      (b.clientCategory || "").trim() ||
      (b.clientType || "").trim() ||
      (isGroup ? "Group" : isVipOrRepeat ? "Repeat / VIP" : "General");

    summaries.push({
      booking: b,
      bookingId: b.bookingId || b.id,
      guestName: b.guestName || "Guest",
      roomNumbers,
      primaryRoom,
      roomType: b.roomType || b.roomCategory || "Standard",
      roomCategory: b.roomCategory || b.roomType || "Standard",
      checkInKey,
      checkOutKey,
      nights,
      pax,
      adults: adults || pax,
      children,
      male,
      female,
      agent: b.bookingTakenBy || b.assignedTo || "-",
      country: (b.country || b.nationality || "").trim() || "India",
      isForeign: isForeignGuest(b),
      guestType,
      programmeName: (b.programmeName || "").trim() && b.programmeName !== "-" ? b.programmeName.trim() : "Ayurveda / General Stay",
      purposeOfStay: (b.purposeOfStay || "").trim() || "Wellness / Treatment",
      source: b.bSource || b.source || "Direct",
      totalAmountInr,
      beforeDiscountInr,
      discountInr,
      discountPercent: toNum(b.discountPercent),
      receivedInr,
      pendingInr,
      nightlyRateInr,
      isCheckedIn,
      isCheckedOut,
      isOverdueCheckout,
      overdueDays,
      isVipOrRepeat,
      isGroup,
      specialRequests,
    });
  }

  // 4. Final room inventory list
  const effectiveRooms: RoomMasterItem[] =
    roomMaster.length > 0
      ? roomMaster
      : Array.from(discoveredRooms.values()).sort((a, b) =>
          a.roomNumber.localeCompare(b.roomNumber, undefined, { numeric: true })
        );
  const totalRooms = Math.max(effectiveRooms.length, 1);
  const roomMasterSource = roomMaster.length > 0 ? "ktahv_room" : "bookings_derived";

  // Helper to compute metrics for any single nightKey
  const computeNightStats = (nightKey: string) => {
    const staying = summaries.filter((s) => staysOnNight(s.checkInKey, s.checkOutKey, nightKey));
    const roomSet = new Set<string>();
    let unassignedCount = 0;
    let guests = 0;
    let roomRevenue = 0;

    for (const s of staying) {
      guests += s.pax;
      roomRevenue += s.nightlyRateInr;
      if (s.roomNumbers.length > 0) {
        s.roomNumbers.forEach((rn) => roomSet.add(rn));
      } else {
        unassignedCount += 1;
      }
    }

    const occupiedRooms = roomSet.size + unassignedCount;
    const arrivals = summaries.filter((s) => s.checkInKey === nightKey).length;
    const departures = summaries.filter((s) => s.checkOutKey === nightKey).length;
    const occupancyPct = Math.min(100, Number(((occupiedRooms / totalRooms) * 100).toFixed(1)));
    const adr = occupiedRooms > 0 ? roomRevenue / occupiedRooms : 0;
    const revpar = totalRooms > 0 ? roomRevenue / totalRooms : 0;

    return {
      staying,
      roomSet,
      unassignedCount,
      occupiedRooms,
      occupancyPct,
      guests,
      arrivals,
      departures,
      roomRevenue,
      adr,
      revpar,
    };
  };

  // 5. Core As-Of Date metrics
  const todayStats = computeNightStats(asOfKey);
  const yesterdayStats = computeNightStats(dayBeforeKey);

  const inHouseList = todayStats.staying.sort((a, b) =>
    a.primaryRoom.localeCompare(b.primaryRoom, undefined, { numeric: true })
  );
  const arrivalsToday = summaries
    .filter((s) => s.checkInKey === asOfKey)
    .sort((a, b) => a.guestName.localeCompare(b.guestName));
  const departuresDueToday = summaries.filter((s) => s.checkOutKey === asOfKey);
  const overdueCheckouts = summaries.filter((s) => s.isOverdueCheckout);
  const departuresList = [...overdueCheckouts, ...departuresDueToday].sort((a, b) => {
    if (a.isOverdueCheckout !== b.isOverdueCheckout) return a.isOverdueCheckout ? -1 : 1;
    return a.primaryRoom.localeCompare(b.primaryRoom, undefined, { numeric: true });
  });

  const arrivalsCheckedInCount = arrivalsToday.filter((s) => s.isCheckedIn).length;

  // Staying through = checked in before today and departing after today
  const stayingThroughList = summaries.filter(
    (s) => s.checkInKey < asOfKey && s.checkOutKey > asOfKey
  );
  const stayingThroughRoomSet = new Set<string>();
  let stayingThroughUnassigned = 0;
  stayingThroughList.forEach((s) => {
    if (s.roomNumbers.length > 0) s.roomNumbers.forEach((r) => stayingThroughRoomSet.add(r));
    else stayingThroughUnassigned += 1;
  });
  const stayingThroughRooms = stayingThroughRoomSet.size + stayingThroughUnassigned;

  const arrivalRoomSet = new Set<string>();
  let arrivalUnassigned = 0;
  arrivalsToday.forEach((s) => {
    if (s.roomNumbers.length > 0) s.roomNumbers.forEach((r) => arrivalRoomSet.add(r));
    else arrivalUnassigned += 1;
  });
  const toArriveRooms = arrivalRoomSet.size + arrivalUnassigned;
  const expectedClosingRooms = stayingThroughRooms + toArriveRooms;
  const expectedClosingPct = Math.min(100, Number(((expectedClosingRooms / totalRooms) * 100).toFixed(1)));

  // Revenue & ADR deltas
  const roomRevenueDeltaPct =
    yesterdayStats.roomRevenue > 0
      ? Number((((todayStats.roomRevenue - yesterdayStats.roomRevenue) / yesterdayStats.roomRevenue) * 100).toFixed(1))
      : null;
  const adrDeltaPct =
    yesterdayStats.adr > 0
      ? Number((((todayStats.adr - yesterdayStats.adr) / yesterdayStats.adr) * 100).toFixed(1))
      : null;

  // 6. Collections Today (scan collectionHistory across ALL bookings)
  const collectionsTodayDetails: CollectionTodayDetail[] = [];
  let collectionsTodayInr = 0;
  let collectionsBillsCount = 0;
  let collectionsAdvancesCount = 0;

  for (const b of allBookings) {
    const history = Array.isArray(b.collectionHistory) ? b.collectionHistory : [];
    const ciKey = toDateKey(b.checkIn);
    for (const entry of history) {
      const recDateKey = toDateKey(entry?.receivedDate ?? entry?.[2] ?? entry?.timestamp ?? entry?.[0]);
      if (recDateKey !== asOfKey) continue;
      const rawAmt = toNum(entry?.receivedAmount ?? entry?.[4]);
      if (rawAmt <= 0) continue;
      const cur = String(entry?.currency ?? entry?.[3] ?? b.currency ?? "INR");
      const amtInr = toInr(rawAmt, cur);
      const kind: "advance" | "bill" = ciKey && ciKey > asOfKey ? "advance" : "bill";
      if (kind === "advance") collectionsAdvancesCount += 1;
      else collectionsBillsCount += 1;
      collectionsTodayInr += amtInr;
      collectionsTodayDetails.push({
        bookingId: b.bookingId || b.id,
        guestName: b.guestName || "Guest",
        amountInr: amtInr,
        currency: cur,
        paymentMode: String(entry?.paymentMode ?? entry?.[9] ?? "Bank / Online"),
        receiptNumber: String(entry?.receiptNumber ?? entry?.[5] ?? "-"),
        collectedBy: String(entry?.paymentCollectedBy ?? entry?.[6] ?? "-"),
        kind,
      });
    }
  }

  // 7. 22-Night Occupancy Trend (-14 to +7) + 30-day extended trend (-21 to +8)
  const occupancyTrend: DailyTrendPoint[] = [];
  for (let offset = -14; offset <= 7; offset++) {
    const dk = addDaysToKey(asOfKey, offset);
    const ns = computeNightStats(dk);
    const dayNum = dk.split("-")[2];
    occupancyTrend.push({
      dateKey: dk,
      shortLabel: offset === 0 ? "Now" : dayNum,
      fullLabel: formatDisplayDate(dk),
      occupiedRooms: ns.occupiedRooms,
      totalRooms,
      occupancyPct: ns.occupancyPct,
      guests: ns.guests,
      arrivals: ns.arrivals,
      departures: ns.departures,
      roomRevenue: Math.round(ns.roomRevenue),
      adr: Math.round(ns.adr),
      revpar: Math.round(ns.revpar),
      kind: offset < 0 ? "actual" : offset === 0 ? "now" : "forecast",
    });
  }

  const extendedTrend30d: DailyTrendPoint[] = [];
  for (let offset = -20; offset <= 9; offset++) {
    const dk = addDaysToKey(asOfKey, offset);
    const ns = computeNightStats(dk);
    const [, m, d] = dk.split("-");
    extendedTrend30d.push({
      dateKey: dk,
      shortLabel: offset === 0 ? "Now" : `${d}/${m}`,
      fullLabel: formatDisplayDate(dk),
      occupiedRooms: ns.occupiedRooms,
      totalRooms,
      occupancyPct: ns.occupancyPct,
      guests: ns.guests,
      arrivals: ns.arrivals,
      departures: ns.departures,
      roomRevenue: Math.round(ns.roomRevenue),
      adr: Math.round(ns.adr),
      revpar: Math.round(ns.revpar),
      kind: offset < 0 ? "actual" : offset === 0 ? "now" : "forecast",
    });
  }

  // Last 7 days sparklines (ending on asOfKey)
  const last7 = occupancyTrend.slice(8, 15);
  const occupancySparkline = last7.map((p) => p.occupancyPct);
  const revenueSparkline = last7.map((p) => p.roomRevenue);

  // 8. Room Board & Room Status Donut
  const occupiedByRoom = new Map<string, OperationsBookingSummary>();
  for (const s of inHouseList) {
    for (const rn of s.roomNumbers) occupiedByRoom.set(rn, s);
  }
  const arrivingByRoom = new Map<string, OperationsBookingSummary>();
  for (const s of arrivalsToday) {
    for (const rn of s.roomNumbers) arrivingByRoom.set(rn, s);
  }
  const departingByRoom = new Map<string, OperationsBookingSummary>();
  for (const s of departuresDueToday) {
    if (!s.isCheckedOut) {
      for (const rn of s.roomNumbers) departingByRoom.set(rn, s);
    }
  }
  const checkedOutTodayByRoom = new Map<string, OperationsBookingSummary>();
  // Only show as "Checked Out" for departures scheduled TODAY that already checked out;
  // once checkout date has passed (checkOutKey < asOfKey), the room automatically becomes Vacant (or Occupied if re-booked).
  for (const s of departuresDueToday) {
    if (s.isCheckedOut) {
      for (const rn of s.roomNumbers) checkedOutTodayByRoom.set(rn, s);
    }
  }

  let boardOccupied = 0;
  let boardVacant = 0;
  let boardCheckedOut = 0;
  let boardDepartureDue = 0;

  const roomBoard: RoomBoardTile[] = effectiveRooms.map((rm) => {
    const rn = rm.roomNumber;
    const occ = occupiedByRoom.get(rn);
    const arr = arrivingByRoom.get(rn);
    const dep = departingByRoom.get(rn);
    const co = checkedOutTodayByRoom.get(rn);

    let status: RoomBoardTile["status"] = "vacant";
    if (occ) {
      status = "occupied";
      boardOccupied += 1;
    } else if (dep) {
      status = "departure_due";
      boardDepartureDue += 1;
    } else if (co) {
      status = "checked_out";
      boardCheckedOut += 1;
    } else if (arr) {
      status = "arrival_due";
      boardVacant += 1;
    } else {
      status = "vacant";
      boardVacant += 1;
    }

    return {
      roomNumber: rn,
      roomCategory: rm.roomCategory || "Standard",
      bedCategory: rm.bedCategory || "",
      maxCapacityAdult: rm.maxCapacityAdult || 2,
      status,
      currentBooking: occ || dep || co,
      arrivingBooking: arr,
    };
  });

  // 9. Guest Mix (In-House by Guest Type & Nationality)
  const typeCountMap = new Map<string, number>();
  let domesticGuests = 0;
  let foreignGuests = 0;
  const foreignCountryMap = new Map<string, number>();

  for (const s of inHouseList) {
    typeCountMap.set(s.guestType, (typeCountMap.get(s.guestType) ?? 0) + 1);
    if (s.isForeign) {
      foreignGuests += s.pax;
      const cName = s.country || "Foreign";
      foreignCountryMap.set(cName, (foreignCountryMap.get(cName) ?? 0) + s.pax);
    } else {
      domesticGuests += s.pax;
    }
  }

  const totalTypeBase = Math.max(inHouseList.length, 1);
  const guestTypeMix: MixBucket[] = Array.from(typeCountMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([label, count], idx) => ({
      label,
      count,
      pct: Number(((count / totalTypeBase) * 100).toFixed(1)),
      color: MIX_COLORS[idx % MIX_COLORS.length],
    }));

  const totalNatGuests = domesticGuests + foreignGuests;
  const topForeignCountries = Array.from(foreignCountryMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([country, guests]) => ({ country, guests }));

  // 10. Category Occupancy Breakdown
  const catMap = new Map<string, { totalRooms: number; occupiedRooms: number; revenue: number }>();
  for (const rm of effectiveRooms) {
    const cat = rm.roomCategory || "Standard";
    const cur = catMap.get(cat) ?? { totalRooms: 0, occupiedRooms: 0, revenue: 0 };
    cur.totalRooms += 1;
    if (occupiedByRoom.has(rm.roomNumber)) {
      cur.occupiedRooms += 1;
      cur.revenue += occupiedByRoom.get(rm.roomNumber)!.nightlyRateInr;
    }
    catMap.set(cat, cur);
  }
  const categoryOccupancy = Array.from(catMap.entries())
    .map(([category, v]) => ({
      category,
      totalRooms: v.totalRooms,
      occupiedRooms: v.occupiedRooms,
      occupancyPct: v.totalRooms > 0 ? Number(((v.occupiedRooms / v.totalRooms) * 100).toFixed(1)) : 0,
      revenue: Math.round(v.revenue),
    }))
    .sort((a, b) => b.occupiedRooms - a.occupiedRooms || b.totalRooms - a.totalRooms);

  // 11. Source / Channel Mix (In-house + Arrivals)
  const activeTodaySet = new Map<string, OperationsBookingSummary>();
  [...inHouseList, ...arrivalsToday].forEach((s) => activeTodaySet.set(s.bookingId, s));
  const activeTodayList = Array.from(activeTodaySet.values());

  const srcMap = new Map<string, { bookings: number; guests: number; revenue: number }>();
  for (const s of activeTodayList) {
    const cur = srcMap.get(s.source) ?? { bookings: 0, guests: 0, revenue: 0 };
    cur.bookings += 1;
    cur.guests += s.pax;
    cur.revenue += s.totalAmountInr;
    srcMap.set(s.source, cur);
  }
  const sourceMix = Array.from(srcMap.entries())
    .map(([source, v]) => ({ source, ...v, revenue: Math.round(v.revenue) }))
    .sort((a, b) => b.bookings - a.bookings);

  // 12. Guest Alerts
  const guestAlerts: GuestAlertItem[] = [];
  for (const s of overdueCheckouts) {
    guestAlerts.push({
      id: `overdue-${s.bookingId}`,
      severity: "critical",
      category: "Overdue Checkout",
      bookingId: s.bookingId,
      guestName: s.guestName,
      roomNumber: s.primaryRoom,
      detail: `Checkout was due ${formatDisplayDate(s.checkOutKey)} (${s.overdueDays}d overdue)${s.pendingInr > 0 ? ` · Balance ${formatInrFull(s.pendingInr)}` : ""}`,
      booking: s.booking,
    });
  }
  for (const s of activeTodayList) {
    if (s.pendingInr > 100) {
      guestAlerts.push({
        id: `pay-${s.bookingId}`,
        severity: s.checkInKey <= asOfKey ? "critical" : "warning",
        category: "Payment Pending",
        bookingId: s.bookingId,
        guestName: s.guestName,
        roomNumber: s.primaryRoom,
        detail: `Balance ${formatInrFull(s.pendingInr)} pending out of ${formatInrFull(s.totalAmountInr)} (${Math.round(s.booking.receivedPercentage || 0)}% paid)`,
        booking: s.booking,
      });
    }
    const accPending = (s.booking.accountsVerifyStatus || "").toLowerCase() === "pending";
    const foPending = (s.booking.frontOfficeStatus || "").toLowerCase() === "pending";
    if (accPending || foPending) {
      guestAlerts.push({
        id: `verify-${s.bookingId}`,
        severity: "warning",
        category: "Verification Pending",
        bookingId: s.bookingId,
        guestName: s.guestName,
        roomNumber: s.primaryRoom,
        detail: [accPending ? "Accounts Verification Pending" : "", foPending ? "Front Office Verification Pending" : ""]
          .filter(Boolean)
          .join(" · "),
        booking: s.booking,
      });
    }
    if (s.specialRequests.length > 0) {
      guestAlerts.push({
        id: `req-${s.bookingId}`,
        severity: "info",
        category: "Special Request",
        bookingId: s.bookingId,
        guestName: s.guestName,
        roomNumber: s.primaryRoom,
        detail: s.specialRequests.join(" · "),
        booking: s.booking,
      });
    }
    if (s.isVipOrRepeat) {
      guestAlerts.push({
        id: `vip-${s.bookingId}`,
        severity: "info",
        category: "VIP / Repeat",
        bookingId: s.bookingId,
        guestName: s.guestName,
        roomNumber: s.primaryRoom,
        detail: `${s.checkInKey === asOfKey ? "Arriving Today" : "In-House"} · ${s.programmeName} · ${s.pax} pax`,
        booking: s.booking,
      });
    }
  }

  // 13. 14-Day Occupancy Calendar Matrix (asOfKey - 2 to asOfKey + 11)
  const calendarDates = Array.from({ length: 14 }, (_, idx) => {
    const dk = addDaysToKey(asOfKey, idx - 2);
    const [, m, d] = dk.split("-");
    return {
      dateKey: dk,
      label: `${d}/${m}`,
      dayName: getWeekdayShort(dk),
      isToday: dk === asOfKey,
    };
  });

  const calendarRows = effectiveRooms.map((rm) => {
    const cells: Record<string, OperationsBookingSummary | null> = {};
    for (const cd of calendarDates) {
      cells[cd.dateKey] = null;
    }
    for (const s of summaries) {
      if (!s.roomNumbers.includes(rm.roomNumber)) continue;
      for (const cd of calendarDates) {
        if (staysOnNight(s.checkInKey, s.checkOutKey, cd.dateKey)) {
          cells[cd.dateKey] = s;
        }
      }
    }
    return {
      roomNumber: rm.roomNumber,
      roomCategory: rm.roomCategory || "Standard",
      cells,
    };
  });

  // 14. Programme & Stay Mix (Ayurvedic Meal/Package Plan equivalent)
  const progMap = new Map<string, { bookings: number; guests: number; adults: number; children: number; revenue: number }>();
  const purposeMap = new Map<string, { bookings: number; guests: number }>();

  for (const s of activeTodayList) {
    const p = progMap.get(s.programmeName) ?? { bookings: 0, guests: 0, adults: 0, children: 0, revenue: 0 };
    p.bookings += 1;
    p.guests += s.pax;
    p.adults += s.adults;
    p.children += s.children;
    p.revenue += s.totalAmountInr;
    progMap.set(s.programmeName, p);

    const pu = purposeMap.get(s.purposeOfStay) ?? { bookings: 0, guests: 0 };
    pu.bookings += 1;
    pu.guests += s.pax;
    purposeMap.set(s.purposeOfStay, pu);
  }

  const programmeMix = Array.from(progMap.entries())
    .map(([programme, v]) => ({ programme, ...v, revenue: Math.round(v.revenue) }))
    .sort((a, b) => b.guests - a.guests);

  const purposeMix = Array.from(purposeMap.entries())
    .map(([purpose, v]) => ({ purpose, ...v }))
    .sort((a, b) => b.guests - a.guests);

  // 15. Tariff & Collection Audit
  const tariffAuditRows = [...activeTodayList].sort((a, b) => b.pendingInr - a.pendingInr);
  const tariffAuditTotals = tariffAuditRows.reduce(
    (acc, r) => {
      acc.totalBeforeDiscount += r.beforeDiscountInr;
      acc.totalDiscount += r.discountInr;
      acc.totalInvoice += r.totalAmountInr;
      acc.totalCollected += r.receivedInr;
      acc.totalPending += r.pendingInr;
      if ((r.booking.accountsVerifyStatus || "").toLowerCase() === "pending") {
        acc.unverifiedAccountsCount += 1;
      }
      if (r.pendingInr > 100) {
        acc.pendingPaymentCount += 1;
      }
      return acc;
    },
    {
      totalBeforeDiscount: 0,
      totalDiscount: 0,
      totalInvoice: 0,
      totalCollected: 0,
      totalPending: 0,
      unverifiedAccountsCount: 0,
      pendingPaymentCount: 0,
    }
  );

  return {
    asOfKey,
    asOfLabel: formatDisplayDate(asOfKey),
    dayBeforeKey,
    totalRooms,
    roomMasterSource,

    occupiedRoomsNow: todayStats.occupiedRooms,
    occupancyPctNow: todayStats.occupancyPct,
    unassignedOccupiedCount: todayStats.unassignedCount,
    inHouseBookingsCount: inHouseList.length,
    inHouseGuestsCount: todayStats.guests,
    overdueCheckoutsCount: overdueCheckouts.length,
    arrivalsExpectedCount: arrivalsToday.length,
    arrivalsCheckedInCount,
    departuresDueTodayCount: departuresDueToday.length,
    departuresTotalCount: departuresList.length,
    expectedClosingRooms,
    expectedClosingPct,
    stayingThroughRooms,
    toArriveRooms,
    occupancySparkline,

    roomRevenueToday: Math.round(todayStats.roomRevenue),
    roomRevenueYesterday: Math.round(yesterdayStats.roomRevenue),
    roomRevenueDeltaPct,
    roomsSoldToday: todayStats.occupiedRooms,
    revenueSparkline,
    adrToday: Math.round(todayStats.adr),
    adrYesterday: Math.round(yesterdayStats.adr),
    adrDeltaPct,
    revparToday: Math.round(todayStats.revpar),
    collectionsTodayInr: Math.round(collectionsTodayInr),
    collectionsTodayCount: collectionsTodayDetails.length,
    collectionsBillsCount,
    collectionsAdvancesCount,
    collectionsTodayDetails,

    roomStatusCounts: {
      occupied: boardOccupied,
      vacant: boardVacant,
      checkedOut: boardCheckedOut,
      departureDue: boardDepartureDue,
      unassignedOrOverdue: todayStats.unassignedCount,
    },
    occupancyTrend,
    extendedTrend30d,

    arrivalsToday,
    departuresList,
    inHouseList,
    guestTypeMix,
    nationalityMix: {
      domesticGuests,
      foreignGuests,
      domesticPct: totalNatGuests > 0 ? Number(((domesticGuests / totalNatGuests) * 100).toFixed(1)) : 0,
      foreignPct: totalNatGuests > 0 ? Number(((foreignGuests / totalNatGuests) * 100).toFixed(1)) : 0,
      topForeignCountries,
    },

    roomBoard,
    categoryOccupancy,
    sourceMix,
    guestAlerts,
    calendarDates,
    calendarRows,
    programmeMix,
    purposeMix,
    tariffAuditRows,
    tariffAuditTotals,
    monthLabel: formatMonthYearLabel(asOfKey.slice(0, 7)),
    monthKey: asOfKey.slice(0, 7),
    monthDays: (() => {
      const todayKey = getTodayIstKey();
      const [yStr, mStr] = asOfKey.slice(0, 7).split("-");
      const yearNum = Number(yStr);
      const monthNum = Number(mStr);
      const daysInMonth = new Date(Date.UTC(yearNum, monthNum, 0)).getUTCDate();
      const list: MonthDaySummary[] = [];
      for (let day = 1; day <= daysInMonth; day++) {
        const dk = `${yStr}-${mStr}-${pad2(day)}`;
        const ns = computeNightStats(dk);
        list.push({
          dateKey: dk,
          dayNumber: day,
          weekday: getWeekdayShort(dk),
          occupiedRooms: ns.occupiedRooms,
          occupancyPct: ns.occupancyPct,
          arrivals: ns.arrivals,
          departures: ns.departures,
          isToday: dk === todayKey,
          isPast: dk < todayKey,
          isFuture: dk > todayKey,
        });
      }
      return list;
    })(),
    dailyOccupancySheet: (() => {
      const isMgmtStay = (s: OperationsBookingSummary) => {
        const hay = `${s.booking.clientCategory || ""} ${s.booking.clientType || ""} ${s.booking.bookingType || ""} ${s.purposeOfStay || ""}`.toLowerCase();
        return /\b(management|staff|rmo|gm|internal|complimentry|complimentary)\b/.test(hay) &&
          s.totalAmountInr <= 0;
      };

      const formatNativeMoney = (amt: number, cur: string) => {
        if (!amt || Math.round(amt) <= 0) return "0";
        const c = (cur || "INR").trim().toUpperCase();
        const formatted = c === "INR"
          ? Math.round(amt).toLocaleString("en-IN")
          : Math.round(amt).toLocaleString("en-US");
        return `${formatted} ${c}`;
      };

      const shortPkgCode = (s: OperationsBookingSummary): string => {
        const p = (s.programmeName || "").toLowerCase();
        if (s.totalAmountInr <= 0 && /compliment/i.test(`${s.programmeName} ${s.booking.clientCategory || ""}`)) {
          return "Complimentry";
        }
        if (p.includes("rejuvenation") && p.includes("detox")) return "R&D";
        if (p.includes("panchakarma")) return "PT";
        if (p.includes("preventive") || p.includes("regenerative")) return "P&R";
        if (p.includes("weight")) return "WM";
        if (p.includes("joint") || p.includes("arthritis")) return "JR";
        if (p.includes("stress")) return "SR";
        if (p.includes("personalized") || p.includes("customized")) return "PCH";
        if (p.includes("back pain") || p.includes("spine")) return "BPR";
        if (p.includes("addiction")) return "AR";
        if (s.programmeName && s.programmeName !== "Ayurveda / General Stay") {
          return s.programmeName.length > 18 ? `${s.programmeName.slice(0, 16)}…` : s.programmeName;
        }
        return "-";
      };

      const formatGender = (s: OperationsBookingSummary): string => {
        const g = (s.booking.gender || "").trim().toUpperCase();
        if (g.startsWith("M")) return "M";
        if (g.startsWith("F")) return "F";
        if (s.male > 0 && s.female === 0) return "M";
        if (s.female > 0 && s.male === 0) return "F";
        return "-";
      };

      const formatCompany = (s: OperationsBookingSummary): string => {
        const compRaw = (s.booking.companyName || "").trim();
        const srcRaw = (s.booking.dataSource || s.source || "").trim();
        const ag = (s.agent || "").trim();
        const base = compRaw && compRaw !== "-"
          ? compRaw
          : srcRaw && srcRaw !== "-"
          ? (/direct|online|website/i.test(srcRaw) ? "HO" : srcRaw)
          : "HO";
        if (!ag || ag === "-" || base.toLowerCase().includes(ag.toLowerCase())) {
          return base;
        }
        return `${base} / ${ag}`;
      };

      const buildRemarks = (s: OperationsBookingSummary, mode: "staying" | "discharge" | "admission"): string => {
        const b = s.booking;
        if (mode === "discharge") {
          const parts = [
            b.departurePickup && b.departurePickup !== "-" ? b.departurePickup : "",
            b.departureMode && b.departureMode !== "-" ? b.departureMode : "",
            b.departureTime && b.departureTime !== "-" ? `C/out @${b.departureTime}` : "",
            b.departureRemarks || "",
          ].filter(Boolean);
          return parts.join(" · ") || s.specialRequests.join(" · ");
        }
        if (mode === "admission") {
          const parts = [
            b.arrivalPickup && b.arrivalPickup !== "-" ? `Pickup: ${b.arrivalPickup}` : "",
            b.arrivalMode && b.arrivalMode !== "-" ? b.arrivalMode : "",
            b.arrivalTime && b.arrivalTime !== "-" ? `@${b.arrivalTime}` : "",
            b.arrivalRemarks || "",
          ].filter(Boolean);
          return parts.join(" · ") || s.specialRequests.join(" · ");
        }
        return [b.narration || "", ...s.specialRequests].filter(Boolean).join(" · ");
      };

      const toSheetRows = (
        list: OperationsBookingSummary[],
        mode: "staying" | "discharge" | "admission"
      ): DailyOccupancySheetRow[] => {
        const sorted = [...list].sort((a, b) => {
          const cmp = a.primaryRoom.localeCompare(b.primaryRoom, undefined, { numeric: true });
          if (cmp !== 0) return cmp;
          if (b.totalAmountInr !== a.totalAmountInr) return b.totalAmountInr - a.totalAmountInr;
          return a.guestName.localeCompare(b.guestName);
        });
        let slCounter = 0;
        let lastVilla = "";
        return sorted.map((s) => {
          const villa = s.primaryRoom;
          const isCompanionRow = villa !== "Unassigned" && villa === lastVilla;
          if (!isCompanionRow) {
            slCounter += 1;
            lastVilla = villa;
          }
          const cur = (s.booking.currency || "INR").trim().toUpperCase();
          const nativeInv = toNum(s.booking.originalAmount) || (cur === "INR" ? s.totalAmountInr : s.totalAmountInr / (CONVERSION_RATES[cur] ?? 1));
          const nativeAdv = toNum(s.booking.amountRecieved ?? s.booking.receivedAmount);
          const nativeBal = Math.max(0, nativeInv - nativeAdv);
          const bysRaw = (s.booking.attendeesBystander || "").trim();
          const hasBystanderName =
            Boolean(bysRaw) &&
            !["optional", "mandatory", "no", "na", "n/a", "-", "0", "none"].includes(bysRaw.toLowerCase());

          return {
            slNo: isCompanionRow ? null : slCounter,
            villaNo: isCompanionRow ? "" : villa,
            isCompanionRow,
            bookingId: s.bookingId,
            ipId: (s.booking.guestId || "").trim() || s.bookingId,
            patientName: s.guestName,
            genderCode: formatGender(s),
            pax: s.pax,
            bystanderName: hasBystanderName ? bysRaw : "",
            bystanderPax: hasBystanderName ? 1 : "",
            nation: s.country,
            admissionLabel: formatSheetDate(s.checkInKey),
            dischargeLabel: formatSheetDate(s.checkOutKey),
            treatmentPackageCode: shortPkgCode(s),
            treatmentPackageFull: s.programmeName,
            company: formatCompany(s),
            advanceCollectedLabel: formatNativeMoney(nativeAdv, cur),
            invoiceLabel: formatNativeMoney(nativeInv, cur),
            balanceToCollectLabel: formatNativeMoney(nativeBal, cur),
            pendingInr: s.pendingInr,
            remarks: buildRemarks(s, mode),
          };
        });
      };

      const stayingAll = stayingThroughList;
      const mgmtStaying = stayingAll.filter(isMgmtStay);
      const patientStaying = stayingAll.filter((s) => !isMgmtStay(s));

      const stayingInPatients = toSheetRows(patientStaying, "staying");
      const expectedDischarges = toSheetRows(departuresDueToday, "discharge");
      const expectedAdmissions = toSheetRows(arrivalsToday, "admission");
      const managementOccupied: DailyOccupancyManagementRow[] = mgmtStaying
        .sort((a, b) => a.primaryRoom.localeCompare(b.primaryRoom, undefined, { numeric: true }))
        .map((s, idx) => ({
          slNo: idx + 1,
          villaNo: s.primaryRoom,
          bookingId: s.bookingId,
          name: s.guestName,
          genderCode: formatGender(s),
          pax: s.pax,
          nation: s.country,
          occDateLabel: formatSheetDate(s.checkInKey),
          depDateLabel: formatSheetDate(s.checkOutKey),
          designation: s.booking.clientCategory || s.booking.purposeOfStay || "Management",
        }));

      const totalInPatients = stayingInPatients.reduce((acc, r) => acc + r.pax, 0);
      const totalBystanders = stayingInPatients.reduce(
        (acc, r) => acc + (typeof r.bystanderPax === "number" ? r.bystanderPax : 0),
        0
      );
      const expectedDischargesPax = expectedDischarges.reduce((acc, r) => acc + r.pax, 0);
      const expectedAdmissionsPax = expectedAdmissions.reduce((acc, r) => acc + r.pax, 0);

      const monthStartKey = `${asOfKey.slice(0, 7)}-01`;
      const mtdAdmissions = summaries.filter(
        (s) => s.checkInKey >= monthStartKey && s.checkInKey <= asOfKey && !isMgmtStay(s)
      );

      return {
        stayingInPatients,
        expectedDischarges,
        expectedAdmissions,
        managementOccupied,
        totals: {
          stayingRooms: new Set(patientStaying.map((s) => s.primaryRoom)).size,
          totalInPatients,
          totalBystanders,
          expectedDischargesRooms: new Set(departuresDueToday.map((s) => s.primaryRoom)).size,
          expectedDischargesPax,
          expectedAdmissionsRooms: new Set(arrivalsToday.map((s) => s.primaryRoom)).size,
          expectedAdmissionsPax,
          closingInPatients: totalInPatients + expectedAdmissionsPax,
          mtdInPatients: mtdAdmissions.reduce((acc, s) => acc + s.pax, 0),
          mtdBookings: mtdAdmissions.length,
        },
      };
    })(),
  };
}
