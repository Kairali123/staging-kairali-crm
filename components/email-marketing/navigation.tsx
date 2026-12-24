"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
export const emailMarketingPages = [
  ["overview", "Overview"],
  ["templates", "Templates Library"],
  ["intake", "Import Template"],
  ["review", "Review & Private Tests"],
  ["campaigns", "Campaigns"],
  ["generator", "AI Generator"],
  ["scheduler", "Scheduler"],
  ["connections", "Sending Connections"],
  ["reports", "Reports & Insights"],
] as const;
export default function EmailMarketingNavigation() {
  const path = usePathname();
  return (
    <nav
      aria-label="Email marketing sections"
      className="flex gap-2 overflow-x-auto border-b border-emerald-100 bg-white px-5 py-3"
    >
      {emailMarketingPages.map(([slug, label]) => (
        <Link
          key={slug}
          href={"/email-marketing/" + slug}
          aria-current={
            path.startsWith("/email-marketing/" + slug) ? "page" : undefined
          }
          className={
            "shrink-0 rounded-lg px-3 py-2 text-sm font-medium " +
            (path.startsWith("/email-marketing/" + slug)
              ? "bg-emerald-900 text-white"
              : "text-slate-600 hover:bg-emerald-50")
          }
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
