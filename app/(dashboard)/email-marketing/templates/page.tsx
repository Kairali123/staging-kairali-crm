"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Check,
  Code2,
  Copy,
  Download,
  Eye,
  FileCode,
  FileText,
  ImageDown,
  Mail,
  Monitor,
  Plus,
  Search,
  Send,
  Smartphone,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  EMAIL_TEMPLATE_CATEGORIES,
  isVendorManagedEmailTemplate,
  type EmailTemplateItem,
} from "@/lib/email-marketing/built-in-templates";
import { EmailPreviewFrame } from "@/components/email-preview-frame";

function formatBytes(str: string): string {
  const bytes = new Blob([str]).size;
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  } catch {
    return "-";
  }
}

export default function EmailTemplatesLibraryPage() {
  const [templates, setTemplates] = useState<EmailTemplateItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [dbConnected, setDbConnected] = useState(true);
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("All");

  // Modal Viewer State (opens on row click or Preview / HTML Code button)
  const [viewerTemplate, setViewerTemplate] =
    useState<EmailTemplateItem | null>(null);
  const [viewMode, setViewMode] = useState<"preview" | "code">("preview");
  const [deviceMode, setDeviceMode] = useState<"desktop" | "mobile">("desktop");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedSubject, setCopiedSubject] = useState(false);
  const [exportingJpgId, setExportingJpgId] = useState<string | null>(null);
  const [exportingPdfId, setExportingPdfId] = useState<string | null>(null);

  // Upload / Add Modal State
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [uploadTab, setUploadTab] = useState<"editor" | "preview">("editor");
  const [saving, setSaving] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [formName, setFormName] = useState("");
  const [formCategory, setFormCategory] = useState<string>("Product Launch");
  const [formSubject, setFormSubject] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [formHtml, setFormHtml] = useState("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Send Test Email Modal State
  const [testTemplate, setTestTemplate] = useState<EmailTemplateItem | null>(
    null,
  );
  const [testTo, setTestTo] = useState("");
  const [testCc, setTestCc] = useState("");
  const [testSubject, setTestSubject] = useState("");
  const [sendingTest, setSendingTest] = useState(false);
  const [testStatus, setTestStatus] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const loadTemplates = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/email/templates", { cache: "no-store" });
      const data = await res.json();
      if (data?.templates) {
        setTemplates(data.templates);
        setDbConnected(data.dbConnected !== false);
      }
    } catch (err) {
      console.error("Failed to load email templates:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const initialLoad = window.setTimeout(() => void loadTemplates(), 0);
    return () => window.clearTimeout(initialLoad);
  }, []);

  const filteredTemplates = useMemo(() => {
    const q = search.trim().toLowerCase();
    return templates.filter((tpl) => {
      const catMatch =
        selectedCategory === "All" || tpl.category === selectedCategory;
      if (!catMatch) return false;
      if (!q) return true;
      return (
        tpl.name.toLowerCase().includes(q) ||
        tpl.subject.toLowerCase().includes(q) ||
        tpl.description.toLowerCase().includes(q) ||
        tpl.category.toLowerCase().includes(q)
      );
    });
  }, [templates, search, selectedCategory]);

  const openTemplateViewer = (
    tpl: EmailTemplateItem,
    initialMode: "preview" | "code" = "preview",
  ) => {
    setViewerTemplate(tpl);
    setViewMode(initialMode);
    setDeviceMode("desktop");
    setCopiedSubject(false);
  };

  const openSendTestModal = (tpl: EmailTemplateItem) => {
    setTestTemplate(tpl);
    setTestSubject(`[TEST] ${tpl.subject}`);
    setTestStatus(null);
  };

  const handleSendTestEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testTemplate) return;
    setTestStatus(null);
    setSendingTest(true);
    try {
      const res = await fetch("/api/email/templates/send-test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          templateId: testTemplate.id,
          to: testTo,
          cc: testCc,
          subject: testSubject,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setTestStatus({
          type: "error",
          text: data.error || "Failed to send test email.",
        });
        return;
      }
      setTestStatus({
        type: "success",
        text: `Test email sent successfully to ${(data.sentTo || []).join(", ")}!`,
      });
    } catch (err: any) {
      setTestStatus({
        type: "error",
        text: err?.message || "Network error while sending test email.",
      });
    } finally {
      setSendingTest(false);
    }
  };

  const handleCopyHtml = async (tpl: EmailTemplateItem) => {
    try {
      await navigator.clipboard.writeText(tpl.htmlContent);
      setCopiedId(tpl.id);
      setTimeout(
        () => setCopiedId((curr) => (curr === tpl.id ? null : curr)),
        2200,
      );
    } catch {
      alert(
        "Clipboard permission denied. Please open HTML Code view and copy manually.",
      );
    }
  };

  const handleCopySubject = async (subject: string) => {
    try {
      await navigator.clipboard.writeText(subject);
      setCopiedSubject(true);
      setTimeout(() => setCopiedSubject(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleDownloadHtml = (tpl: EmailTemplateItem) => {
    const blob = new Blob([tpl.htmlContent], {
      type: "text/html;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = tpl.fileName || "email-template.html";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleDownloadJpg = async (tpl: EmailTemplateItem) => {
    setExportingJpgId(tpl.id);
    try {
      const res = await fetch("/api/email/templates/export-jpg", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ templateId: tpl.id }),
      });
      const contentType = res.headers.get("content-type") || "";
      if (!res.ok || !contentType.includes("image/jpeg")) {
        const errData = await res.json().catch(() => ({}));
        alert(
          errData?.error || "Could not export JPG image. Please try again.",
        );
        return;
      }
      const blob = await res.blob();
      if (!blob || blob.size === 0) {
        alert("Exported JPG was empty. Please try again.");
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download =
        (tpl.fileName || "email-template.html").replace(/\.html?$/i, "") +
        ".jpg";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 15000);
    } catch {
      alert("Network error while exporting JPG.");
    } finally {
      setExportingJpgId(null);
    }
  };

  const handleDownloadPdf = async (tpl: EmailTemplateItem) => {
    setExportingPdfId(tpl.id);
    try {
      const res = await fetch("/api/email/templates/export-pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ templateId: tpl.id }),
      });
      const contentType = res.headers.get("content-type") || "";
      if (!res.ok || !contentType.includes("application/pdf")) {
        const errData = await res.json().catch(() => ({}));
        alert(
          errData?.error || "Could not export PDF document. Please try again.",
        );
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download =
        (tpl.fileName || "email-template.html").replace(/\.html?$/i, "") +
        ".pdf";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 15000);
    } catch {
      alert("Network error while exporting PDF.");
    } finally {
      setExportingPdfId(null);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === "string" ? reader.result : "";
      setFormHtml(text);
      if (!formName.trim()) {
        const cleanName = file.name
          .replace(/\.(html|htm)$/i, "")
          .replace(/[-_]+/g, " ")
          .replace(/\b\w/g, (c) => c.toUpperCase());
        setFormName(cleanName);
      }
      const titleMatch = text.match(/<title[^>]*>([^<]+)<\/title>/i);
      if (!formSubject.trim() && titleMatch?.[1]) {
        setFormSubject(titleMatch[1].trim());
      }
    };
    reader.readAsText(file);
  };

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    setUploadError(null);
    setSaving(true);
    try {
      const res = await fetch("/api/email/templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: formName,
          category: formCategory,
          subject: formSubject,
          description: formDescription,
          htmlContent: formHtml,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setUploadError(data.error || "Failed to save template.");
        return;
      }
      setFormName("");
      setFormSubject("");
      setFormDescription("");
      setFormHtml("");
      setUploadTab("editor");
      setIsUploadOpen(false);
      await loadTemplates();
      if (data.template) {
        openTemplateViewer(data.template, "preview");
      }
    } catch (err: any) {
      setUploadError(err?.message || "Network error while saving template.");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteTemplate = async (tpl: EmailTemplateItem) => {
    if (tpl.source === "built-in") return;
    if (
      !window.confirm(`Delete "${tpl.name}" from the Email Templates Library?`)
    )
      return;
    try {
      const res = await fetch(
        `/api/email/templates/${encodeURIComponent(tpl.id)}`,
        {
          method: "DELETE",
        },
      );
      const data = await res.json();
      if (!res.ok || !data.success) {
        alert(data.error || "Could not delete template.");
        return;
      }
      if (viewerTemplate?.id === tpl.id) setViewerTemplate(null);
      await loadTemplates();
    } catch {
      alert("Failed to delete template.");
    }
  };

  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto space-y-6">
      {/* Page Header */}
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
              Email Templates Library
            </span>
          </div>
          <h1 className="text-2xl md:text-3xl font-bold text-gray-900 flex items-center gap-2.5">
            <FileCode className="w-7 h-7 text-emerald-800" />
            Email Templates Library
          </h1>
          <p className="text-sm text-gray-600 mt-1">
            All email templates in one table view. Click any row to preview the
            template, or use the quick actions on the right to copy HTML or
            download `.html`.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Link
            href="/email-marketing/campaigns"
            className="px-4 py-2.5 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition"
          >
            View Campaigns
          </Link>
          <Link
            href="/email-marketing/intake"
            className="px-4 py-2.5 text-sm font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg"
          >
            Import email / HTML / image
          </Link>
          <button
            type="button"
            onClick={() => {
              setUploadError(null);
              setIsUploadOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-emerald-900 hover:bg-emerald-800 rounded-lg shadow-sm transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Upload / Add Template
          </button>
        </div>
      </div>

      {/* Compact Stats Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
          <div className="text-xs font-medium text-gray-500 uppercase tracking-wide">
            Total Templates
          </div>
          <div className="text-2xl font-bold text-gray-900 mt-1">
            {templates.length}
          </div>
        </div>
        <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
          <div className="text-xs font-medium text-gray-500 uppercase tracking-wide">
            Built-in Verified
          </div>
          <div className="text-2xl font-bold text-emerald-800 mt-1">
            {templates.filter((t) => t.source === "built-in").length}
          </div>
        </div>
        <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
          <div className="text-xs font-medium text-gray-500 uppercase tracking-wide">
            Uploaded Custom
          </div>
          <div className="text-2xl font-bold text-amber-700 mt-1">
            {templates.filter((t) => t.source === "uploaded").length}
          </div>
        </div>
        <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
          <div className="text-xs font-medium text-gray-500 uppercase tracking-wide">
            Library Storage
          </div>
          <div className="text-sm font-semibold mt-2 text-emerald-700">
            {dbConnected
              ? "Ready (Repo + Database)"
              : "Repo Mode (Built-in Active)"}
          </div>
        </div>
      </div>

      {/* Search & Category Filter */}
      <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm flex flex-col md:flex-row gap-3 md:items-center md:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search templates by name, subject, or category..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {["All", ...EMAIL_TEMPLATE_CATEGORIES].map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-3 py-1.5 rounded-full text-xs font-medium transition cursor-pointer ${
                selectedCategory === cat
                  ? "bg-emerald-900 text-white"
                  : "bg-gray-100 text-gray-700 hover:bg-gray-200"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* FULL-WIDTH TABLE VIEW */}
      <div className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-200 text-[11px] font-semibold uppercase tracking-wider text-gray-500">
                <th className="py-3.5 px-4 w-10">#</th>
                <th className="py-3.5 px-4">Template Name</th>
                <th className="py-3.5 px-4">Category</th>
                <th className="py-3.5 px-4">Subject Line</th>
                <th className="py-3.5 px-4 whitespace-nowrap">Size / Ver</th>
                <th className="py-3.5 px-4 whitespace-nowrap">Updated</th>
                <th className="py-3.5 px-4 text-right whitespace-nowrap">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 text-sm">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-gray-500">
                    Loading email templates...
                  </td>
                </tr>
              ) : filteredTemplates.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-gray-500">
                    <div className="flex flex-col items-center gap-2">
                      <Mail className="w-8 h-8 text-gray-300" />
                      <span>No templates match your filter.</span>
                      <button
                        type="button"
                        onClick={() => {
                          setSearch("");
                          setSelectedCategory("All");
                        }}
                        className="text-emerald-800 text-xs font-semibold hover:underline cursor-pointer"
                      >
                        Reset filters
                      </button>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredTemplates.map((tpl, idx) => (
                  <tr
                    key={tpl.id}
                    onClick={() => openTemplateViewer(tpl, "preview")}
                    className="hover:bg-emerald-50/40 transition-colors cursor-pointer group"
                  >
                    <td className="py-4 px-4 text-xs text-gray-400 font-mono">
                      {idx + 1}
                    </td>

                    <td className="py-4 px-4 min-w-[230px]">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-gray-900 group-hover:text-emerald-900 transition">
                          {tpl.name}
                        </span>
                        <span
                          className={`text-[10px] font-semibold px-1.5 py-0.5 rounded shrink-0 ${
                            tpl.source === "built-in"
                              ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                              : "bg-blue-50 text-blue-700 border border-blue-200"
                          }`}
                        >
                          {tpl.source === "built-in" ? "Built-in" : "Uploaded"}
                        </span>
                      </div>
                      {tpl.description && (
                        <p className="text-xs text-gray-500 mt-0.5 line-clamp-1 max-w-md">
                          {tpl.description}
                        </p>
                      )}
                    </td>

                    <td className="py-4 px-4 whitespace-nowrap">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-50 text-amber-900 border border-amber-200">
                        {tpl.category}
                      </span>
                    </td>

                    <td className="py-4 px-4 max-w-xs">
                      <div
                        className="text-xs text-gray-700 truncate"
                        title={tpl.subject}
                      >
                        {tpl.subject}
                      </div>
                    </td>

                    <td className="py-4 px-4 whitespace-nowrap text-xs text-gray-600">
                      <div className="font-medium text-gray-800">
                        {formatBytes(tpl.htmlContent)}
                      </div>
                      <div className="text-[11px] text-gray-400">
                        v{tpl.version} &middot; Inline CSS
                      </div>
                    </td>

                    <td className="py-4 px-4 whitespace-nowrap text-xs text-gray-500">
                      {formatDate(tpl.updatedAt)}
                    </td>

                    {/* ALL QUICK ACTIONS ON THE RIGHT OF EACH ROW */}
                    <td
                      className="py-4 px-4 text-right whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => openSendTestModal(tpl)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold bg-amber-500 text-emerald-950 hover:bg-amber-400 transition cursor-pointer"
                          title="Send Test Email"
                        >
                          <Send className="w-3.5 h-3.5" />
                          Send Test
                        </button>

                        <Link
                          href={
                            "/email-marketing/intake?template=" +
                            encodeURIComponent(tpl.id)
                          }
                          className="inline-flex items-center px-2.5 py-1.5 rounded-md text-xs font-semibold bg-emerald-50 text-emerald-900 border border-emerald-200"
                        >
                          Use in reviewed campaign
                        </Link>
                        <Link
                          href={
                            "/email-marketing/reports?template=" +
                            encodeURIComponent(tpl.id)
                          }
                          className="inline-flex items-center px-2.5 py-1.5 rounded-md text-xs font-semibold bg-sky-50 text-sky-900 border border-sky-200"
                        >
                          View reports
                        </Link>
                        <button
                          type="button"
                          onClick={() => openTemplateViewer(tpl, "preview")}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold bg-emerald-900 text-white hover:bg-emerald-800 transition cursor-pointer"
                          title="Preview Template"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Preview
                        </button>

                        <button
                          type="button"
                          onClick={() => openTemplateViewer(tpl, "code")}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium bg-gray-100 text-gray-800 hover:bg-gray-200 transition cursor-pointer"
                          title="View HTML Code"
                        >
                          <Code2 className="w-3.5 h-3.5" />
                          HTML
                        </button>

                        <button
                          type="button"
                          onClick={() => handleCopyHtml(tpl)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium transition cursor-pointer ${
                            copiedId === tpl.id
                              ? "bg-emerald-100 text-emerald-900 border border-emerald-300"
                              : "bg-gray-100 text-gray-800 hover:bg-gray-200"
                          }`}
                          title="Copy HTML Code"
                        >
                          {copiedId === tpl.id ? (
                            <>
                              <Check className="w-3.5 h-3.5" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              Copy
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDownloadHtml(tpl)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium bg-gray-100 text-gray-800 hover:bg-gray-200 transition cursor-pointer"
                          title="Download .html File"
                        >
                          <Download className="w-3.5 h-3.5" />
                          HTML
                        </button>

                        <button
                          type="button"
                          disabled={exportingJpgId === tpl.id}
                          onClick={() => handleDownloadJpg(tpl)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold bg-blue-50 text-blue-800 border border-blue-200 hover:bg-blue-100 disabled:opacity-60 transition cursor-pointer"
                          title="Download Full-Page JPG Image"
                        >
                          <ImageDown className="w-3.5 h-3.5" />
                          {exportingJpgId === tpl.id ? "JPG..." : "JPG"}
                        </button>

                        <button
                          type="button"
                          disabled={exportingPdfId === tpl.id}
                          onClick={() => handleDownloadPdf(tpl)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold bg-rose-50 text-rose-800 border border-rose-200 hover:bg-rose-100 disabled:opacity-60 transition cursor-pointer"
                          title="Download Full-Page PDF"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          {exportingPdfId === tpl.id ? "PDF..." : "PDF"}
                        </button>

                        {tpl.source === "uploaded" && (
                          <button
                            type="button"
                            onClick={() => handleDeleteTemplate(tpl)}
                            className="inline-flex items-center p-1.5 rounded-md text-red-600 hover:bg-red-50 transition cursor-pointer"
                            title="Delete Template"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* CLICK-TO-VIEW TEMPLATE PREVIEW & HTML CODE MODAL */}
      {viewerTemplate && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3 md:p-6"
          onClick={() => setViewerTemplate(null)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl border border-gray-200 max-w-5xl w-full h-[90vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-gray-200 bg-gray-50 space-y-3 shrink-0">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-bold text-gray-900">
                      {viewerTemplate.name}
                    </h2>
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-900 border border-amber-200">
                      {viewerTemplate.category}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-gray-600">
                    <span className="font-semibold text-gray-800">
                      Subject:
                    </span>
                    <span>{viewerTemplate.subject}</span>
                    <button
                      type="button"
                      onClick={() => handleCopySubject(viewerTemplate.subject)}
                      className="text-emerald-800 hover:underline font-semibold cursor-pointer"
                    >
                      {copiedSubject ? "Copied!" : "Copy Subject"}
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setViewerTemplate(null)}
                  className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-200 cursor-pointer shrink-0"
                  title="Close"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Toolbar: Preview/Code + Desktop/Mobile + Copy/Download */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-gray-200/80">
                <div className="flex items-center gap-2">
                  <div className="inline-flex rounded-lg bg-gray-200/80 p-1">
                    <button
                      type="button"
                      onClick={() => setViewMode("preview")}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer ${
                        viewMode === "preview"
                          ? "bg-white text-emerald-900 shadow-sm"
                          : "text-gray-600 hover:text-gray-900"
                      }`}
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Live Preview
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode("code")}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer ${
                        viewMode === "code"
                          ? "bg-white text-emerald-900 shadow-sm"
                          : "text-gray-600 hover:text-gray-900"
                      }`}
                    >
                      <Code2 className="w-3.5 h-3.5" />
                      HTML Code ({formatBytes(viewerTemplate.htmlContent)})
                    </button>
                  </div>

                  {viewMode === "preview" && (
                    <div className="inline-flex rounded-lg bg-gray-200/80 p-1">
                      <button
                        type="button"
                        onClick={() => setDeviceMode("desktop")}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition cursor-pointer ${
                          deviceMode === "desktop"
                            ? "bg-white text-gray-900 shadow-sm"
                            : "text-gray-600 hover:text-gray-900"
                        }`}
                      >
                        <Monitor className="w-3.5 h-3.5" />
                        Desktop
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeviceMode("mobile")}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition cursor-pointer ${
                          deviceMode === "mobile"
                            ? "bg-white text-gray-900 shadow-sm"
                            : "text-gray-600 hover:text-gray-900"
                        }`}
                      >
                        <Smartphone className="w-3.5 h-3.5" />
                        Mobile
                      </button>
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openSendTestModal(viewerTemplate)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-amber-500 text-emerald-950 hover:bg-amber-400 transition cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                    Send Test Email
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCopyHtml(viewerTemplate)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-emerald-900 text-white hover:bg-emerald-800 transition cursor-pointer"
                  >
                    {copiedId === viewerTemplate.id ? (
                      <>
                        <Check className="w-4 h-4" />
                        HTML Copied!
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4" />
                        Copy HTML Code
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadHtml(viewerTemplate)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-white border border-gray-300 text-gray-800 hover:bg-gray-100 transition cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    Download .html
                  </button>
                  <button
                    type="button"
                    disabled={exportingJpgId === viewerTemplate.id}
                    onClick={() => handleDownloadJpg(viewerTemplate)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60 transition cursor-pointer"
                  >
                    <ImageDown className="w-4 h-4" />
                    {exportingJpgId === viewerTemplate.id
                      ? "Exporting JPG..."
                      : "Download JPG"}
                  </button>
                  <button
                    type="button"
                    disabled={exportingPdfId === viewerTemplate.id}
                    onClick={() => handleDownloadPdf(viewerTemplate)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-60 transition cursor-pointer"
                  >
                    <FileText className="w-4 h-4" />
                    {exportingPdfId === viewerTemplate.id
                      ? "Exporting PDF..."
                      : "Download PDF"}
                  </button>
                </div>
              </div>
            </div>

            {isVendorManagedEmailTemplate(viewerTemplate) && (
              <div className="px-5 py-3 text-xs text-amber-950 bg-amber-50 border-b border-amber-200">
                Mailercloud delivery: copy or download this HTML and retain
                Mailercloud’s automatic unsubscribe footer. Apply
                eligible-contact and opt-out exclusions in the vendor panel,
                then send the mobile review test. Product pages are live but
                currently out of stock.
              </div>
            )}

            {/* Modal Body */}
            {viewMode === "preview" ? (
              <div className="flex-1 bg-[#EFECE3] p-4 flex justify-center overflow-auto">
                <EmailPreviewFrame
                  key={`${viewerTemplate.id}-${deviceMode}`}
                  title={`Preview: ${viewerTemplate.name}`}
                  html={viewerTemplate.htmlContent}
                  className="bg-white rounded-lg shadow-md border border-gray-300 transition-all"
                  style={{
                    width: deviceMode === "desktop" ? "100%" : "390px",
                    maxWidth: deviceMode === "desktop" ? "760px" : "390px",
                    minHeight: "100%",
                  }}
                />
              </div>
            ) : (
              <div className="flex-1 bg-slate-950 text-slate-100 p-4 overflow-auto">
                <pre className="text-xs font-mono whitespace-pre-wrap break-all leading-relaxed p-2">
                  {viewerTemplate.htmlContent}
                </pre>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SEND TEST EMAIL MODAL */}
      {testTemplate && (
        <div
          className="fixed inset-0 z-[60] bg-black/60 flex items-center justify-center p-4"
          onClick={() => setTestTemplate(null)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl border border-gray-200 max-w-lg w-full overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between bg-emerald-950 text-white">
              <div>
                <h2 className="text-base font-bold flex items-center gap-2">
                  <Send className="w-4 h-4 text-amber-400" />
                  Send Test Email
                </h2>
                <p className="text-xs text-emerald-200 mt-0.5 truncate max-w-sm">
                  {testTemplate.name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTestTemplate(null)}
                className="p-1.5 rounded-lg text-emerald-200 hover:bg-emerald-900 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSendTestEmail} className="p-6 space-y-4">
              {testStatus && (
                <div
                  className={`p-3 rounded-lg text-xs font-medium border ${
                    testStatus.type === "success"
                      ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                      : "bg-red-50 border-red-200 text-red-700"
                  }`}
                >
                  {testStatus.text}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  To Email Address(es) *
                </label>
                <input
                  type="text"
                  required
                  value={testTo}
                  onChange={(e) => setTestTo(e.target.value)}
                  placeholder="name@example.com, team@kairali.com"
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
                />
                <p className="text-[11px] text-gray-500 mt-1">
                  Separate multiple email addresses with commas (max 10
                  recipients).
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  CC Email Address(es){" "}
                  <span className="font-normal text-gray-400">(Optional)</span>
                </label>
                <input
                  type="text"
                  value={testCc}
                  onChange={(e) => setTestCc(e.target.value)}
                  placeholder="manager@kairali.com"
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Email Subject Line *
                </label>
                <input
                  type="text"
                  required
                  value={testSubject}
                  onChange={(e) => setTestSubject(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-gray-200">
                <button
                  type="button"
                  onClick={() => setTestTemplate(null)}
                  className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={sendingTest}
                  className="inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold text-white bg-emerald-900 hover:bg-emerald-800 rounded-lg shadow-sm disabled:opacity-60 cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  {sendingTest ? "Sending..." : "Send Test Email"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* UPLOAD / ADD NEW EMAIL TEMPLATE MODAL */}
      {isUploadOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => setIsUploadOpen(false)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl border border-gray-200 max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between bg-gray-50">
              <div>
                <h2 className="text-lg font-bold text-gray-900">
                  Upload / Add Email Template
                </h2>
                <p className="text-xs text-gray-500">
                  Upload an `.html` email file or paste inline-CSS HTML code to
                  store in the library for future campaigns.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsUploadOpen(false)}
                className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-200 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={handleSaveTemplate}
              className="p-6 overflow-y-auto space-y-4"
            >
              {uploadError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
                  {uploadError}
                </div>
              )}

              {/* Quick .html File Browse */}
              <div className="p-4 rounded-xl border-2 border-dashed border-emerald-800/30 bg-emerald-50/40 flex flex-col sm:flex-row items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <Upload className="w-5 h-5 text-emerald-800 shrink-0" />
                  <div className="text-xs text-gray-700">
                    <span className="font-semibold text-gray-900">
                      Upload an `.html` file
                    </span>{" "}
                    to auto-fill the HTML code &amp; title below.
                  </div>
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".html,.htm,text/html"
                  onChange={handleFileUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-white border border-emerald-800 text-emerald-900 hover:bg-emerald-900 hover:text-white transition cursor-pointer shrink-0"
                >
                  Choose .html File
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Template Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="e.g. Diwali Festive Offer Mailer"
                    className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Category *
                  </label>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
                  >
                    {EMAIL_TEMPLATE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Recommended Email Subject Line *
                </label>
                <input
                  type="text"
                  required
                  value={formSubject}
                  onChange={(e) => setFormSubject(e.target.value)}
                  placeholder="e.g. Introducing Our New Ayurvedic Wellness Range"
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Short Description (Internal Notes)
                </label>
                <input
                  type="text"
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  placeholder="Target audience, purpose, or campaign notes..."
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-gray-700">
                    HTML Code (Inline CSS) *
                  </label>
                  <div className="inline-flex rounded-md bg-gray-100 p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setUploadTab("editor")}
                      className={`px-2.5 py-1 rounded font-medium cursor-pointer ${
                        uploadTab === "editor"
                          ? "bg-white text-gray-900 shadow-sm"
                          : "text-gray-600"
                      }`}
                    >
                      Code
                    </button>
                    <button
                      type="button"
                      onClick={() => setUploadTab("preview")}
                      className={`px-2.5 py-1 rounded font-medium cursor-pointer ${
                        uploadTab === "preview"
                          ? "bg-white text-gray-900 shadow-sm"
                          : "text-gray-600"
                      }`}
                    >
                      Preview
                    </button>
                  </div>
                </div>

                {uploadTab === "editor" ? (
                  <textarea
                    required
                    rows={10}
                    value={formHtml}
                    onChange={(e) => setFormHtml(e.target.value)}
                    placeholder="<!DOCTYPE html>..."
                    className="w-full px-3 py-2 text-xs font-mono border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
                  />
                ) : (
                  <EmailPreviewFrame
                    title="Upload Preview"
                    html={
                      formHtml ||
                      "<p style='font-family:Arial;padding:24px;color:#666;'>Paste or upload HTML code to preview.</p>"
                    }
                    className="w-full h-72 border border-gray-300 rounded-lg bg-white"
                  />
                )}
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-gray-200">
                <button
                  type="button"
                  onClick={() => setIsUploadOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-sm font-semibold text-white bg-emerald-900 hover:bg-emerald-800 rounded-lg shadow-sm disabled:opacity-60 cursor-pointer"
                >
                  {saving ? "Saving..." : "Save to Library"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
