"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CalendarClock,
  Check,
  Code2,
  Copy,
  Download,
  Eye,
  Monitor,
  Save,
  Smartphone,
  Sparkles,
  Wand2,
} from "lucide-react";

const LAYOUT_OPTIONS = [
  {
    id: "editorial",
    name: "Editorial Product Showcase",
    desc: "Luxury hero + gold-accented feature cards + heritage CTA",
  },
  {
    id: "newsletter",
    name: "Newsletter & Wellness Digest",
    desc: "Clean editorial digest cards for monthly tips & updates",
  },
  {
    id: "b2b_trade",
    name: "B2B Trade & Distributor Brief",
    desc: "3-KPI executive band + trade margin & bulk enquiry CTAs",
  },
  {
    id: "festive_offer",
    name: "Festive / Seasonal Offer Spotlight",
    desc: "Highlighted seasonal callout box + promotional showcase",
  },
] as const;

const AUDIENCES = [
  "All Database Clients & Trade Partners",
  "Distributors & Super Stockists",
  "Retailers & Pharmacies",
  "Doctors & Ayurvedic Clinics",
  "Direct Wellness Clients",
];

const TONES = [
  "Executive & Luxury Ayurveda",
  "Warm & Educational",
  "Direct B2B / Commercial",
  "Festive & Celebratory",
];

export default function AiEmailGeneratorPage() {
  const [topic, setTopic] = useState("");
  const [highlights, setHighlights] = useState("");
  const [layout, setLayout] = useState<(typeof LAYOUT_OPTIONS)[number]["id"]>("editorial");
  const [audience, setAudience] = useState(AUDIENCES[0]);
  const [tone, setTone] = useState(TONES[0]);
  const [ctaText, setCtaText] = useState("Submit Enquiry →");
  const [ctaUrl, setCtaUrl] = useState("https://staging-kairali-crm.vercel.app/launch-enquiry");
  const [includePriyaChat, setIncludePriyaChat] = useState(true);
  const [includeConcernStrip, setIncludeConcernStrip] = useState(true);
  const [includeEnquiryBox, setIncludeEnquiryBox] = useState(true);

  const [generating, setGenerating] = useState(false);
  const [savingToLib, setSavingToLib] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [generatedSubject, setGeneratedSubject] = useState("");
  const [generatedHtml, setGeneratedHtml] = useState("");
  const [usedAi, setUsedAi] = useState(false);
  const [savedTemplateId, setSavedTemplateId] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<"preview" | "code">("preview");
  const [deviceMode, setDeviceMode] = useState<"desktop" | "mobile">("desktop");
  const [copied, setCopied] = useState(false);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setSavedTemplateId(null);
    setGenerating(true);

    try {
      const res = await fetch("/api/email/generator", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topic,
          highlights,
          layout,
          audience,
          tone,
          ctaText,
          ctaUrl,
          includePriyaChat,
          includeConcernStrip,
          includeEnquiryBox,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorMsg(data.error || "Failed to generate email template.");
        return;
      }

      setGeneratedSubject(data.subject || topic);
      setGeneratedHtml(data.htmlContent || "");
      setUsedAi(Boolean(data.usedAi));
      setViewMode("preview");
      setSuccessMsg(
        data.usedAi
          ? "AI-crafted Kairali inline-CSS email generated! Preview it on the right, save to library, or schedule directly."
          : "Brand-styled Kairali inline-CSS email generated! Preview it on the right, save to library, or schedule directly."
      );
    } catch (err: any) {
      setErrorMsg(err?.message || "Network error while generating template.");
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveToLibrary = async () => {
    if (!generatedHtml) return;
    setSavingToLib(true);
    setErrorMsg(null);
    try {
      const category =
        layout === "b2b_trade"
          ? "B2B / Trade"
          : layout === "newsletter"
            ? "Newsletter"
            : layout === "festive_offer"
              ? "Promotional"
              : "Product Launch";

      const res = await fetch("/api/email/templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: topic.trim().slice(0, 120),
          category,
          subject: generatedSubject || topic,
          description: `Auto-generated (${layout}) for ${audience}.`,
          htmlContent: generatedHtml,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorMsg(data.error || "Could not save template to library.");
        return;
      }
      setSavedTemplateId(data.template?.id || "saved");
      setSuccessMsg("Saved to Email Templates Library! Now available in Templates Library, Campaigns, and Auto Scheduler.");
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to save template.");
    } finally {
      setSavingToLib(false);
    }
  };

  const handleCopyHtml = async () => {
    if (!generatedHtml) return;
    try {
      await navigator.clipboard.writeText(generatedHtml);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      alert("Clipboard copy failed. Switch to HTML Code view to copy.");
    }
  };

  const handleDownloadHtml = () => {
    if (!generatedHtml) return;
    const blob = new Blob([generatedHtml], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const slug = topic
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 50);
    a.href = url;
    a.download = `${slug || "kairali-emailer"}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto space-y-6">
      {/* HEADER */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs text-gray-500 mb-1">
            <Link href="/email-marketing" className="hover:text-emerald-800 inline-flex items-center gap-1">
              <ArrowLeft className="w-3.5 h-3.5" />
              Email Marketing
            </Link>
            <span>/</span>
            <span className="text-gray-700 font-medium">AI Email Generator</span>
          </div>
          <h1 className="text-2xl md:text-3xl font-bold text-gray-900 flex items-center gap-2.5">
            <Sparkles className="w-7 h-7 text-amber-600" />
            AI Email Template Generator
          </h1>
          <p className="text-sm text-gray-600 mt-1">
            Enter your monthly topic, key points, and layout preference — automatically generates a 680px inline-CSS, anti-spam Kairali HTML email ready for library save or scheduling.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Link
            href="/email-marketing/scheduler"
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-900 hover:bg-emerald-800 rounded-lg transition"
          >
            <CalendarClock className="w-4 h-4 text-amber-300" />
            Auto Scheduler (2/Month)
          </Link>
          <Link
            href="/email-marketing/templates"
            className="px-4 py-2 text-xs font-semibold text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition"
          >
            Templates Library
          </Link>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs sm:text-sm text-red-700 font-medium">
          {errorMsg}
        </div>
      )}
      {successMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs sm:text-sm text-emerald-900 font-medium">
          {successMsg}
        </div>
      )}

      {/* SPLIT STUDIO: LEFT BRIEF INPUTS + RIGHT LIVE OUTPUT */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT: INPUT FORM */}
        <form
          onSubmit={handleGenerate}
          className="lg:col-span-5 bg-white border border-gray-200 rounded-xl shadow-sm p-5 space-y-4"
        >
          <div>
            <label className="block text-xs font-bold text-gray-800 mb-1">
              1. Email Topic / Campaign Theme *
            </label>
            <input
              type="text"
              required
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="e.g. Winter Joint & Mobility Care — Kizhi Potli & Kairtis Oil"
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:border-emerald-700"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-800 mb-1">
              2. What Should Go Into This Emailer? (Products, Offers, Key Points) *
            </label>
            <textarea
              required
              rows={5}
              value={highlights}
              onChange={(e) => setHighlights(e.target.value)}
              placeholder={"- Kizhi Potli + Free 10 ml Kairtis Oil (MRP Rs. 210): soothing warmth for joints\n- Triphala Tablets (60 Tabs, Rs. 280): classical digestive wellness\n- Special distributor & clinic bulk packs available pan-India"}
              className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:outline-none focus:border-emerald-700"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-800 mb-1.5">
              3. Choose Email Layout Style *
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {LAYOUT_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setLayout(opt.id)}
                  className={`text-left p-2.5 rounded-lg border transition cursor-pointer ${
                    layout === opt.id
                      ? "bg-emerald-50 border-emerald-800 ring-1 ring-emerald-800/30"
                      : "bg-white border-gray-200 hover:border-gray-300"
                  }`}
                >
                  <div className="text-xs font-bold text-gray-900">{opt.name}</div>
                  <div className="text-[11px] text-gray-500 mt-0.5 leading-snug">{opt.desc}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-gray-800 mb-1">Target Audience</label>
              <select
                value={audience}
                onChange={(e) => setAudience(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:outline-none focus:border-emerald-700"
              >
                {AUDIENCES.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-800 mb-1">Writing Tone</label>
              <select
                value={tone}
                onChange={(e) => setTone(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:outline-none focus:border-emerald-700"
              >
                {TONES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-gray-800 mb-1">Primary CTA Button Text</label>
              <input
                type="text"
                value={ctaText}
                onChange={(e) => setCtaText(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:outline-none focus:border-emerald-700"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-800 mb-1">Primary CTA Link (HTTPS)</label>
              <input
                type="url"
                value={ctaUrl}
                onChange={(e) => setCtaUrl(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:outline-none focus:border-emerald-700"
              />
            </div>
          </div>

          <div className="pt-1 space-y-2 border-t border-gray-100">
            <div className="text-xs font-bold text-gray-800">Include Brand Modules:</div>
            <label className="flex items-center gap-2 text-xs text-gray-700 cursor-pointer">
              <input
                type="checkbox"
                checked={includeEnquiryBox}
                onChange={(e) => setIncludeEnquiryBox(e.target.checked)}
              />
              Direct Enquiry &amp; Partnership Callout Box
            </label>
            <label className="flex items-center gap-2 text-xs text-gray-700 cursor-pointer">
              <input
                type="checkbox"
                checked={includePriyaChat}
                onChange={(e) => setIncludePriyaChat(e.target.checked)}
              />
              Chat with Priya (AI Assistant) Strip
            </label>
            <label className="flex items-center gap-2 text-xs text-gray-700 cursor-pointer">
              <input
                type="checkbox"
                checked={includeConcernStrip}
                onChange={(e) => setIncludeConcernStrip(e.target.checked)}
              />
              Start With Your Need (4 Concern Circles from kairaliproducts.in)
            </label>
          </div>

          <button
            type="submit"
            disabled={generating}
            className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-lg bg-emerald-900 hover:bg-emerald-800 text-white font-bold text-sm border border-amber-500/80 shadow-sm disabled:opacity-60 cursor-pointer transition"
          >
            <Wand2 className="w-4 h-4 text-amber-300" />
            {generating ? "Generating Premium Emailer..." : "Generate Email Template"}
          </button>
        </form>

        {/* RIGHT: LIVE PREVIEW & ACTIONS */}
        <div className="lg:col-span-7 bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
          {!generatedHtml ? (
            <div className="p-16 text-center space-y-3 text-gray-500">
              <Sparkles className="w-10 h-10 text-amber-500 mx-auto" />
              <h2 className="text-base font-bold text-gray-800">
                Your Auto-Generated Kairali Emailer Will Appear Here
              </h2>
              <p className="text-xs max-w-md mx-auto leading-relaxed">
                Fill in your topic, highlights, and preferred layout on the left, then click{" "}
                <strong>Generate Email Template</strong>. You can preview Desktop/Mobile, save directly to the Templates Library, or schedule it for your monthly cadence.
              </p>
            </div>
          ) : (
            <>
              <div className="p-4 border-b border-gray-200 bg-gray-50 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-gray-900">Generated Subject:</span>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900">
                        {usedAi ? "AI Crafted" : "Brand Engine"}
                      </span>
                    </div>
                    <div className="text-xs text-gray-700 mt-0.5">{generatedSubject}</div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={savingToLib || Boolean(savedTemplateId)}
                      onClick={handleSaveToLibrary}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold bg-emerald-900 text-white hover:bg-emerald-800 disabled:opacity-60 cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5 text-amber-300" />
                      {savedTemplateId
                        ? "Saved to Library!"
                        : savingToLib
                          ? "Saving..."
                          : "Save to Templates Library"}
                    </button>

                    <button
                      type="button"
                      onClick={handleCopyHtml}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white border border-gray-300 text-gray-800 hover:bg-gray-100 cursor-pointer"
                    >
                      {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                      {copied ? "Copied" : "Copy HTML"}
                    </button>

                    <button
                      type="button"
                      onClick={handleDownloadHtml}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white border border-gray-300 text-gray-800 hover:bg-gray-100 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      .html
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-gray-200/80">
                  <div className="inline-flex rounded-lg bg-gray-200/80 p-1">
                    <button
                      type="button"
                      onClick={() => setViewMode("preview")}
                      className={`inline-flex items-center gap-1 px-3 py-1 rounded text-xs font-semibold cursor-pointer ${
                        viewMode === "preview" ? "bg-white text-emerald-900 shadow-sm" : "text-gray-600"
                      }`}
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Live Preview
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode("code")}
                      className={`inline-flex items-center gap-1 px-3 py-1 rounded text-xs font-semibold cursor-pointer ${
                        viewMode === "code" ? "bg-white text-emerald-900 shadow-sm" : "text-gray-600"
                      }`}
                    >
                      <Code2 className="w-3.5 h-3.5" />
                      HTML Code
                    </button>
                  </div>

                  {viewMode === "preview" && (
                    <div className="inline-flex rounded-lg bg-gray-200/80 p-1">
                      <button
                        type="button"
                        onClick={() => setDeviceMode("desktop")}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium cursor-pointer ${
                          deviceMode === "desktop" ? "bg-white text-gray-900 shadow-sm" : "text-gray-600"
                        }`}
                      >
                        <Monitor className="w-3.5 h-3.5" />
                        Desktop
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeviceMode("mobile")}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium cursor-pointer ${
                          deviceMode === "mobile" ? "bg-white text-gray-900 shadow-sm" : "text-gray-600"
                        }`}
                      >
                        <Smartphone className="w-3.5 h-3.5" />
                        Mobile
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {viewMode === "preview" ? (
                <div className="bg-[#EFECE3] p-4 flex justify-center overflow-x-auto">
                  <iframe
                    key={`gen-${deviceMode}-${generatedHtml.length}`}
                    title="Generated Email Preview"
                    srcDoc={generatedHtml}
                    sandbox="allow-popups allow-popups-to-escape-sandbox allow-forms"
                    className="bg-white rounded-lg shadow border border-gray-300"
                    style={{
                      width: deviceMode === "desktop" ? "100%" : "390px",
                      maxWidth: deviceMode === "desktop" ? "740px" : "390px",
                      height: "700px",
                    }}
                  />
                </div>
              ) : (
                <div className="p-4 bg-slate-950 text-slate-100">
                  <pre className="text-xs font-mono overflow-auto max-h-[680px] whitespace-pre-wrap break-all">
                    {generatedHtml}
                  </pre>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
