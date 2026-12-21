"use client";

import React from "react";
import Link from "next/link";
import { FileText, Mail, PlusCircle, Settings, ArrowRight, Sparkles, CalendarClock } from "lucide-react";

const modules = [
  {
    title: "Email Templates Library",
    description:
      "Browse all ready-to-send HTML email templates, preview desktop & mobile layouts, send test emails, copy/download inline-CSS HTML code, and upload new templates.",
    href: "/email-marketing/templates",
    icon: FileText,
    badge: "Library",
    highlight: true,
  },
  {
    title: "AI Email Generator",
    description:
      "Enter your monthly topic, key points, and layout style — automatically generates a brand-consistent 680px inline-CSS Kairali HTML email ready to save or schedule.",
    href: "/email-marketing/generator",
    icon: Sparkles,
    badge: "AI Auto-Create",
    highlight: true,
  },
  {
    title: "Auto Email Scheduler (2/Month)",
    description:
      "Set your recurring twice-a-month email cadence, auto-fill upcoming monthly slots, and auto-generate HTML templates ready for Vendor API dispatch.",
    href: "/email-marketing/scheduler",
    icon: CalendarClock,
    badge: "2 / Month",
    highlight: true,
  },
  {
    title: "Create Campaign Studio",
    description:
      "Build vendor-ready email campaigns like Brevo / Mailchimp — link a library template or paste custom HTML code and get a unique Campaign ID & Vendor API payload.",
    href: "/email-marketing/campaigns/create",
    icon: PlusCircle,
    badge: "Campaign Studio",
    highlight: false,
  },
  {
    title: "Email Campaigns",
    description:
      "View active, scheduled, and completed email campaigns with delivery status and recipient tracking.",
    href: "/email-marketing/campaigns",
    icon: Mail,
    badge: "Analytics",
    highlight: false,
  },
  {
    title: "Email Configuration",
    description:
      "Manage SMTP / transactional email providers, sender domains, and delivery settings.",
    href: "/admin/email-configuration",
    icon: Settings,
    badge: "Admin",
    highlight: false,
  },
];

export default function EmailMarketingHubPage() {
  return (
    <div className="p-6 md:p-8 max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold text-gray-900">Email Marketing</h1>
          <p className="text-sm text-gray-600 mt-1">
            Manage reusable HTML email templates, launch campaigns, and configure email delivery providers.
          </p>
        </div>
        <Link
          href="/email-marketing/templates"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-900 hover:bg-emerald-800 text-white text-sm font-semibold shadow-sm transition"
        >
          <FileText className="w-4 h-4" />
          Open Templates Library
        </Link>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {modules.map((mod) => {
          const Icon = mod.icon;
          return (
            <Link
              key={mod.href}
              href={mod.href}
              className={`group block rounded-xl p-6 border transition shadow-sm hover:shadow-md ${
                mod.highlight
                  ? "bg-emerald-50/40 border-emerald-800/30 hover:border-emerald-800"
                  : "bg-white border-gray-200 hover:border-gray-300"
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div
                  className={`p-2.5 rounded-lg ${
                    mod.highlight
                      ? "bg-emerald-900 text-amber-300"
                      : "bg-gray-100 text-gray-700 group-hover:bg-emerald-900 group-hover:text-white transition"
                  }`}
                >
                  <Icon className="w-5 h-5" />
                </div>
                <span
                  className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${
                    mod.highlight
                      ? "bg-amber-100 text-amber-900"
                      : "bg-gray-100 text-gray-600"
                  }`}
                >
                  {mod.badge}
                </span>
              </div>

              <h2 className="text-lg font-bold text-gray-900 mt-4 group-hover:text-emerald-900 transition">
                {mod.title}
              </h2>
              <p className="text-sm text-gray-600 mt-1.5 leading-relaxed">{mod.description}</p>

              <div className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 group-hover:translate-x-0.5 transition">
                Open Module
                <ArrowRight className="w-3.5 h-3.5" />
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
