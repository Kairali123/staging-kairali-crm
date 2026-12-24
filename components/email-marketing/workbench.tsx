"use client";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowUpRight,
  ArrowRight,
  BarChart3,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  FileCode2,
  Inbox,
  LayoutDashboard,
  Link2,
  Loader2,
  Mail,
  Monitor,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings2,
  ShieldCheck,
  Smartphone,
  Sparkles,
  TriangleAlert,
  Upload,
  X,
  Eye,
  Pause,
  Copy,
  Download,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  AreaChart,
  Area,
  Legend,
} from "recharts";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import type {
  Campaign,
  HistoryRow,
  Settings,
} from "@/lib/email-marketing/workbench/model";
import { parseCsv } from "@/lib/email-marketing/workbench/csv";
import s from "./workbench.module.css";
import UploadedReports, { UploadedSummary } from "./uploaded-reports";
import {
  reportFiles,
  latestReports,
} from "@/lib/email-marketing/workbench/uploaded-report-model";
import type {
  UploadedReport,
  ReportingCampaign,
} from "@/lib/email-marketing/workbench/uploaded-report-model";
export type View =
  "overview" | "intake" | "review" | "automation" | "connections" | "reports";
type Listing = Pick<
  Campaign,
  | "id"
  | "name"
  | "subject"
  | "brand"
  | "status"
  | "version"
  | "scheduledAt"
  | "plannedAt"
  | "updatedAt"
  | "source"
  | "mode"
> & { blocks: number };
type Metrics = {
  queued: number;
  processing: number;
  accepted: number;
  delivered: number;
  rejected: number;
  uncertain: number;
  suppressed: number;
  opens: number;
  clicks: number;
  bounces: number;
  complaints: number;
  unsubscribed: number;
  openRate: number;
  ctr: number;
  deliveryKnown: boolean;
};
type Report = HistoryRow & { warnings: string[] };
interface Data {
  settings: Settings & { intake: Settings["intake"] & { connected: boolean } };
  canManage: boolean;
  deliveryEnabled: boolean;
  deliveryLimits: {
    batch: number;
    concurrency: number;
    daily: number;
    hourly: number;
  };
  providers: { code: string; configured: boolean; detail: string }[];
  campaigns: Listing[];
  selected: Campaign | null;
  audience: { eligible: number; excluded: Record<string, number> } | null;
  metrics: Metrics;
  testMetrics: Metrics;
  clicks: { url: string; unique: number; total: number }[];
  testClicks: { url: string; unique: number; total: number }[];
  demo: Report[];
  uploadedReports: UploadedReport[];
  reportingCampaigns: ReportingCampaign[];
  performance: { month: string; sent: number; delivered: number }[];
  limits: Record<string, boolean>;
}
const fmt = (n: number) => new Intl.NumberFormat("en-IN").format(n || 0);
const when = (value?: string) =>
  value
    ? new Date(value).toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
        dateStyle: "medium",
        timeStyle: "short",
      }) + " IST"
    : "—";
const label = (v: string) =>
  v.replaceAll("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());
const Badge = ({ value }: { value: string }) => (
  <span
    className={`${s.pill} ${["draft", "corrections", "paused"].includes(value) ? s.amber : ["sending", "scheduled"].includes(value) ? s.blue : ""}`}
  >
    {label(value)}
  </span>
);
function Kpi({
  title,
  value,
  note,
  icon: Icon = Mail,
}: {
  title: string;
  value: string;
  note: string;
  icon?: typeof Mail;
}) {
  return (
    <div className={s.kpi}>
      <div className={s.kpiLabel}>
        {title}
        <Icon size={15} />
      </div>
      <strong>{value}</strong>
      <small>{note}</small>
    </div>
  );
}
function Empty({ title, body }: { title: string; body: string }) {
  return (
    <div className={s.empty}>
      <Inbox size={30} />
      <h3>{title}</h3>
      <p>{body}</p>
      <Link className={s.primary} href="/email-marketing/intake">
        <Plus size={14} />
        Import a template
      </Link>
    </div>
  );
}
export default function Workbench({ view }: { view: View }) {
  const query = useSearchParams(),
    router = useRouter(),
    id = query.get("id") || "";
  const [data, setData] = useState<Data | null>(null),
    [busy, setBusy] = useState(""),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const load = useCallback(async () => {
    try {
      const r = await fetch(
        "/api/email/workbench" + (id ? "?id=" + encodeURIComponent(id) : ""),
        { cache: "no-store" },
      );
      const d = await r.json();
      if (!r.ok) throw Error(d.error || "Could not load email marketing");
      setData(d);
      setError("");
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not load email marketing",
      );
    }
  }, [id]);
  useEffect(() => {
    const controller = new AbortController();
    fetch(
      "/api/email/workbench" + (id ? "?id=" + encodeURIComponent(id) : ""),
      { cache: "no-store", signal: controller.signal },
    )
      .then(async (r) => {
        const value = await r.json();
        if (!r.ok) throw Error(value.error || "Could not load email marketing");
        setData(value);
        setError("");
      })
      .catch((e) => {
        if (e.name !== "AbortError") setError(e.message);
      });
    return () => controller.abort();
  }, [id]);
  const act = async (action: string, extra: Record<string, unknown> = {}) => {
    setBusy(action);
    setError("");
    setNotice("");
    try {
      const c = data?.selected;
      const r = await fetch("/api/email/workbench", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          ...(c ? { id: c.id, revision: c.revision } : {}),
          ...extra,
        }),
      });
      const d = await r.json();
      if (!r.ok) throw Error(d.error || "Action failed");
      setNotice(
        d.message ||
          {
            test: "Private test queued. Delivery runs on the next worker tick.",
            approve: "This exact version is approved.",
            schedule: "Approved email scheduled.",
            edit: "New version saved. Recheck and test before approval.",
          }[action] ||
          "Saved successfully.",
      );
      await load();
      return d;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Action failed");
      return null;
    } finally {
      setBusy("");
    }
  };
  const choose = (next: string, target: View = "review") =>
    router.push(
      (target === "automation"
        ? "/email-marketing/scheduler?mode=delivery&id="
        : "/email-marketing/" + target + "?id=") + encodeURIComponent(next),
    );
  return (
    <div className={s.app}>
      <header className={s.top}>
        <div>
          <div className={s.eyebrow}>KAIRALI · GROWTH WORKSPACE</div>
          <h1>Email Marketing</h1>
          <p className={s.muted}>
            Create thoughtfully. Deliver confidently. Know what worked.
          </p>
        </div>
        <div className={s.actions}>
          <span className={`${s.pill} ${data?.deliveryEnabled ? "" : s.amber}`}>
            {data?.deliveryEnabled ? "Delivery enabled" : "Delivery paused"}
          </span>
          <button
            className={s.secondary}
            onClick={() => load()}
            aria-label="Refresh dashboard"
          >
            <RefreshCw size={14} />
          </button>
          <Link className={s.primary} href="/email-marketing/intake">
            <Plus size={15} />
            New email
          </Link>
        </div>
      </header>
      {error && (
        <div role="alert" className={`${s.notice} ${s.error}`}>
          {error}
          <button aria-label="Dismiss error" onClick={() => setError("")}>
            <X size={15} />
          </button>
        </div>
      )}
      {notice && (
        <div role="status" className={`${s.notice} ${s.success}`}>
          {notice}
          <button aria-label="Dismiss notice" onClick={() => setNotice("")}>
            <X size={15} />
          </button>
        </div>
      )}
      {!data ? (
        <div className={s.empty}>
          <Loader2 className={s.spinner} size={25} />
          <p>
            {error
              ? "Check the connection and try Refresh."
              : "Loading your email workspace…"}
          </p>
        </div>
      ) : (
        <>
          {Object.values(data.limits).some(Boolean) && (
            <div className={`${s.notice} ${s.error}`}>
              A report query reached its data limit. Totals shown may be
              incomplete; narrow the report to one campaign.
            </div>
          )}
          {view === "overview" && <Overview d={data} choose={choose} />}
          {view === "intake" && (
            <Intake d={data} busy={busy} act={act} choose={choose} />
          )}
          {view === "review" && (
            <Review
              key={
                (data.selected?.id || "none") + ":" + data.selected?.revision
              }
              d={data}
              busy={busy}
              act={act}
              choose={choose}
            />
          )}
          {view === "automation" && (
            <Automation
              key={JSON.stringify(data.settings.cadence)}
              d={data}
              busy={busy}
              act={act}
              choose={choose}
            />
          )}
          {view === "connections" && (
            <Connections
              key={JSON.stringify(data.settings)}
              d={data}
              busy={busy}
              act={act}
            />
          )}
          {view === "reports" && (
            <Reports
              d={data}
              act={act}
              busy={busy}
              choose={choose}
              actionError={error}
            />
          )}
        </>
      )}
      <footer className={s.footer}>
        <span>
          KAIRALI EMAIL WORKSPACE · All scheduling times in Asia/Kolkata
        </span>
        <span>Worker heartbeat: {when(data?.settings.heartbeat)}</span>
      </footer>
    </div>
  );
}
type Action = (action: string, extra?: Record<string, unknown>) => Promise<any>;
type Props = {
  d: Data;
  busy: string;
  act: Action;
  choose: (id: string, target?: View) => void;
};
function Overview({ d, choose }: Pick<Props, "d" | "choose">) {
  const router = useRouter();
  const counts = (status: string) =>
      d.campaigns.filter((c) => c.status === status).length,
    upcoming = d.campaigns
      .filter((c) => c.scheduledAt || c.plannedAt)
      .sort((a, b) =>
        (a.scheduledAt || a.plannedAt || "").localeCompare(
          b.scheduledAt || b.plannedAt || "",
        ),
      );
  const hasLive = d.performance.length > 0;
  const months = useMemo(() => {
    if (d.performance.length) return d.performance;
    const map = new Map<
      string,
      { month: string; sent: number; delivered: number; clicks: number }
    >();
    for (const r of d.demo) {
      const key = r.date.slice(0, 7),
        v = map.get(key) || { month: key, sent: 0, delivered: 0, clicks: 0 };
      v.sent += r.sent;
      v.delivered += r.delivered;
      v.clicks += r.clicks;
      map.set(key, v);
    }
    return [...map.values()].sort((a, b) => a.month.localeCompare(b.month));
  }, [d.demo, d.performance]);
  return (
    <>
      <UploadedSummary rows={d.uploadedReports || []} compact />
      <section className={s.hero}>
        <div>
          <div className={s.eyebrow}>ONE WORKFLOW. EVERY EDITION.</div>
          <h2>
            From the first draft
            <br />
            to the final click.
          </h2>
          <p>
            Your templates, reviews, monthly schedule and campaign
            results—connected in one place.
          </p>
          <div className={s.heroStats}>
            <div>
              <strong>{d.campaigns.length.toString().padStart(2, "0")}</strong>
              <span>Campaigns in workspace</span>
            </div>
            <div>
              <strong>{counts("scheduled").toString().padStart(2, "0")}</strong>
              <span>Scheduled editions</span>
            </div>
            <div>
              <strong>02</strong>
              <span>Monthly planning slots</span>
            </div>
          </div>
        </div>
        <div className={s.next}>
          <div className={s.eyebrow}>
            {upcoming.length ? "UP NEXT" : "START YOUR NEXT EDITION"}
          </div>
          <h3>{upcoming[0]?.name || "A great email starts here."}</h3>
          <p>
            {upcoming[0]
              ? `${when(upcoming[0].scheduledAt || upcoming[0].plannedAt)} · ${upcoming[0].status === "draft" ? "Content and review required" : label(upcoming[0].status)}`
              : "Upload HTML, an email file or an image. Or import from a link or your connected inbox."}
          </p>
          <button
            className={s.secondary}
            onClick={() =>
              upcoming[0]
                ? choose(upcoming[0].id)
                : router.push("/email-marketing/intake")
            }
          >
            {upcoming[0] ? "Open edition" : "Import template"}
            <ArrowUpRight size={14} />
          </button>
        </div>
      </section>
      <div className={s.kpis}>
        <Kpi
          title="Provider accepted"
          value={fmt(d.metrics.accepted)}
          note="Live audience sends · excludes tests"
          icon={Send}
        />
        <Kpi
          title="Confirmed delivered"
          value={fmt(d.metrics.delivered)}
          note="Provider delivery events only"
          icon={CheckCircle2}
        />
        <Kpi
          title="Unique link clickers"
          value={fmt(d.metrics.clicks)}
          note="Live audience · automated clicks may occur"
          icon={Link2}
        />
        <Kpi
          title="Needs your attention"
          value={fmt(
            d.campaigns.filter((c) => c.blocks > 0).length +
              d.metrics.uncertain,
          )}
          note="Campaigns with blockers + uncertain jobs"
          icon={TriangleAlert}
        />
      </div>
      <div className={s.grid}>
        <div className={s.card}>
          <div className={s.cardHead}>
            <div>
              <h2>
                {hasLive ? "Campaign performance" : "Demo performance preview"}
              </h2>
              <p className={s.muted}>
                {hasLive
                  ? "Live provider events · monthly activity"
                  : "Illustrative figures · no sheet connection"}
              </p>
            </div>
            <Link className={s.secondary} href="/email-marketing/reports">
              Explore reports
              <ArrowUpRight size={13} />
            </Link>
          </div>
          <div style={{ height: 270 }}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={months}>
                <defs>
                  <linearGradient id="emailVolume" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#75a260" stopOpacity={0.25} />
                    <stop offset="100%" stopColor="#75a260" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  strokeDasharray="3 5"
                  vertical={false}
                  stroke="#eef1e8"
                />
                <XAxis
                  dataKey="month"
                  tick={{ fontSize: 10, fill: "#87947e" }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={(v) => (v >= 1000 ? v / 1000 + "k" : v)}
                  tick={{ fontSize: 10, fill: "#87947e" }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip formatter={(v: number) => fmt(v)} />
                <Area
                  type="monotone"
                  dataKey="sent"
                  name={hasLive ? "Provider accepted" : "Demo sent"}
                  stroke="#376d50"
                  strokeWidth={2}
                  fill="url(#emailVolume)"
                />
                <Area
                  type="monotone"
                  dataKey="delivered"
                  name={hasLive ? "Confirmed delivered" : "Demo delivered"}
                  stroke="#b5c57c"
                  strokeWidth={2}
                  fill="transparent"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <p className={s.muted}>
            {hasLive
              ? "Live accepted and confirmed-delivery activity."
              : "DEMO ONLY — fictional figures for layout preview. Not included in live totals."}
          </p>
        </div>
        <div className={s.card}>
          <div className={s.cardHead}>
            <h2>Your production flow</h2>
            <span className={s.pill}>Live workspace</span>
          </div>
          {[
            {
              name: "Draft & corrections",
              value: counts("draft") + counts("corrections"),
              icon: FileCode2,
              note: "Imported content waiting for review",
            },
            {
              name: "Tested & approved",
              value: counts("tested") + counts("approved"),
              icon: ShieldCheck,
              note: "Received tests and release review",
            },
            {
              name: "Scheduled",
              value: counts("scheduled"),
              icon: CalendarClock,
              note: "Approved content with a send time",
            },
            {
              name: "Dispatch finished",
              value: counts("sent"),
              icon: Send,
              note: "See provider events for delivery proof",
            },
          ].map((x) => (
            <div key={x.name} className={s.stageRow}>
              <span>
                <x.icon size={16} />
              </span>
              <div>
                <b>{x.name}</b>
                <small>{x.note}</small>
              </div>
              <strong>{x.value.toString().padStart(2, "0")}</strong>
            </div>
          ))}
          <div className={s.divider} />
          <p className={s.muted}>
            Inbox {d.settings.intake.connected ? "connected" : "not connected"}{" "}
            · {d.providers.filter((p) => p.configured).length} sending
            connection(s) configured
          </p>
          <Link href="/email-marketing/connections" className={s.secondary}>
            Manage connections
            <ChevronRight size={13} />
          </Link>
        </div>
      </div>
      <CampaignTable d={d} choose={choose} title="Recent editions" />
    </>
  );
}
function CampaignTable({
  d,
  choose,
  title = "All editions",
}: Pick<Props, "d" | "choose"> & { title?: string }) {
  return (
    <section className={s.card}>
      <div className={s.cardHead}>
        <h2>{title}</h2>
        <span className={s.pill}>{d.campaigns.length} editions</span>
      </div>
      {!d.campaigns.length ? (
        <Empty
          title="Your first edition awaits"
          body="Import a template to start the review, test and scheduling workflow."
        />
      ) : (
        <div className={s.tableWrap}>
          <table className={s.table}>
            <thead>
              <tr>
                <th>Edition</th>
                <th>Source</th>
                <th>Status</th>
                <th>Planned / scheduled</th>
                <th>Audience</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {d.campaigns.map((c) => (
                <tr key={c.id}>
                  <td>
                    <button onClick={() => choose(c.id)}>{c.name}</button>
                    <small>
                      {c.subject || "Subject required"} · v{c.version}
                    </small>
                  </td>
                  <td>{label(c.source.kind)}</td>
                  <td>
                    <Badge value={c.status} />
                    {c.blocks > 0 && <small>{c.blocks} checks pending</small>}
                  </td>
                  <td>{when(c.scheduledAt || c.plannedAt)}</td>
                  <td>
                    {c.mode === "test" ? "Private test" : "Consented audience"}
                  </td>
                  <td>
                    <button
                      onClick={() => choose(c.id)}
                      aria-label={"Open " + c.name}
                    >
                      <ArrowUpRight size={15} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
function Reports({
  d,
  act,
  busy,
  choose,
  actionError,
}: Props & { actionError?: string }) {
  const [source, setSource] = useState<"live" | "demo" | "uploaded">(
      "uploaded",
    ),
    [search, setSearch] = useState(""),
    [detail, setDetail] = useState<Report | null>(null);
  const rows = d.demo.filter((r) =>
    (r.name + " " + r.subject + " " + r.date)
      .toLowerCase()
      .includes(search.toLowerCase()),
  );
  const total = (key: keyof HistoryRow) =>
    rows.reduce((sum, r) => sum + Number(r[key] || 0), 0);
  const [metric, setMetric] = useState("sent");
  const series = rows.map((r) => ({
    name: r.name.length > 22 ? r.name.slice(0, 22) + "…" : r.name,
    value: Number(r[metric as keyof Report] || 0),
    source: r,
  }));
  const exportReport = () => {
    const records: Record<string, unknown>[] =
      source === "uploaded"
        ? (d.uploadedReports || []).map((r) => ({
            campaign: r.campaignName,
            campaignDate: r.campaignDate,
            provider: r.provider,
            snapshotAt: r.snapshotAt,
            ...r.counts,
            ...Object.fromEntries(
              Object.entries(r.percentages).map(([k, v]) => [
                k + "SourcePercent",
                v,
              ]),
            ),
            providerCampaignId: r.providerCampaignId || "",
            sendStatus: r.sendStatus || "Not supplied",
            snapshotStatus: latestReports(d.uploadedReports || []).some(
              (x) => x.id === r.id,
            )
              ? "Latest"
              : "Earlier",
            originalFiles: reportFiles(r)
              .map((f) => f.fileName)
              .join("; "),
          }))
        : source === "demo"
          ? rows.map((r) => ({ ...r, warnings: r.warnings.join("; ") }))
          : [
              {
                campaign: d.selected?.name || "All live campaigns",
                ...d.metrics,
              },
            ];
    if (!records.length) return;
    const keys = Object.keys(records[0]);
    const cell = (x: unknown) => {
      let value = String(x ?? "");
      if (/^[=+@-]/.test(value)) value = "'" + value;
      return '"' + value.replaceAll('"', '""') + '"';
    };
    const csv = [
      keys.map(cell).join(","),
      ...records.map((r) => keys.map((k) => cell(r[k])).join(",")),
    ].join("\r\n");
    const url = URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8;" }),
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "kairali-email-report-" + source + ".csv";
    anchor.click();
    URL.revokeObjectURL(url);
  };
  return (
    <>
      <div className={s.cardHead}>
        <div>
          <h2>Reports & insights</h2>
          <p className={s.muted}>
            Click a campaign to see its exact results, source and tracking
            details.
          </p>
        </div>
        <div className={s.actions}>
          <button
            className={source === "uploaded" ? s.primary : s.secondary}
            onClick={() => setSource("uploaded")}
          >
            Uploaded reports
          </button>
          <button
            className={source === "demo" ? s.primary : s.secondary}
            onClick={() => setSource("demo")}
          >
            Demo preview
          </button>
          <button
            className={source === "live" ? s.primary : s.secondary}
            onClick={() => setSource("live")}
          >
            Live sending
          </button>

          <button className={s.secondary} onClick={exportReport}>
            <Download size={13} />
            Download CSV
          </button>
        </div>
      </div>
      {source === "uploaded" ? (
        <UploadedReports
          actionError={actionError}
          rows={d.uploadedReports || []}
          registered={d.reportingCampaigns || []}
          campaigns={d.campaigns}
          canManage={d.canManage}
          busy={busy}
          act={act}
        />
      ) : source === "demo" ? (
        <>
          <div className={s.notice}>
            DEMO ONLY — these fictional figures show the report layout. No
            spreadsheet is connected and these are not actual sends.
          </div>
          <div className={s.kpis}>
            <Kpi
              title="Demo sent"
              value={fmt(total("sent"))}
              note={`${rows.length} illustrative editions`}
            />
            <Kpi
              title="Demo delivered"
              value={fmt(total("delivered"))}
              note="Illustrative demo figures"
              icon={CheckCircle2}
            />
            <Kpi
              title="Demo opens"
              value={fmt(total("opens"))}
              note="Demo · not actual engagement"
              icon={Eye}
            />
            <Kpi
              title="Demo clicks"
              value={fmt(total("clicks"))}
              note="Demo · not actual engagement"
              icon={Link2}
            />
          </div>
          <section className={s.card}>
            <div className={s.cardHead}>
              <h2>Edition comparison</h2>
              <select
                aria-label="Chart metric"
                className={s.select}
                value={metric}
                onChange={(e) => setMetric(e.target.value)}
              >
                {[
                  "sent",
                  "delivered",
                  "opens",
                  "clicks",
                  "failed",
                  "unsubscribed",
                  "complaints",
                ].map((x) => (
                  <option key={x} value={x}>
                    {label(x)}
                  </option>
                ))}
              </select>
            </div>
            <div style={{ height: 330 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={series}>
                  <CartesianGrid vertical={false} stroke="#edf1e7" />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 9 }}
                    interval={0}
                    angle={-25}
                    textAnchor="end"
                    height={80}
                  />
                  <YAxis
                    tick={{ fontSize: 10 }}
                    tickFormatter={(v) => (v >= 1000 ? v / 1000 + "k" : v)}
                  />
                  <Tooltip />
                  <Bar
                    onClick={(_point, index) => setDetail(series[index].source)}
                    name={label(metric)}
                    dataKey="value"
                    fill="#5a865a"
                    radius={[5, 5, 0, 0]}
                    maxBarSize={34}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>
          <section className={s.card}>
            <div className={s.cardHead}>
              <h2>Campaign register</h2>
              <input
                className={s.select}
                placeholder="Search campaign or date…"
                aria-label="Search demo campaigns"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <div className={s.tableWrap}>
              <table className={s.table}>
                <thead>
                  <tr>
                    <th>Campaign</th>
                    <th>Date</th>
                    <th>Sent</th>
                    <th>Delivered</th>
                    <th>Open</th>
                    <th>Click</th>
                    <th>Source checks</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <button onClick={() => setDetail(r)}>{r.name}</button>
                        <small>{r.subject}</small>
                      </td>
                      <td>{r.date.slice(0, 10)}</td>
                      <td>{fmt(r.sent)}</td>
                      <td>{fmt(r.delivered)}</td>
                      <td>{fmt(r.opens)}</td>
                      <td>{fmt(r.clicks)}</td>
                      <td>
                        <span
                          className={`${s.pill} ${r.warnings.length ? s.amber : ""}`}
                        >
                          {r.warnings.length ? "Reconcile" : "Totals match"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : (
        <>
          <div className={s.actions}>
            <select
              className={s.select}
              aria-label="Select report campaign"
              value={d.selected?.id || ""}
              onChange={(e) => choose(e.target.value, "reports")}
            >
              <option value="">All live campaigns</option>
              {d.campaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            {d.selected && (
              <Link className={s.secondary} href="/email-marketing/reports">
                Clear campaign filter
              </Link>
            )}
          </div>
          <div className={s.kpis}>
            <Kpi
              title="Provider accepted"
              value={fmt(d.metrics.accepted)}
              note="Submission accepted; delivery is separate"
            />
            <Kpi
              title="Delivered"
              value={fmt(d.metrics.delivered)}
              note="Authenticated provider callbacks"
              icon={CheckCircle2}
            />
            <Kpi
              title="Unique clickers"
              value={fmt(d.metrics.clicks)}
              note="Unique recipient jobs · excludes tests"
              icon={Link2}
            />
            <Kpi
              title="Unsubscribed"
              value={fmt(d.metrics.unsubscribed)}
              note="Recipient-specific unsubscribe events"
              icon={ShieldCheck}
            />
          </div>
          <div className={s.equal}>
            <div className={s.card}>
              <h2>Delivery breakdown</h2>
              <div style={{ height: 240 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={[
                      "queued",
                      "processing",
                      "accepted",
                      "delivered",
                      "rejected",
                      "uncertain",
                      "suppressed",
                    ].map((k) => ({
                      name: label(k),
                      count: d.metrics[k as keyof Metrics],
                    }))}
                  >
                    <XAxis dataKey="name" tick={{ fontSize: 9 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
                    <Tooltip />
                    <Bar dataKey="count" fill="#5b8253" radius={[5, 5, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <p className={s.muted}>
                Accepted and delivered overlap. Opens/clicks may include privacy
                proxies and automated scanners.
              </p>
            </div>
            <div className={s.card}>
              <h2>List health & engagement</h2>
              <div className={s.reportDetail}>
                {[
                  ["Unique opens", d.metrics.opens],
                  ["Bounces", d.metrics.bounces],
                  ["Complaints", d.metrics.complaints],
                  ["Uncertain jobs", d.metrics.uncertain],
                ].map(([key, value]) => (
                  <div key={key}>
                    <small>{key}</small>
                    <strong>{fmt(Number(value))}</strong>
                  </div>
                ))}
              </div>
              <p className={s.muted}>
                Open rate:{" "}
                {d.metrics.deliveryKnown
                  ? d.metrics.openRate.toFixed(2) + "%"
                  : "Awaiting delivery evidence"}{" "}
                · CTR:{" "}
                {d.metrics.deliveryKnown
                  ? d.metrics.ctr.toFixed(2) + "%"
                  : "Awaiting delivery evidence"}
                <br />
                Denominator: unique confirmed delivered jobs.
              </p>
            </div>
          </div>
          <div className={s.card}>
            <h2>Link-by-link clicks</h2>
            {!d.clicks.length ? (
              <p className={s.empty}>No live audience click events yet.</p>
            ) : (
              <div className={s.tableWrap}>
                <table className={s.table}>
                  <thead>
                    <tr>
                      <th>Destination</th>
                      <th>Unique recipients</th>
                      <th>Total clicks</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.clicks.map((r) => (
                      <tr key={r.url}>
                        <td className={s.mono}>{r.url}</td>
                        <td>{r.unique}</td>
                        <td>{r.total}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
          <div className={s.notice}>
            Private tests are separate: {d.testMetrics.accepted} accepted ·{" "}
            {d.testMetrics.delivered} delivered · {d.testMetrics.clicks} unique
            clickers.
          </div>
        </>
      )}
      <Dialog
        open={!!detail}
        onOpenChange={(open) => {
          if (!open) setDetail(null);
        }}
      >
        <DialogContent
          style={{ maxWidth: 850, maxHeight: "90vh", overflow: "auto" }}
        >
          <DialogHeader>
            <DialogTitle>{detail?.name}</DialogTitle>
            <DialogDescription>
              {detail?.subject} · {detail?.date.slice(0, 10)}
            </DialogDescription>
          </DialogHeader>
          {detail && (
            <>
              <div className={s.reportDetail}>
                {(
                  [
                    "sent",
                    "recipients",
                    "pending",
                    "delivered",
                    "failed",
                    "opens",
                    "clicks",
                    "unsubscribed",
                    "complaints",
                  ] as const
                ).map((k) => (
                  <div key={k}>
                    <small>{label(k)}</small>
                    <strong>{fmt(detail[k])}</strong>
                  </div>
                ))}
              </div>
              <p className={s.muted}>
                Calculated clicks / reported recipients:{" "}
                {detail.recipients
                  ? ((detail.clicks / detail.recipients) * 100).toFixed(2)
                  : "0"}
                %. Historical counts are not asserted to be unique.
              </p>
              {detail.warnings.map((w) => (
                <div key={w} className={`${s.notice} ${s.error}`}>
                  {w}
                </div>
              ))}
              <div className={s.actions}>
                <span className={s.pill}>
                  DEMO DATA · No external source linked
                </span>
                {detail.templateUrl && (
                  <a
                    className={s.secondary}
                    href={
                      /^https:\/\//.test(detail.templateUrl)
                        ? detail.templateUrl
                        : undefined
                    }
                    target="_blank"
                    rel="noreferrer"
                  >
                    Original template
                    <ArrowUpRight size={13} />
                  </a>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
function Intake({ d, act, busy, choose }: Props) {
  const params = useSearchParams();
  const [kind, setKind] = useState(params.get("template") ? "library" : "html"),
    [name, setName] = useState(""),
    [subject, setSubject] = useState(""),
    [content, setContent] = useState(""),
    [reference, setReference] = useState(params.get("template") || ""),
    [mime, setMime] = useState(""),
    [fileError, setFileError] = useState(""),
    [emails, setEmails] = useState<
      {
        id: string;
        subject: string;
        from: string;
        date: string;
        imported: boolean;
      }[]
    >([]),
    [reading, setReading] = useState(false),
    [library, setLibrary] = useState<
      { id: string; name: string; subject: string }[]
    >([]);
  useEffect(() => {
    if (kind === "library")
      fetch("/api/email/templates")
        .then((r) => r.json())
        .then((v) => {
          setLibrary(v.templates || []);
          const chosen = (v.templates || []).find(
            (t: { id: string; name: string; subject: string }) =>
              t.id === params.get("template"),
          );
          if (chosen) {
            setReference(chosen.id);
            setName(chosen.name);
            setSubject(chosen.subject);
          }
        })
        .catch(() => setFileError("Template library could not be loaded"));
  }, [kind, params]);
  async function file(f?: File) {
    if (!f) return;
    setFileError("");
    if (f.size > (kind === "image" ? 1_000_000 : 2_000_000)) {
      setFileError("File is too large. Images: 1 MB; email/HTML: 2 MB.");
      return;
    }
    setName(name || f.name.replace(/\.[^.]+$/, ""));
    setReference(f.name);
    if (kind === "html") {
      setContent(await f.text());
    } else {
      const reader = new FileReader();
      reader.onload = () => {
        setContent(String(reader.result).split(",")[1] || "");
        setMime(f.type);
      };
      reader.readAsDataURL(f);
    }
  }
  async function inbox() {
    setReading(true);
    setFileError("");
    try {
      const r = await fetch("/api/email/workbench?inbox=1");
      const v = await r.json();
      if (!r.ok) throw Error(v.error);
      setEmails(v.emails);
    } catch (e) {
      setFileError(e instanceof Error ? e.message : "Inbox unavailable");
    } finally {
      setReading(false);
    }
  }
  return (
    <>
      <div className={s.grid}>
        <section className={s.card}>
          <div className={s.cardHead}>
            <div>
              <h2>Bring your next edition in</h2>
              <p className={s.muted}>
                Preserve the original design. Review every correction before
                delivery.
              </p>
            </div>
            <span className={s.badgeIcon}>
              <Upload size={19} />
            </span>
          </div>
          <div className={s.field}>
            <label htmlFor="import-kind">Import from</label>
            <select
              id="import-kind"
              value={kind}
              onChange={(e) => {
                setKind(e.target.value);
                setContent("");
                setReference("");
                setFileError("");
              }}
            >
              <option value="html">HTML file or pasted HTML</option>
              <option value="url">Public HTTPS template link</option>
              <option value="image">Newsletter image</option>
              <option value="eml">Saved email (.eml)</option>
              <option value="gmail">Connected Gmail inbox</option>
              <option value="library">Existing template library</option>
            </select>
          </div>
          {kind === "gmail" ? (
            <>
              <div className={s.notice}>
                Only emails with the configured label{" "}
                <strong>{d.settings.intake.label}</strong> and an approved
                sender are listed. Imported emails stay in Gmail.
              </div>
              <button
                className={s.primary}
                disabled={reading || !d.settings.intake.connected}
                onClick={inbox}
              >
                {reading ? (
                  <Loader2 size={14} className={s.spinner} />
                ) : (
                  <Inbox size={14} />
                )}
                Check intake inbox
              </button>
              {!d.settings.intake.connected && (
                <p className={s.muted}>
                  <Link href="/email-marketing/connections">
                    Connect the company mailbox first ↗
                  </Link>
                </p>
              )}
              <div className={s.tableWrap}>
                <table className={s.table}>
                  <tbody>
                    {emails.map((e) => (
                      <tr key={e.id}>
                        <td>
                          <strong>{e.subject}</strong>
                          <small>
                            {e.from} · {e.date}
                          </small>
                        </td>
                        <td>
                          <button
                            className={s.secondary}
                            disabled={!!busy || e.imported}
                            onClick={async () => {
                              const r = await act("import-gmail", {
                                messageId: e.id,
                              });
                              if (r?.id) choose(r.id);
                            }}
                          >
                            {e.imported ? "Imported" : "Import"}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const r = await act("import", {
                  kind,
                  name,
                  subject,
                  content,
                  reference,
                  mime: mime || undefined,
                });
                if (r?.id) choose(r.id);
              }}
            >
              <div className={s.equal}>
                <label className={s.field}>
                  Edition name
                  <input
                    required
                    value={name}
                    maxLength={120}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Why Ayurveda · January 2027"
                  />
                </label>
                <label className={s.field}>
                  Email subject
                  <input
                    required
                    value={subject}
                    maxLength={240}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="Subject supplied with the template"
                  />
                </label>
              </div>
              {["html", "image", "eml"].includes(kind) && (
                <label className={s.drop}>
                  <Upload size={25} />
                  <b>
                    {kind === "image"
                      ? "Choose a newsletter image"
                      : kind === "eml"
                        ? "Choose a saved email"
                        : "Choose an HTML file"}
                  </b>
                  <span className={s.muted}>
                    {reference || "The source is saved with your edition."}
                  </span>
                  <input
                    aria-label="Upload source file"
                    type="file"
                    accept={
                      kind === "html"
                        ? ".html,.htm"
                        : kind === "eml"
                          ? ".eml"
                          : "image/png,image/jpeg,image/gif,image/webp"
                    }
                    onChange={(e) => file(e.target.files?.[0])}
                  />
                </label>
              )}
              {kind === "html" && (
                <label className={s.field}>
                  Or paste HTML
                  <textarea
                    className={s.code}
                    style={{ minHeight: 220 }}
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    placeholder="<!doctype html>…"
                    required
                  />
                </label>
              )}
              {kind === "url" && (
                <label className={s.field}>
                  Template URL
                  <input
                    type="url"
                    required
                    value={reference}
                    onChange={(e) => setReference(e.target.value)}
                    placeholder="https://…/newsletter.html"
                  />
                  <small>
                    Public HTTPS pages only; private addresses and unsafe
                    redirects are blocked.
                  </small>
                </label>
              )}
              {kind === "library" && (
                <label className={s.field}>
                  Library template
                  <select
                    required
                    value={reference}
                    onChange={(e) => {
                      setReference(e.target.value);
                      const t = library.find((x) => x.id === e.target.value);
                      if (t) {
                        setName(t.name);
                        setSubject(t.subject);
                      }
                    }}
                  >
                    <option value="">Choose a saved template…</option>
                    {library.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {kind === "image" && content && (
                <img
                  src={"data:" + mime + ";base64," + content}
                  alt="Uploaded newsletter source"
                  style={{
                    maxHeight: 260,
                    maxWidth: "100%",
                    margin: "0 auto 18px",
                    objectFit: "contain",
                  }}
                />
              )}
              {kind === "image" && (
                <p className={s.muted}>
                  Creates an email with an inline image and editable
                  text/footer. Add accessible copy and destination links during
                  review; the image alone is not marked ready.
                </p>
              )}
              <div className={s.actions}>
                <button
                  className={s.primary}
                  disabled={
                    !!busy ||
                    !d.canManage ||
                    (["image", "eml"].includes(kind) && !content)
                  }
                  type="submit"
                >
                  {busy === "import" ? (
                    <Loader2 size={14} className={s.spinner} />
                  ) : (
                    <FileCode2 size={14} />
                  )}
                  Import & prepare
                  <ArrowRight size={13} />
                </button>
                <span className={s.muted}>
                  Starts as a private, unapproved draft
                </span>
              </div>
            </form>
          )}
          {fileError && (
            <p role="alert" className={`${s.notice} ${s.error}`}>
              {fileError}
            </p>
          )}
        </section>
        <aside>
          <section className={s.card}>
            <h2>One source, a complete workflow</h2>
            {[
              {
                icon: FileCode2,
                title: "Prepare",
                body: "Safe HTML, plain text and the original source reference.",
              },
              {
                icon: Monitor,
                title: "Preview & correct",
                body: "Desktop and phone views, HTML editing and optional AI corrections.",
              },
              {
                icon: ShieldCheck,
                title: "Test & approve",
                body: "Named private recipient, receipt confirmation and version-specific approval.",
              },
              {
                icon: CalendarClock,
                title: "Schedule",
                body: "Two monthly planning slots; only approved editions can dispatch.",
              },
              {
                icon: BarChart3,
                title: "Measure",
                body: "Delivery events, unique clickers, list health and exact campaign detail.",
              },
            ].map((x) => (
              <div className={s.stageRow} key={x.title}>
                <span>
                  <x.icon size={17} />
                </span>
                <div>
                  <b>{x.title}</b>
                  <small>{x.body}</small>
                </div>
              </div>
            ))}
          </section>
          <section className={s.card}>
            <div className={s.eyebrow}>CONNECTED INTAKE</div>
            <h3 style={{ marginTop: 10 }}>Your inbox can do the filing.</h3>
            <p className={s.muted}>
              Apply the intake label to the supplied email. Automation imports
              its HTML as a new draft and prevents duplicate imports. It cannot
              approve or send the edition.
            </p>
            <Link href="/email-marketing/connections" className={s.secondary}>
              Set up inbox import
              <ArrowUpRight size={13} />
            </Link>
          </section>
        </aside>
      </div>
      <CampaignTable
        d={d}
        choose={choose}
        title="Imported & planned editions"
      />
    </>
  );
}
function Preview({ c, mobile = false }: { c: Campaign; mobile?: boolean }) {
  let html = c.html;
  for (const a of c.assets || [])
    html = html
      .split("cid:" + a.cid)
      .join("data:" + a.mime + ";base64," + a.content);
  return (
    <div className={s.preview}>
      <iframe
        title={mobile ? "Phone email preview" : "Desktop email preview"}
        srcDoc={html}
        sandbox="allow-popups allow-popups-to-escape-sandbox"
        style={{ width: mobile ? 375 : 680 }}
      />
    </div>
  );
}
function Review({ d, act, busy, choose }: Props) {
  const c = d.selected;
  const [form, setForm] = useState<Campaign | null>(
      c ? structuredClone(c) : null,
    ),
    [panel, setPanel] = useState("preview"),
    [mobile, setMobile] = useState(false),
    [review, setReview] = useState<Campaign["attestations"]>(
      c?.attestations || {
        desktop: false,
        mobile: false,
        content: false,
        imageRights: false,
        senderAuth: false,
      },
    ),
    [modal, setModal] = useState<"test" | "approve" | "schedule" | null>(null),
    [confirmed, setConfirmed] = useState(false),
    [requestId, setRequestId] = useState(""),
    [at, setAt] = useState(
      c?.scheduledAt || c?.plannedAt
        ? new Date(Date.parse((c.scheduledAt || c.plannedAt)!) + 330 * 60000)
            .toISOString()
            .slice(0, 16)
        : "",
    ),
    [instruction, setInstruction] = useState(""),
    [library, setLibrary] = useState<{ id: string; name: string }[]>([]),
    [templateId, setTemplateId] = useState(""),
    [localError, setLocalError] = useState(""),
    [uploading, setUploading] = useState(false);
  useEffect(() => {
    fetch("/api/email/templates")
      .then((r) => r.json())
      .then((v) => setLibrary(v.templates || []))
      .catch(() => {});
  }, []);
  const patch = (key: keyof Campaign, value: unknown) =>
    setForm((f) => (f ? { ...f, [key]: value } : f));
  async function uploadAudience(f?: File) {
    if (!f || !c) return;
    setUploading(true);
    setLocalError("");
    try {
      const rows = parseCsv(await f.text());
      const h =
        rows.shift()?.map((v) => v.toLowerCase().replace(/[^a-z]/g, "")) || [];
      const index = (v: string) => h.indexOf(v);
      if (index("email") < 0 || index("consent") < 0 || index("consentat") < 0)
        throw Error("CSV needs email, consent, consentAt and source columns");
      const contacts = rows.map((r) => ({
        email: r[index("email")] || "",
        consent: /^(true|yes|1|confirmed)$/i.test(r[index("consent")] || ""),
        consentAt: r[index("consentat")] || "",
        source: r[index("source")] || f.name,
      }));
      if (contacts.length > 250000)
        throw Error("Maximum 250,000 rows per edition");
      if (!(await act("audience-start", { source: f.name }))) return;
      const response = await fetch("/api/email/workbench?id=" + c.id),
        current = (await response.json()).selected as Campaign;
      if (!current?.audienceImporting)
        throw Error("Import could not be opened");
      for (let i = 0; i < contacts.length; i += 2000) {
        const r = await fetch("/api/email/workbench", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "audience-chunk",
            id: c.id,
            revision: current.revision,
            audienceVersion: current.audienceVersion,
            contacts: contacts.slice(i, i + 2000),
          }),
        });
        if (!r.ok)
          throw Error((await r.json()).error || "Audience chunk failed");
      }
      await act("audience-finish", { revision: current.revision });
    } catch (e) {
      setLocalError(
        e instanceof Error
          ? e.message
          : "Audience import failed. Complete or restart the import before approval.",
      );
    } finally {
      setUploading(false);
    }
  }
  if (!c || !form)
    return (
      <CampaignTable
        d={d}
        choose={choose}
        title="Choose an edition to review"
      />
    );
  const disabled =
    !!busy || !d.canManage || ["sending", "sent"].includes(c.status);
  const show = (type: "test" | "approve" | "schedule") => {
    setModal(type);
    setConfirmed(false);
    setRequestId(crypto.randomUUID());
  };
  return (
    <>
      <div className={s.cardHead}>
        <div>
          <h2>
            {c.name} <Badge value={c.status} />
          </h2>
          <p className={s.muted}>
            Version {c.version} · {c.id} · {label(c.source.kind)} · Updated{" "}
            {when(c.updatedAt)}
          </p>
        </div>
        <div className={s.actions}>
          <button
            className={s.secondary}
            disabled={!!busy}
            onClick={() => act("save-library")}
          >
            <FileCode2 size={13} />
            Save to library
          </button>
          <button
            className={s.secondary}
            disabled={!!busy}
            onClick={async () => {
              const r = await act("duplicate");
              if (r?.id) choose(r.id);
            }}
          >
            <Copy size={13} />
            Duplicate
          </button>
          <button
            className={s.danger}
            disabled={!!busy || c.status === "sent"}
            onClick={() => act("pause")}
          >
            <Pause size={13} />
            Pause
          </button>
        </div>
      </div>
      <section className={s.card}>
        <h3>Planned date · Hold</h3>
        <p className={s.muted}>
          Save a planning date without approving or sending this edition.
        </p>
        <label className={s.field}>
          Hold plan date and time (IST)
          <input
            type="datetime-local"
            value={at}
            onChange={(e) => setAt(e.target.value)}
          />
        </label>
        <button
          className={s.secondary}
          disabled={disabled || !at}
          onClick={() =>
            act("hold-plan", {
              plannedAt: new Date(at + "+05:30").toISOString(),
            })
          }
        >
          Save date & keep on Hold
        </button>
      </section>
      <div className={s.grid}>
        <div>
          <section className={s.card}>
            <div className={s.cardHead}>
              <h2>Email content</h2>
              <span className={s.pill}>v{c.version}</span>
            </div>
            <div className={s.equal}>
              <label className={s.field}>
                Edition name
                <input
                  value={form.name}
                  onChange={(e) => patch("name", e.target.value)}
                  disabled={disabled}
                />
              </label>
              <label className={s.field}>
                Brand / publication
                <input
                  value={form.brand}
                  onChange={(e) => patch("brand", e.target.value)}
                  disabled={disabled}
                />
              </label>
            </div>
            <label className={s.field}>
              Subject
              <input
                value={form.subject}
                maxLength={240}
                onChange={(e) => patch("subject", e.target.value)}
                disabled={disabled}
              />
            </label>
            <label className={s.field}>
              Inbox preview text
              <input
                value={form.preheader}
                maxLength={200}
                onChange={(e) => patch("preheader", e.target.value)}
                disabled={disabled}
              />
            </label>
            <div className={s.cardHead}>
              <div className={s.actions}>
                {["preview", "html", "text"].map((p) => (
                  <button
                    key={p}
                    className={panel === p ? s.primary : s.secondary}
                    onClick={() => setPanel(p)}
                  >
                    {p === "preview"
                      ? "Preview"
                      : p === "html"
                        ? "HTML editor"
                        : "Plain text"}
                  </button>
                ))}
              </div>
              {panel === "preview" && (
                <div className={s.actions}>
                  <button
                    aria-label="Desktop view"
                    className={!mobile ? s.primary : s.secondary}
                    onClick={() => setMobile(false)}
                  >
                    <Monitor size={14} />
                  </button>
                  <button
                    aria-label="Phone view"
                    className={mobile ? s.primary : s.secondary}
                    onClick={() => setMobile(true)}
                  >
                    <Smartphone size={14} />
                  </button>
                </div>
              )}
            </div>
            {panel === "preview" ? (
              <Preview c={form} mobile={mobile} />
            ) : (
              <label className={s.field}>
                {panel === "html" ? "Email HTML" : "Plain-text email"}
                <textarea
                  className={s.code}
                  value={panel === "html" ? form.html : form.text}
                  disabled={disabled}
                  onChange={(e) =>
                    patch(panel === "html" ? "html" : "text", e.target.value)
                  }
                />
              </label>
            )}
            <p className={s.muted}>
              Unsubscribe and preferences fields become recipient-specific links
              at send time. Previewing does not generate live engagement events.
            </p>
            <div className={s.actions}>
              <button
                className={s.primary}
                disabled={disabled}
                onClick={() =>
                  act("edit", {
                    patch: {
                      name: form.name,
                      brand: form.brand,
                      subject: form.subject,
                      preheader: form.preheader,
                      html: form.html,
                      text: form.text,
                      provider: form.provider,
                      from: form.from,
                      fromName: form.fromName,
                      replyTo: form.replyTo,
                      postalAddress: form.postalAddress,
                      mode: form.mode,
                      testRecipient: form.testRecipient,
                      audienceSource: form.audienceSource,
                    },
                  })
                }
              >
                Save new version
              </button>
              <span className={s.muted}>
                Saving resets tests, review and approval.
              </span>
            </div>
            <div className={s.divider} />
            <div className={s.actions}>
              <select
                aria-label="Attach library template"
                className={s.select}
                value={templateId}
                onChange={(e) => setTemplateId(e.target.value)}
              >
                <option value="">Use a template from the library…</option>
                {library.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
              <button
                className={s.secondary}
                disabled={disabled || !templateId}
                onClick={() => act("attach-library", { templateId })}
              >
                Attach as new version
              </button>
            </div>
            <label className={s.field} style={{ marginTop: 18 }}>
              Correction request
              <textarea
                value={instruction}
                onChange={(e) => setInstruction(e.target.value)}
                placeholder="For example: improve phone spacing, preserve the copy and every story URL."
                disabled={disabled}
              />
            </label>
            <button
              className={s.secondary}
              disabled={disabled || instruction.length < 3}
              onClick={() => act("ai-correct", { instruction })}
            >
              <Sparkles size={14} />
              Apply AI correction as new draft
            </button>
          </section>
          <section className={s.card}>
            <h2>Sender & audience</h2>
            <p className={s.muted}>
              Save changes above before testing. Audience CSV requires explicit
              consent and its date/source.
            </p>
            <div className={s.equal}>
              <label className={s.field}>
                From email
                <input
                  type="email"
                  value={form.from}
                  onChange={(e) => patch("from", e.target.value)}
                  disabled={disabled}
                />
              </label>
              <label className={s.field}>
                From name
                <input
                  value={form.fromName}
                  onChange={(e) => patch("fromName", e.target.value)}
                  disabled={disabled}
                />
              </label>
              <label className={s.field}>
                Reply-To
                <input
                  type="email"
                  value={form.replyTo}
                  onChange={(e) => patch("replyTo", e.target.value)}
                  disabled={disabled}
                />
              </label>
              <label className={s.field}>
                Sending connection
                <select
                  value={form.provider}
                  onChange={(e) => patch("provider", e.target.value)}
                  disabled={disabled}
                >
                  {d.providers.map((p) => (
                    <option key={p.code} value={p.code}>
                      {label(p.code)} ·{" "}
                      {p.configured ? "configured" : "setup required"}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label className={s.field}>
              Postal address printed in this email
              <input
                value={form.postalAddress}
                onChange={(e) => patch("postalAddress", e.target.value)}
                disabled={disabled}
              />
            </label>
            <div className={s.equal}>
              <label className={s.field}>
                Delivery mode
                <select
                  value={form.mode}
                  onChange={(e) => patch("mode", e.target.value)}
                  disabled={disabled}
                >
                  <option value="test">Private test only</option>
                  <option value="audience">Consented audience</option>
                </select>
              </label>
              <label className={s.field}>
                Private test email
                <input
                  type="email"
                  value={form.testRecipient}
                  onChange={(e) => patch("testRecipient", e.target.value)}
                  disabled={disabled}
                />
              </label>
            </div>
            <label className={s.field}>
              Import consented audience CSV
              <input
                type="file"
                accept=".csv"
                disabled={disabled || uploading}
                onChange={(e) => uploadAudience(e.target.files?.[0])}
              />
              <small>
                Headers: email, consent, consentAt, source. Only
                true/yes/1/confirmed consent with a valid date and source is
                eligible. Global unsubscribe/bounce/complaint suppressions
                always apply.
              </small>
            </label>
            {uploading && (
              <p className={s.notice}>
                Importing in batches… Keep this page open.
              </p>
            )}
            {d.audience && (
              <div className={s.notice}>
                <strong>{fmt(d.audience.eligible)} eligible recipients</strong>{" "}
                ·{" "}
                {Object.entries(d.audience.excluded)
                  .map(([key, n]) => `${n} ${label(key)}`)
                  .join(" · ")}
              </div>
            )}
            {c.audienceImporting && (
              <div className={`${s.notice} ${s.error}`}>
                Audience import incomplete. Re-upload the complete file before
                approval.
              </div>
            )}
            {localError && (
              <p className={`${s.notice} ${s.error}`}>{localError}</p>
            )}
          </section>
          <section className={s.card}>
            <h2>Change history</h2>
            <div className={s.timeline} style={{ marginTop: 18 }}>
              {c.audit
                .slice(-12)
                .reverse()
                .map((a, i) => (
                  <p key={i}>
                    {a.action}
                    <small>
                      {when(a.at)} · {a.by}
                    </small>
                  </p>
                ))}
            </div>
          </section>
        </div>
        <aside>
          <section className={s.card}>
            <div className={s.cardHead}>
              <h2>Preflight checks</h2>
              <span
                className={`${s.pill} ${c.checks.some((x) => x.level === "block") ? s.amber : ""}`}
              >
                {c.checks.filter((x) => x.level === "pass").length}/
                {c.checks.length}
              </span>
            </div>
            <button
              className={s.secondary}
              disabled={!!busy || !d.canManage}
              onClick={() => act("check-links")}
            >
              <Link2 size={14} />
              {busy === "check-links"
                ? "Checking destinations…"
                : "Check live links & images"}
            </button>
            {c.checks.map((ch) => (
              <div className={s.checkLine} key={ch.key}>
                {ch.level === "pass" ? (
                  <CheckCircle2
                    size={15}
                    color="#5c884f"
                    style={{ flexShrink: 0, marginTop: 2 }}
                  />
                ) : (
                  <TriangleAlert
                    size={15}
                    color={ch.level === "block" ? "#b27b39" : "#a7aa69"}
                    style={{ flexShrink: 0, marginTop: 2 }}
                  />
                )}
                <div>
                  <strong>{ch.label}</strong>
                  <p>{ch.detail}</p>
                </div>
              </div>
            ))}
          </section>
          <section className={s.card}>
            <h2>Record your review</h2>
            <p className={s.muted}>
              These are human checks for version {c.version}; they are never
              auto-ticked.
            </p>
            {Object.entries({
              desktop: "Desktop layout reviewed",
              mobile: "Phone layout reviewed",
              content: "Copy and all destinations approved",
              imageRights: "Image permission verified",
              senderAuth: "SPF, DKIM and DMARC verified",
            }).map(([key, text]) => (
              <label key={key} className={s.check}>
                <input
                  type="checkbox"
                  disabled={disabled}
                  checked={review[key as keyof typeof review]}
                  onChange={(e) =>
                    setReview((x) => ({ ...x, [key]: e.target.checked }))
                  }
                />
                {text}
              </label>
            ))}
            <button
              className={s.primary}
              disabled={disabled}
              onClick={() => act("attest", { attestations: review })}
            >
              Record review
            </button>
          </section>
          <section className={s.card}>
            <h2>Private test</h2>
            <p className={s.muted}>
              To: {c.testRecipient}
              <br />
              From: {c.from || "Configure From address"}
              <br />
              CC/BCC: none
            </p>
            <button
              className={s.secondary}
              disabled={disabled || !d.deliveryEnabled}
              onClick={() => show("test")}
            >
              <Send size={14} />
              Review & queue test
            </button>
            {!d.deliveryEnabled && (
              <p className={s.muted}>
                Delivery is paused in server configuration.
              </p>
            )}
            {c.tests
              .slice(-4)
              .reverse()
              .map((t) => (
                <div className={s.checkLine} key={t.id}>
                  <div>
                    <strong>
                      v{t.version} · {t.state}
                    </strong>
                    <p>
                      {when(t.at)} · {t.recipient}
                    </p>
                    {t.state === "accepted" &&
                      t.version === c.version &&
                      !t.confirmedAt && (
                        <button
                          className={s.secondary}
                          disabled={!!busy}
                          onClick={() => act("confirm-test", { testId: t.id })}
                        >
                          Confirm received & checked
                        </button>
                      )}
                    {t.confirmedAt && (
                      <span className={s.pill}>Receipt confirmed</span>
                    )}
                  </div>
                </div>
              ))}
          </section>
          <section className={s.card}>
            <h2>Release this edition</h2>
            <p className={s.muted}>
              Approve the reviewed version, then choose its exact send time. Any
              content or sender change cancels approval.
            </p>
            <div className={s.actions}>
              <button
                className={s.primary}
                disabled={
                  disabled ||
                  c.checks.some((x) => x.level === "block") ||
                  !c.tests.some((t) => t.version === c.version && t.confirmedAt)
                }
                onClick={() => show("approve")}
              >
                Review & approve
              </button>
              <button
                className={s.secondary}
                disabled={disabled || !c.approval}
                onClick={() => show("schedule")}
              >
                <CalendarClock size={14} />
                Schedule
              </button>
            </div>
            {c.approval && (
              <p className={s.muted}>
                Approved by {c.approval.by}
                <br />
                {when(c.approval.at)}
              </p>
            )}
          </section>
        </aside>
      </div>
      <Dialog
        open={!!modal}
        onOpenChange={(open) => {
          if (!open) setModal(null);
        }}
      >
        <DialogContent
          style={{ maxWidth: 900, maxHeight: "92vh", overflow: "auto" }}
        >
          <DialogHeader>
            <DialogTitle>
              {modal === "test"
                ? "Review private test email"
                : modal === "approve"
                  ? "Approve this exact edition"
                  : "Schedule approved email"}
            </DialogTitle>
            <DialogDescription>
              Version {c.version} · {c.name}
            </DialogDescription>
          </DialogHeader>
          <div className={s.notice}>
            <strong>From:</strong> {c.fromName} &lt;{c.from}&gt;
            <br />
            <strong>Reply-To:</strong> {c.replyTo}
            <br />
            <strong>To:</strong>{" "}
            {modal === "test" || c.mode === "test"
              ? c.testRecipient
              : `${d.audience?.eligible || 0} consented audience recipients`}
            <br />
            <strong>CC/BCC:</strong> none
            <br />
            <strong>Subject:</strong> {modal === "test" ? "[TEST] " : ""}
            {c.subject}
            <br />
            <strong>Attachments:</strong>{" "}
            {(c.assets || []).map((a) => a.name + " (inline)").join(", ") ||
              "None"}
          </div>
          {modal === "schedule" ? (
            <label className={s.field}>
              Send date and time (IST)
              <input
                type="datetime-local"
                value={at}
                onChange={(e) => setAt(e.target.value)}
                required
              />
            </label>
          ) : (
            <Preview c={c} mobile={false} />
          )}
          <label className={s.check}>
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            I reviewed the recipient(s), subject, content, footer and inline
            attachments shown above, and approve this{" "}
            {modal === "test"
              ? "private test"
              : modal === "approve"
                ? "edition"
                : "scheduled send"}
            .
          </label>
          <div className={s.actions}>
            <button className={s.secondary} onClick={() => setModal(null)}>
              Cancel
            </button>
            <button
              className={s.primary}
              disabled={!confirmed || !!busy || (modal === "schedule" && !at)}
              onClick={async () => {
                const r = await act(
                  modal!,
                  modal === "test"
                    ? { reviewed: true, requestId }
                    : modal === "schedule"
                      ? { reviewed: true, scheduledAt: at + ":00+05:30" }
                      : { reviewed: true },
                );
                if (r) setModal(null);
              }}
            >
              {modal === "test"
                ? "Approve & queue private test"
                : modal === "approve"
                  ? "Approve edition"
                  : "Save approved schedule"}
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
function Automation({ d, act, busy, choose }: Props) {
  const [cadence, setCadence] = useState(d.settings.cadence);
  return (
    <>
      <div className={s.grid}>
        <section className={s.card}>
          <div className={s.cardHead}>
            <div>
              <h2>Two editions. Every month.</h2>
              <p className={s.muted}>
                Create planning slots automatically. Content, testing and
                approval stay attached to each edition.
              </p>
            </div>
            <span className={s.badgeIcon}>
              <CalendarClock size={23} />
            </span>
          </div>
          <div className={s.equal}>
            {[0, 1].map((i) => (
              <label className={s.field} key={i}>
                Edition {i + 1} · day of month
                <input
                  type="number"
                  min={1}
                  max={28}
                  value={cadence.days[i]}
                  onChange={(e) =>
                    setCadence((c) => ({
                      ...c,
                      days: c.days.map((n, j) =>
                        j === i ? Number(e.target.value) : n,
                      ),
                    }))
                  }
                />
              </label>
            ))}
          </div>
          <div className={s.equal}>
            <label className={s.field}>
              Send time (IST)
              <input
                type="time"
                value={cadence.time}
                onChange={(e) =>
                  setCadence((c) => ({ ...c, time: e.target.value }))
                }
              />
            </label>
            <label className={s.field}>
              Plan ahead
              <select
                value={cadence.monthsAhead}
                onChange={(e) =>
                  setCadence((c) => ({
                    ...c,
                    monthsAhead: Number(e.target.value),
                  }))
                }
              >
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <option value={n} key={n}>
                    {n} months
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className={s.check}>
            <input
              type="checkbox"
              checked={cadence.active}
              onChange={(e) =>
                setCadence((c) => ({ ...c, active: e.target.checked }))
              }
            />
            Automatically maintain the monthly planning slots
          </label>
          <div className={s.actions}>
            <button
              className={s.primary}
              disabled={!!busy || !d.canManage}
              onClick={() =>
                act("settings", {
                  settings: {
                    sender: d.settings.sender,
                    cadence,
                    intake: {
                      active: d.settings.intake.active,
                      label: d.settings.intake.label,
                      senders: d.settings.intake.senders,
                    },
                  },
                })
              }
            >
              Save cadence
            </button>
            <button
              className={s.secondary}
              disabled={!!busy || !d.canManage || !d.settings.cadence.active}
              onClick={() => act("cadence")}
            >
              <Plus size={14} />
              Create missing slots now
            </button>
          </div>
        </section>
        <section className={s.card}>
          <h2>What happens automatically</h2>
          {[
            {
              name: "Inbox intake",
              text: d.settings.intake.active
                ? "Labelled emails become unapproved drafts."
                : "Paused until a company inbox is connected and enabled.",
            },
            {
              name: "Readiness checks",
              text: "HTML, plain text, footer fields, sender, image and destination checks.",
            },
            {
              name: "Dispatch",
              text: "Worker sends due, approved versions only. Paused, changed or incomplete editions stay on hold.",
            },
            {
              name: "Suppression & reports",
              text: "Unsubscribe, bounce and complaint exclusions apply again immediately before sending. Tests stay separate.",
            },
          ].map((x) => (
            <div className={s.checkLine} key={x.name}>
              <CheckCircle2 size={15} color="#688c59" />
              <div>
                <strong>{x.name}</strong>
                <p>{x.text}</p>
              </div>
            </div>
          ))}
          <p className={s.muted}>
            Worker runs every 15 minutes. Delivery timing follows the first
            worker tick at or after the approved IST send time. Missing content
            never triggers a recycled or unapproved email.
          </p>
        </section>
      </div>
      <CampaignTable
        d={d}
        choose={choose}
        title="Monthly plan & scheduled editions"
      />
    </>
  );
}
function Connections({ d, act, busy }: Omit<Props, "choose">) {
  const [sender, setSender] = useState(d.settings.sender),
    [intake, setIntake] = useState({
      active: d.settings.intake.active,
      label: d.settings.intake.label,
      senders: d.settings.intake.senders.join(", "),
    }),
    [googleError, setGoogleError] = useState("");
  async function connect() {
    try {
      const r = await fetch("/api/email/workbench/google/connect", {
        method: "POST",
      });
      const v = await r.json();
      if (!r.ok) throw Error(v.error);
      location.assign(v.url);
    } catch (e) {
      setGoogleError(
        e instanceof Error ? e.message : "Google connection failed",
      );
    }
  }
  return (
    <>
      <div className={s.grid}>
        <section className={s.card}>
          <div className={s.cardHead}>
            <h2>Sending connections</h2>
            <Link className={s.secondary} href="/admin/email-configuration">
              Existing configuration
              <ArrowUpRight size={12} />
            </Link>
          </div>
          {d.providers.map((p) => (
            <div className={s.stageRow} key={p.code}>
              <span>
                <Mail size={16} />
              </span>
              <div>
                <b>{p.code === "smtp" ? "Direct SMTP" : label(p.code)}</b>
                <small>{p.detail}</small>
              </div>
              <button
                className={s.secondary}
                disabled={!!busy || !d.canManage || !p.configured}
                onClick={() => act("connection-check", { provider: p.code })}
              >
                Verify connection
              </button>
            </div>
          ))}
          <div className={s.divider} />
          <h3>Default sender for new editions</h3>
          <div className={s.equal}>
            <label className={s.field}>
              Connection
              <select
                value={sender.provider}
                onChange={(e) =>
                  setSender((x) => ({
                    ...x,
                    provider: e.target.value as Settings["sender"]["provider"],
                  }))
                }
              >
                {d.providers.map((p) => (
                  <option key={p.code} value={p.code}>
                    {label(p.code)}
                  </option>
                ))}
              </select>
            </label>
            <label className={s.field}>
              Display name
              <input
                value={sender.fromName}
                onChange={(e) =>
                  setSender((x) => ({ ...x, fromName: e.target.value }))
                }
              />
            </label>
            <label className={s.field}>
              From email
              <input
                type="email"
                value={sender.from}
                onChange={(e) =>
                  setSender((x) => ({ ...x, from: e.target.value }))
                }
              />
            </label>
            <label className={s.field}>
              Reply-To email
              <input
                type="email"
                value={sender.replyTo}
                onChange={(e) =>
                  setSender((x) => ({ ...x, replyTo: e.target.value }))
                }
              />
            </label>
          </div>
          <label className={s.field}>
            Company postal address
            <textarea
              value={sender.postalAddress}
              onChange={(e) =>
                setSender((x) => ({ ...x, postalAddress: e.target.value }))
              }
            />
          </label>
          <button
            className={s.primary}
            disabled={!!busy || !d.canManage}
            onClick={() =>
              act("settings", {
                settings: {
                  sender,
                  cadence: d.settings.cadence,
                  intake: {
                    ...intake,
                    senders: intake.senders
                      .split(",")
                      .map((x) => x.trim())
                      .filter(Boolean),
                  },
                },
              })
            }
          >
            Save sender & intake settings
          </button>
          <p className={s.muted}>
            Existing editions keep their reviewed sender until you explicitly
            edit them. Provider connection checks do not prove SPF, DKIM, DMARC
            or inbox delivery.
          </p>
        </section>
        <div>
          <section className={s.card}>
            <div className={s.cardHead}>
              <h2>Company inbox</h2>
              <span
                className={`${s.pill} ${d.settings.intake.connected ? "" : s.amber}`}
              >
                {d.settings.intake.connected ? "Connected" : "Not connected"}
              </span>
            </div>
            <p className={s.muted}>
              {d.settings.intake.gmailEmail ||
                "Connect the company Google account to read labelled template emails."}
            </p>
            <button
              className={s.secondary}
              onClick={connect}
              disabled={!d.canManage}
            >
              <Link2 size={14} />
              {d.settings.intake.connected
                ? "Reconnect Google"
                : "Connect Google"}
            </button>
            <p className={s.muted}>
              Read-only Gmail access. This connection cannot send emails.
            </p>
            <label className={s.field}>
              Gmail intake label
              <input
                value={intake.label}
                onChange={(e) =>
                  setIntake((x) => ({ ...x, label: e.target.value }))
                }
              />
            </label>
            <label className={s.field}>
              Allowed senders (comma-separated)
              <textarea
                value={intake.senders}
                onChange={(e) =>
                  setIntake((x) => ({ ...x, senders: e.target.value }))
                }
              />
            </label>
            <label className={s.check}>
              <input
                type="checkbox"
                checked={intake.active}
                onChange={(e) =>
                  setIntake((x) => ({ ...x, active: e.target.checked }))
                }
              />
              Automatically import labelled emails from these senders
            </label>
            {d.settings.intake.lastError && (
              <p className={`${s.notice} ${s.error}`}>
                {d.settings.intake.lastError}
              </p>
            )}
            {googleError && (
              <p className={`${s.notice} ${s.error}`}>{googleError}</p>
            )}
            <p className={s.muted}>
              Last intake scan: {when(d.settings.intake.lastScan)}
            </p>
          </section>
        </div>
      </div>
      <section className={s.card}>
        <h2>Delivery & reporting setup</h2>
        <div className={s.notice}>
          Worker capacity: {d.deliveryLimits?.batch || 0} recipients per tick ·{" "}
          {d.deliveryLimits?.concurrency || 0} parallel sends. Audience delivery
          requires verified limits: {d.deliveryLimits?.daily || "not set"} per
          24 hours and {d.deliveryLimits?.hourly || "not set"} per hour.
        </div>
        <p className={s.muted}>
          Credentials stay in the deployment secret store. Configure one sending
          method, the application URL and signing key before enabling delivery.
        </p>
        <div className={s.equal}>
          <div>
            <h3>Direct SMTP</h3>
            <p className={s.mono}>
              SMTP_HOST · SMTP_PORT · SMTP_USER · SMTP_PASS
            </p>
            <h3 style={{ marginTop: 16 }}>Third-party API</h3>
            <p className={s.mono}>
              EMAIL_MARKETING_BREVO_API_KEY
              <br />
              or EMAIL_MARKETING_SENDGRID_API_KEY
            </p>
            <h3 style={{ marginTop: 16 }}>Google intake</h3>
            <p className={s.mono}>
              EMAIL_MARKETING_GOOGLE_CLIENT_ID
              <br />
              EMAIL_MARKETING_GOOGLE_CLIENT_SECRET
            </p>
            <p className={s.muted}>
              Callback: /api/email/workbench/google/callback
              <br />
              Allowed mailbox defaults to sysadmin@kairali.com.
            </p>
          </div>
          <div>
            <h3>Dispatch controls</h3>
            <p className={s.mono}>
              NEXT_PUBLIC_APP_URL
              <br />
              EMAIL_MARKETING_SIGNING_KEY (32+ characters)
              <br />
              EMAIL_MARKETING_SEND_ENABLED=true
              <br />
              EMAIL_MARKETING_TEST_RECIPIENTS=sysadmin@kairali.com
              <br />
              EMAIL_MARKETING_DAILY_LIMIT
              <br />
              EMAIL_MARKETING_HOURLY_LIMIT
              <br />
              EMAIL_MARKETING_BATCH_SIZE (default 500)
              <br />
              EMAIL_MARKETING_CONCURRENCY (default 4)
              <br />
              CRON_SECRET
            </p>
            <h3 style={{ marginTop: 16 }}>Authenticated delivery events</h3>
            <p className={s.mono}>
              POST /api/email/workbench/webhook
              <br />
              Authorization: Bearer [dedicated webhook secret]
            </p>
            <p className={s.muted}>
              Configure EMAIL_MARKETING_WEBHOOK_SECRET. Provider delivery events
              must reach this authenticated endpoint, directly or through a
              signature-validating gateway. SMTP acceptance is never labelled
              delivered.
            </p>
          </div>
        </div>
      </section>
    </>
  );
}
