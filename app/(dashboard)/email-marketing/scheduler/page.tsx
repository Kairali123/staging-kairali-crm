"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import Workbench from "@/components/email-marketing/workbench";
import {
  ArrowLeft,
  CalendarClock,
  CalendarPlus,
  Eye,
  PauseCircle,
  PlayCircle,
  Save,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from "lucide-react";
import type { EmailTemplateItem } from "@/lib/email-marketing/built-in-templates";

interface ScheduleRow {
  id: string;
  scheduleCode: string;
  monthLabel: string;
  slotNumber: number;
  scheduledDate: string;
  sendTimeIst: string;
  topic: string;
  highlights: string;
  layoutStyle: string;
  audienceSegment: string;
  vendorProvider: string;
  templateId: string;
  templateName: string;
  subject: string;
  htmlContent: string;
  status: string;
  isActive: boolean;
}

const AUDIENCES = [
  "All Database Clients & Trade Partners",
  "Distributors & Super Stockists",
  "Retailers & Pharmacies",
  "Doctors & Ayurvedic Clinics",
  "Direct Wellness Clients",
];

const VENDORS = [
  "Mailercloud",
  "Pending Vendor API",
  "Brevo (Sendinblue)",
  "SendGrid",
  "Amazon SES",
  "Mailchimp",
  "Zoho Campaigns",
  "Netcore / Pepipost",
];

function ExistingSchedulePlanner() {
  const [schedules, setSchedules] = useState<ScheduleRow[]>([]);
  const [templates, setTemplates] = useState<EmailTemplateItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Monthly 2-Emailer Cadence State
  const [slot1Day, setSlot1Day] = useState(5);
  const [slot2Day, setSlot2Day] = useState(20);
  const [sendTimeIst, setSendTimeIst] = useState("10:00");
  const [defaultAudience, setDefaultAudience] = useState(AUDIENCES[0]);
  const [defaultVendor, setDefaultVendor] = useState(VENDORS[0]);
  const [autoGenerateMissing, setAutoGenerateMissing] = useState(true);
  const [cadenceActive, setCadenceActive] = useState(true);

  // Add Single Scheduled Slot State
  const [slotNumber, setSlotNumber] = useState<1 | 2>(1);
  const [scheduledDate, setScheduledDate] = useState("");
  const [topic, setTopic] = useState("");
  const [highlights, setHighlights] = useState("");
  const [layoutStyle, setLayoutStyle] = useState<
    "editorial" | "newsletter" | "b2b_trade" | "festive_offer"
  >("editorial");
  const [selectedTemplateId, setSelectedTemplateId] = useState("");
  const [slotAudience, setSlotAudience] = useState(AUDIENCES[0]);
  const [slotVendor, setSlotVendor] = useState(VENDORS[0]);

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [banner, setBanner] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [slotStatus, setSlotStatus] = useState("Hold");
  const [previewRow, setPreviewRow] = useState<ScheduleRow | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [schRes, tplRes] = await Promise.all([
        fetch("/api/email/schedules", { cache: "no-store" }),
        fetch("/api/email/templates", { cache: "no-store" }),
      ]);
      const schData = await schRes.json();
      const tplData = await tplRes.json();
      if (schData?.cadence) {
        setSlot1Day(schData.cadence.slot1Day);
        setSlot2Day(schData.cadence.slot2Day);
        setSendTimeIst(schData.cadence.sendTimeIst);
        setDefaultAudience(schData.cadence.defaultAudience);
        setDefaultVendor(schData.cadence.defaultVendor);
        setAutoGenerateMissing(schData.cadence.autoGenerateMissing);
        setCadenceActive(schData.cadence.isActive);
      }
      if (schData?.schedules) setSchedules(schData.schedules);
      if (tplData?.templates) setTemplates(tplData.templates);
    } catch (err) {
      console.error("Failed to load scheduler:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const initialLoad = window.setTimeout(() => void loadData(), 0);
    return () => window.clearTimeout(initialLoad);
  }, []);

  const handleSaveCadence = async () => {
    setBanner(null);
    setBusyKey("cadence");
    try {
      const res = await fetch("/api/email/schedules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "cadence",
          slot1Day,
          slot2Day,
          sendTimeIst,
          audienceSegment: defaultAudience,
          vendorProvider: defaultVendor,
          autoGenerateMissing,
          cadenceActive,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setBanner({
          type: "error",
          text: data.error || "Could not save cadence.",
        });
        return;
      }
      setBanner({
        type: "success",
        text: `Monthly 2-Emailer Cadence saved (Day ${slot1Day} & Day ${slot2Day} every month at ${sendTimeIst} IST).`,
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleAutoFillMonths = async () => {
    setBanner(null);
    setBusyKey("autofill");
    try {
      const res = await fetch("/api/email/schedules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "autofill",
          slot1Day,
          slot2Day,
          sendTimeIst,
          audienceSegment: defaultAudience,
          vendorProvider: defaultVendor,
          monthsCount: 3,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setBanner({
          type: "error",
          text: data.error || "Failed to auto-fill slots.",
        });
        return;
      }
      setBanner({ type: "success", text: data.message });
      await loadData();
    } finally {
      setBusyKey(null);
    }
  };

  const handleAddSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    setBusyKey("add-slot");
    try {
      const matchedTpl = templates.find((t) => t.id === selectedTemplateId);
      const res = await fetch("/api/email/schedules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "single",
          slotNumber,
          scheduledDate,
          sendTimeIst,
          topic,
          highlights,
          layoutStyle,
          audienceSegment: slotAudience,
          vendorProvider: slotVendor,
          templateId: matchedTpl?.id || "",
          templateName: matchedTpl?.name || "Pending Auto-Generate",
          subject: matchedTpl?.subject || topic,
          htmlContent: matchedTpl?.htmlContent || "",
          status: slotStatus,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setBanner({
          type: "error",
          text: data.error || "Could not schedule emailer.",
        });
        return;
      }
      setBanner({
        type: "success",
        text: `Scheduled "${topic}" (${data.scheduleCode}) for ${scheduledDate} at ${sendTimeIst} IST!`,
      });
      setTopic("");
      setHighlights("");
      setScheduledDate("");
      setSelectedTemplateId("");
      await loadData();
    } finally {
      setBusyKey(null);
    }
  };

  const handleAutoGenerateForRow = async (row: ScheduleRow) => {
    setBanner(null);
    setBusyKey(`gen-${row.id}`);
    try {
      const genRes = await fetch("/api/email/generator", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topic: row.topic,
          highlights:
            row.highlights ||
            `Monthly Kairali Ayurvedic Products highlight for ${row.monthLabel}: ${row.topic}. Direct client & B2B trade enquiries open.`,
          layout: row.layoutStyle || "editorial",
          audience: row.audienceSegment || defaultAudience,
          tone: "Executive & Luxury Ayurveda",
          ctaText: "Submit Enquiry →",
          ctaUrl: "https://staging-kairali-crm.vercel.app/launch-enquiry",
          includePriyaChat: true,
          includeConcernStrip: true,
          includeEnquiryBox: true,
        }),
      });
      const genData = await genRes.json();
      if (!genRes.ok || !genData.success) {
        setBanner({
          type: "error",
          text: genData.error || "Auto-generation failed.",
        });
        return;
      }

      const patchRes = await fetch(
        `/api/email/schedules/${encodeURIComponent(row.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            subject: genData.subject,
            htmlContent: genData.htmlContent,
            templateName: `AI Generated (${row.layoutStyle})`,
            status: "Ready for Vendor API",
          }),
        },
      );
      if (!patchRes.ok) {
        setBanner({
          type: "error",
          text: "Generated HTML but failed to attach to schedule.",
        });
        return;
      }

      setBanner({
        type: "success",
        text: `Auto-generated & attached premium Kairali HTML email to ${row.scheduleCode} (Ready for Vendor API)!`,
      });
      await loadData();
    } finally {
      setBusyKey(null);
    }
  };

  const handleTogglePause = async (row: ScheduleRow) => {
    if (row.status === "Sent") return;
    setBusyKey(`pause-${row.id}`);
    try {
      const res = await fetch(
        `/api/email/schedules/${encodeURIComponent(row.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isActive: !row.isActive }),
        },
      );
      const result = await res.json();
      if (!res.ok) {
        setBanner({
          type: "error",
          text: result.error || "Could not change activation",
        });
        return;
      }
      await loadData();
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteRow = async (row: ScheduleRow) => {
    if (
      !window.confirm(
        `Remove scheduled emailer "${row.topic}" (${row.scheduleCode})?`,
      )
    )
      return;
    await fetch(`/api/email/schedules/${encodeURIComponent(row.id)}`, {
      method: "DELETE",
    });
    await loadData();
  };

  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto space-y-6">
      {/* HEADER */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs text-gray-500 mb-1">
            <Link
              href="/email-marketing"
              className="hover:text-emerald-800 inline-flex items-center gap-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Email Marketing
            </Link>
            <span>/</span>
            <span className="text-gray-700 font-medium">
              Auto Email Scheduler
            </span>
          </div>
          <h1 className="text-2xl md:text-3xl font-bold text-gray-900 flex items-center gap-2.5">
            <CalendarClock className="w-7 h-7 text-emerald-800" />
            Auto Email Scheduler (2 Emailers / Month)
          </h1>
          <p className="text-sm text-gray-600 mt-1">
            Configure your recurring twice-a-month email cadence, pre-fill
            upcoming monthly slots, and auto-generate brand-consistent HTML
            templates ready for Vendor API dispatch.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Link
            href="/email-marketing/generator"
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-emerald-950 bg-amber-400 hover:bg-amber-300 rounded-lg transition"
          >
            <Sparkles className="w-4 h-4" />
            AI Email Generator
          </Link>
          <Link
            href="/email-marketing/campaigns/create"
            className="px-4 py-2 text-xs font-semibold text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition"
          >
            Campaign Studio
          </Link>
        </div>
      </div>

      {banner && (
        <div
          className={`p-3.5 rounded-xl border text-xs sm:text-sm font-medium flex items-center justify-between ${
            banner.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-red-50 border-red-200 text-red-700"
          }`}
        >
          <span>{banner.text}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="cursor-pointer p-1"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* TOP 2 CARDS: MONTHLY 2/MONTH CADENCE + ADD SINGLE SLOT */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* CARD 1: MONTHLY 2-EMAILER CADENCE RULE */}
        <div className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 bg-emerald-950 text-white flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold">
                Monthly 2-Emailer Auto-Schedule Rule
              </h2>
              <p className="text-[11px] text-emerald-200">
                Set the 2 fixed send days for every month (IST)
              </p>
            </div>
            <label className="inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={cadenceActive}
                onChange={(e) => setCadenceActive(e.target.checked)}
              />
              {cadenceActive ? "Active" : "Paused"}
            </label>
          </div>

          <div className="p-5 space-y-4">
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  1st Emailer Day
                </label>
                <input
                  type="number"
                  min={1}
                  max={28}
                  value={slot1Day}
                  onChange={(e) => setSlot1Day(Number(e.target.value) || 1)}
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg"
                />
                <span className="text-[10px] text-gray-400">
                  Day of month (1–28)
                </span>
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  2nd Emailer Day
                </label>
                <input
                  type="number"
                  min={1}
                  max={28}
                  value={slot2Day}
                  onChange={(e) => setSlot2Day(Number(e.target.value) || 15)}
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg"
                />
                <span className="text-[10px] text-gray-400">
                  Day of month (1–28)
                </span>
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Send Time (IST)
                </label>
                <input
                  type="time"
                  step="1"
                  value={sendTimeIst}
                  onChange={(e) => setSendTimeIst(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Default Audience
                </label>
                <select
                  value={defaultAudience}
                  onChange={(e) => setDefaultAudience(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg"
                >
                  {AUDIENCES.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Default Email Vendor
                </label>
                <select
                  value={defaultVendor}
                  onChange={(e) => setDefaultVendor(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg"
                >
                  {VENDORS.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-gray-700 cursor-pointer">
              <input
                type="checkbox"
                checked={autoGenerateMissing}
                onChange={(e) => setAutoGenerateMissing(e.target.checked)}
              />
              Auto-generate Kairali HTML template when a scheduled slot has no
              template linked yet
            </label>

            <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-gray-100">
              <button
                type="button"
                disabled={busyKey === "cadence"}
                onClick={handleSaveCadence}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-900 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                <Save className="w-3.5 h-3.5 text-amber-300" />
                {busyKey === "cadence" ? "Saving..." : "Save Monthly Cadence"}
              </button>

              <button
                type="button"
                disabled={busyKey === "autofill"}
                onClick={handleAutoFillMonths}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-emerald-950 text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                <CalendarPlus className="w-3.5 h-3.5" />
                {busyKey === "autofill"
                  ? "Creating Slots..."
                  : "Auto-Fill Next 3 Months (6 Slots)"}
              </button>
            </div>
          </div>
        </div>

        {/* CARD 2: SCHEDULE SPECIFIC EMAILER SLOT */}
        <form
          onSubmit={handleAddSlot}
          className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden"
        >
          <div className="px-5 py-3.5 bg-gray-50 border-b border-gray-200">
            <h2 className="text-sm font-bold text-gray-900">
              Schedule a Specific Monthly Emailer
            </h2>
            <p className="text-[11px] text-gray-500">
              Define the topic &amp; date — link a library template now or
              auto-generate HTML in 1 click below.
            </p>
          </div>

          <div className="p-5 space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Send Date *
                </label>
                <input
                  type="date"
                  required
                  value={scheduledDate}
                  onChange={(e) => setScheduledDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Monthly Slot
                </label>
                <select
                  value={slotNumber}
                  onChange={(e) =>
                    setSlotNumber(Number(e.target.value) as 1 | 2)
                  }
                  className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg"
                >
                  <option value={1}>Slot 1 (1st Half of Month)</option>
                  <option value={2}>Slot 2 (2nd Half of Month)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Layout Style
                </label>
                <select
                  value={layoutStyle}
                  onChange={(e) => setLayoutStyle(e.target.value as any)}
                  className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg"
                >
                  <option value="editorial">Editorial Product Showcase</option>
                  <option value="newsletter">Newsletter Digest</option>
                  <option value="b2b_trade">B2B Trade Brief</option>
                  <option value="festive_offer">
                    Festive / Seasonal Offer
                  </option>
                </select>
              </div>
            </div>

            <label className="block text-xs font-bold text-gray-700">
              Planner status
              <select
                aria-label="Planner status"
                value={slotStatus}
                onChange={(e) => setSlotStatus(e.target.value)}
                className="w-full px-3 py-2 border rounded-lg"
              >
                <option value="Hold">Hold · Inactive</option>
                <option value="Scheduled">Scheduled · Active</option>
                <option value="Draft">Draft · Inactive</option>
                <option value="Sent">Done · Already sent (history only)</option>
              </select>
              <span className="block text-xs font-normal mt-1">
                Planning does not send email. Actual delivery requires separate
                review and approval.
              </span>
            </label>
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">
                Emailer Topic *
              </label>
              <input
                type="text"
                required
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="e.g. January Wellness — Digestive & Oral Care Essentials"
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">
                Key Points / Products for Auto-Generation
              </label>
              <input
                type="text"
                value={highlights}
                onChange={(e) => setHighlights(e.target.value)}
                placeholder="e.g. Veda Fresh, Triphala Tablets, Distributor winter margins..."
                className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Link Library Template{" "}
                  <span className="font-normal text-gray-400">(Optional)</span>
                </label>
                <select
                  value={selectedTemplateId}
                  onChange={(e) => setSelectedTemplateId(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg"
                >
                  <option value="">
                    -- Leave Empty to Auto-Generate Later --
                  </option>
                  {templates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Vendor / ESP
                </label>
                <select
                  value={slotVendor}
                  onChange={(e) => setSlotVendor(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg"
                >
                  {VENDORS.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="pt-1 flex justify-end">
              <button
                type="submit"
                disabled={busyKey === "add-slot"}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-emerald-900 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                <CalendarPlus className="w-4 h-4 text-amber-300" />
                {busyKey === "add-slot"
                  ? "Scheduling..."
                  : "Add to Monthly Schedule"}
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* SCHEDULED EMAILERS TABLE */}
      <div className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-200 bg-gray-50 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-gray-900">
              Scheduled Monthly Emailers ({schedules.length})
            </h2>
            <p className="text-xs text-gray-500">
              Click <strong>Auto-Generate HTML</strong> on any slot to build its
              Kairali inline-CSS emailer instantly.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-200 text-[11px] font-semibold uppercase tracking-wider text-gray-500">
                <th className="py-3 px-4 whitespace-nowrap">Schedule ID</th>
                <th className="py-3 px-4 whitespace-nowrap">Send Date (IST)</th>
                <th className="py-3 px-4">Topic &amp; Layout</th>
                <th className="py-3 px-4">Template Status</th>
                <th className="py-3 px-4">Audience &amp; Vendor</th>
                <th className="py-3 px-4 whitespace-nowrap">Status</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 text-sm">
              {loading ? (
                <tr>
                  <td
                    colSpan={7}
                    className="py-10 text-center text-xs text-gray-500"
                  >
                    Loading scheduled emailers...
                  </td>
                </tr>
              ) : schedules.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="py-10 text-center text-xs text-gray-500"
                  >
                    No monthly emailers scheduled yet. Click{" "}
                    <strong>Auto-Fill Next 3 Months (6 Slots)</strong> above to
                    create your 2-per-month calendar!
                  </td>
                </tr>
              ) : (
                schedules.map((row) => (
                  <tr
                    key={row.id}
                    className="hover:bg-emerald-50/30 transition"
                  >
                    <td className="py-3.5 px-4 font-mono text-xs font-bold text-slate-700 whitespace-nowrap">
                      {row.scheduleCode}
                      <div className="text-[10px] font-sans font-normal text-gray-400">
                        {row.monthLabel} &middot; Slot {row.slotNumber}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap text-xs font-semibold text-gray-800">
                      {row.scheduledDate}
                      <div className="text-[11px] font-normal text-gray-500">
                        {row.sendTimeIst} IST
                      </div>
                    </td>
                    <td className="py-3.5 px-4 min-w-[210px]">
                      <div className="font-semibold text-gray-900 text-xs">
                        {row.topic}
                      </div>
                      <span className="inline-block mt-1 text-[10px] font-medium px-2 py-0.5 rounded bg-amber-50 text-amber-900 border border-amber-200">
                        {row.layoutStyle}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-xs">
                      {row.htmlContent ? (
                        <span className="text-emerald-800 font-semibold">
                          ✓ {row.templateName || "HTML Ready"}
                        </span>
                      ) : (
                        <span className="text-amber-700 font-medium">
                          Pending Auto-Generate
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-gray-600">
                      <div className="truncate max-w-[160px]">
                        {row.audienceSegment}
                      </div>
                      <div className="text-[11px] text-gray-400">
                        {row.vendorProvider}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                          row.status === "Ready for Vendor API"
                            ? "bg-emerald-100 text-emerald-900"
                            : row.status === "Paused"
                              ? "bg-red-100 text-red-700"
                              : "bg-blue-100 text-blue-800"
                        }`}
                      >
                        {row.status === "Sent" ? "Done · Sent" : row.status}
                      </span>
                      <div className="text-xs mt-1">
                        {row.status === "Sent"
                          ? "History locked"
                          : row.isActive
                            ? "Active"
                            : "Inactive"}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {row.templateId && (
                          <Link
                            className="text-xs underline"
                            href={
                              "/email-marketing/reports?template=" +
                              encodeURIComponent(row.templateId)
                            }
                          >
                            Reports
                          </Link>
                        )}
                        <button
                          type="button"
                          disabled={
                            row.status === "Sent" || busyKey === `gen-${row.id}`
                          }
                          onClick={() => handleAutoGenerateForRow(row)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold bg-amber-500 text-emerald-950 hover:bg-amber-400 disabled:opacity-60 cursor-pointer"
                          title="Auto-Generate HTML Emailer"
                        >
                          <Wand2 className="w-3.5 h-3.5" />
                          {busyKey === `gen-${row.id}`
                            ? "Generating..."
                            : row.htmlContent
                              ? "Regenerate"
                              : "Auto-Generate"}
                        </button>

                        {row.htmlContent && (
                          <button
                            type="button"
                            onClick={() => setPreviewRow(row)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold bg-emerald-900 text-white hover:bg-emerald-800 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Preview
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={row.status === "Sent" || !!busyKey}
                          onClick={() => handleTogglePause(row)}
                          className="p-1.5 rounded-md bg-gray-100 text-gray-700 hover:bg-gray-200 cursor-pointer"
                          title="Change planner activation; delivery still requires review"
                        >
                          {!row.isActive ? (
                            <span className="inline-flex gap-1">
                              <PlayCircle className="w-4 h-4 text-emerald-700" />
                              Activate
                            </span>
                          ) : (
                            <span className="inline-flex gap-1">
                              <PauseCircle className="w-4 h-4 text-amber-700" />
                              Deactivate
                            </span>
                          )}
                        </button>

                        <button
                          type="button"
                          disabled={row.status === "Sent"}
                          onClick={() => handleDeleteRow(row)}
                          className="p-1.5 rounded-md text-red-600 hover:bg-red-50 cursor-pointer"
                          title="Delete Slot"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* PREVIEW MODAL */}
      {previewRow && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          onClick={() => setPreviewRow(null)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl border border-gray-200 max-w-4xl w-full h-[88vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-gray-200 bg-gray-50 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-gray-900">
                  {previewRow.scheduleCode} — {previewRow.topic}
                </h3>
                <p className="text-xs text-gray-600 mt-0.5">
                  Subject: <strong>{previewRow.subject}</strong> &middot;
                  Scheduled: {previewRow.scheduledDate} at{" "}
                  {previewRow.sendTimeIst} IST
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewRow(null)}
                className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-200 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 bg-[#EFECE3] p-4 flex justify-center overflow-auto">
              <iframe
                title={`Scheduled Preview ${previewRow.scheduleCode}`}
                srcDoc={previewRow.htmlContent}
                sandbox=""
                className="bg-white rounded-lg shadow border border-gray-300 w-full max-w-[740px] min-h-full"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Scheduler() {
  const mode = useSearchParams().get("mode");
  return (
    <>
      <div className="m-5 flex flex-wrap gap-3 rounded-xl border border-emerald-100 bg-emerald-50 p-4">
        <Link
          className="font-semibold text-emerald-900 underline"
          href="/email-marketing/scheduler"
        >
          Schedule planner & existing slots
        </Link>
        <Link
          className="font-semibold text-emerald-900 underline"
          href="/email-marketing/scheduler?mode=delivery"
        >
          Approved delivery & two-per-month automation
        </Link>
        <p className="w-full text-sm text-slate-600">
          Planning slots retain existing records. Actual sending uses reviewed
          campaign versions, private tests and approval in delivery controls.
        </p>
      </div>
      {mode === "delivery" ? (
        <Workbench view="automation" />
      ) : (
        <ExistingSchedulePlanner />
      )}
    </>
  );
}
export default function Page() {
  return (
    <Suspense>
      <Scheduler />
    </Suspense>
  );
}
