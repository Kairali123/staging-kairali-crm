"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Upload, FileText, ArrowUpRight, CheckCircle2 } from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from "recharts";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  blankReportValues,
  latestReports,
  reportMetrics,
  reportWarnings,
  type UploadedReport,
  type ReportValues,
} from "@/lib/email-marketing/workbench/uploaded-report-model";
import s from "./workbench.module.css";
const num = (n: number | null) =>
  n === null ? "—" : n.toLocaleString("en-IN");
type Props = {
  actionError?: string;
  rows: UploadedReport[];
  campaigns: { id: string; name: string }[];
  canManage: boolean;
  busy: string;
  act: (action: string, extra: Record<string, unknown>) => Promise<unknown>;
};
export function UploadedSummary({
  rows,
  compact = false,
}: {
  rows: UploadedReport[];
  compact?: boolean;
}) {
  const current = latestReports(rows),
    series = current.map((r) => ({
      name: r.campaignName,
      Sent: r.counts.sent,
      Delivered: r.counts.delivered,
      Opens: r.counts.opens,
      Clicks: r.counts.clicks,
      id: r.id,
    }));
  return (
    <section className={s.card}>
      <div className={s.cardHead}>
        <div>
          <div className={s.eyebrow}>UPLOADED PROVIDER REPORTS</div>
          <h2>Campaign performance</h2>
          <p className={s.muted}>
            {current.length} campaigns · latest confirmed snapshot per campaign.
            Separate from API events and demo figures.
          </p>
        </div>
        {compact && (
          <Link className={s.secondary} href="/email-marketing/reports">
            View reports <ArrowUpRight size={14} />
          </Link>
        )}
      </div>
      {!current.length ? (
        <p className={s.muted}>
          Upload an image or PDF report to start your dashboard.
        </p>
      ) : (
        <>
          <div className={s.kpis}>
            {(["sent", "delivered", "opens", "clicks"] as const).map((key) => {
              const known = current.filter((r) => r.counts[key] !== null);
              return (
                <div className={s.card} key={key}>
                  <div className={s.muted}>
                    {reportMetrics.find(([k]) => k === key)?.[1]}
                  </div>
                  <h2>
                    {known.length
                      ? num(known.reduce((n, r) => n + r.counts[key]!, 0))
                      : "—"}
                  </h2>
                  <small>
                    {known.length}/{current.length} campaigns reported
                  </small>
                </div>
              );
            })}
          </div>
          <div style={{ height: compact ? 230 : 300, width: "100%" }}>
            <ResponsiveContainer>
              <BarChart data={series}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" hide={compact} />
                <YAxis />
                <Tooltip />
                <Legend />
                <Bar dataKey="Sent" fill="#0d5341" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Delivered" fill="#62b7a1" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Opens" fill="#18a6c8" />
                <Bar dataKey="Clicks" fill="#95d6e7" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </>
      )}
    </section>
  );
}
export default function UploadedReports({
  actionError,
  rows,
  campaigns,
  canManage,
  busy,
  act,
}: Props) {
  const [open, setOpen] = useState(false),
    [detail, setDetail] = useState<UploadedReport | null>(null),
    [file, setFile] = useState<File | null>(null),
    [preview, setPreview] = useState(""),
    [pdfPreview, setPdfPreview] = useState(""),
    [reading, setReading] = useState(false),
    [status, setStatus] = useState(""),
    [error, setError] = useState(""),
    [key, setKey] = useState(""),
    [name, setName] = useState(""),
    [date, setDate] = useState(""),
    [snapshot, setSnapshot] = useState(""),
    [provider, setProvider] = useState(""),
    [counts, setCounts] = useState<ReportValues>(blankReportValues),
    [percents, setPercents] = useState<ReportValues>(blankReportValues),
    [confirmed, setConfirmed] = useState(false),
    [search, setSearch] = useState("");
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );
  const external = useMemo(
    () =>
      latestReports(rows).filter((r) => r.campaignKey.startsWith("external:")),
    [rows],
  );
  const current = latestReports(rows),
    currentIds = new Set(current.map((r) => r.id));
  async function selectFile(f?: File) {
    if (!f) return;
    setError("");
    setConfirmed(false);
    setCounts(blankReportValues());
    setPercents(blankReportValues());
    if (
      !["image/png", "image/jpeg", "image/webp", "application/pdf"].includes(
        f.type,
      ) ||
      f.size > 2_000_000
    ) {
      setError("Choose PNG, JPG, WebP or PDF under 2 MB");
      setFile(null);
      setPreview("");
      return;
    }
    setPdfPreview("");
    setFile(f);
    setPreview(URL.createObjectURL(f));
    setReading(true);
    setStatus("Preparing report reader…");
    try {
      const { readReport } = await import("./report-reader");
      const result = await readReport(f, setStatus);
      setPdfPreview(result.preview);
      setCounts(result.counts);
      setPercents(result.percentages);
      setStatus(
        "Extraction ready. Check each figure against the original before saving.",
      );
    } catch (e) {
      setError(
        (e instanceof Error ? e.message : "Automatic reading failed") +
          ". You can enter the report figures below manually.",
      );
    } finally {
      setReading(false);
    }
  }
  async function save() {
    if (!file) return;
    setError("");
    try {
      const content = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(",")[1]);
        reader.onerror = () => reject(Error("Could not read report"));
        reader.readAsDataURL(file);
      });
      const result = await act("report-upload", {
        campaignKey: key || undefined,
        campaignName: name,
        campaignDate: date,
        snapshotAt: new Date(snapshot).toISOString(),
        provider,
        counts,
        percentages: percents,
        confirmed,
        fileName: file.name,
        mime: file.type,
        content,
      });
      if (result) {
        setOpen(false);
        setFile(null);
        setConfirmed(false);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save report");
    }
  }
  function choose(value: string) {
    setKey(value);
    setConfirmed(false);
    const row = external.find((r) => r.campaignKey === value),
      internal = campaigns.find((r) => "internal:" + r.id === value);
    if (row) {
      setName(row.campaignName);
      setDate(row.campaignDate);
      setProvider(row.provider);
    } else setName(internal?.name || "");
  }
  return (
    <>
      <div className={s.cardHead}>
        <div>
          <h2>Upload campaign report</h2>
          <p className={s.muted}>
            Add provider screenshots or PDFs while API reporting is being
            connected.
          </p>
        </div>
        <button
          className={s.primary}
          disabled={!canManage}
          onClick={() => {
            setOpen(true);
            setSnapshot(
              new Date(Date.now() - new Date().getTimezoneOffset() * 60000)
                .toISOString()
                .slice(0, 16),
            );
          }}
        >
          <Upload size={15} /> Upload report
        </button>
      </div>
      <UploadedSummary rows={rows} />
      <section className={s.card}>
        <div className={s.cardHead}>
          <h2>Report register</h2>
          <input
            aria-label="Find uploaded report"
            className={s.input}
            placeholder="Find a campaign or provider…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className={s.tableWrap}>
          <table className={s.table}>
            <thead>
              <tr>
                <th>Campaign</th>
                <th>Provider / date</th>
                <th>Sent</th>
                <th>Delivered</th>
                <th>Opens</th>
                <th>Clicks</th>
                <th>Snapshot</th>
              </tr>
            </thead>
            <tbody>
              {rows
                .filter((r) =>
                  (r.campaignName + " " + r.provider)
                    .toLowerCase()
                    .includes(search.toLowerCase()),
                )
                .map((r) => (
                  <tr key={r.id}>
                    <td>
                      <button
                        className={s.secondary}
                        onClick={() => setDetail(r)}
                      >
                        {r.campaignName}
                      </button>
                    </td>
                    <td>
                      {r.provider}
                      <br />
                      {r.campaignDate}
                    </td>
                    <td>{num(r.counts.sent)}</td>
                    <td>{num(r.counts.delivered)}</td>
                    <td>{num(r.counts.opens)}</td>
                    <td>{num(r.counts.clicks)}</td>
                    <td>
                      {currentIds.has(r.id) ? "Latest" : "Earlier"}
                      <br />
                      <small>
                        {new Date(r.snapshotAt).toLocaleString("en-IN")}
                      </small>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
          {!rows.length && (
            <p className={s.muted}>
              No uploaded reports yet. Existing API and demo reports remain
              available in their own views.
            </p>
          )}
        </div>
      </section>
      <Dialog
        open={open}
        onOpenChange={(v) => {
          if (!reading && !busy) setOpen(v);
        }}
      >
        <DialogContent
          style={{
            maxWidth: 1100,
            maxHeight: "92vh",
            background: "#f8faf9",
            color: "#142f27",
            borderRadius: 18,
            overflowY: "auto",
          }}
        >
          <DialogHeader>
            <DialogTitle>Upload & verify campaign report</DialogTitle>
            <DialogDescription>
              Original figures are kept as reported. Blank means unknown; enter
              0 only when the source shows zero. Image and PDF reading happens
              in your browser.
            </DialogDescription>
          </DialogHeader>
          {actionError && (
            <p role="alert" className={`${s.notice} ${s.error}`}>
              {actionError}
            </p>
          )}
          <div className={s.equal}>
            <div>
              <label className={s.field}>
                Report image or PDF · max 2 MB
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,application/pdf"
                  disabled={reading || !!busy}
                  onChange={(e) => void selectFile(e.target.files?.[0])}
                />
              </label>
              {status && (
                <p role="status" className={s.muted}>
                  {status}
                </p>
              )}
              {error && (
                <div role="alert" className={`${s.notice} ${s.error}`}>
                  {error}
                </div>
              )}
              {preview &&
                (file?.type === "application/pdf" ? (
                  <>
                    {pdfPreview && (
                      <img
                        src={pdfPreview}
                        alt="Original PDF report first page"
                        style={{
                          width: "100%",
                          maxHeight: 460,
                          objectFit: "contain",
                        }}
                      />
                    )}
                    <a
                      className={s.secondary}
                      href={preview}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Open original PDF · all pages
                    </a>
                  </>
                ) : (
                  <img
                    src={preview}
                    alt="Original uploaded campaign report"
                    style={{
                      width: "100%",
                      maxHeight: 460,
                      objectFit: "contain",
                    }}
                  />
                ))}
            </div>
            <div>
              <label className={s.field}>
                Campaign
                <select
                  className={s.input}
                  value={key}
                  onChange={(e) => choose(e.target.value)}
                >
                  <option value="">New external campaign</option>
                  {campaigns.map((c) => (
                    <option key={c.id} value={"internal:" + c.id}>
                      {c.name} · CRM
                    </option>
                  ))}
                  {external.map((c) => (
                    <option key={c.campaignKey} value={c.campaignKey}>
                      {c.campaignName} · uploaded
                    </option>
                  ))}
                </select>
              </label>
              <label className={s.field}>
                Campaign name
                <input
                  className={s.input}
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setConfirmed(false);
                  }}
                  disabled={!!key}
                />
              </label>
              <div className={s.equal}>
                <label className={s.field}>
                  Campaign date
                  <input
                    className={s.input}
                    type="date"
                    value={date}
                    onChange={(e) => {
                      setDate(e.target.value);
                      setConfirmed(false);
                    }}
                  />
                </label>
                <label className={s.field}>
                  Provider
                  <input
                    className={s.input}
                    placeholder="e.g. Brevo / Netcore"
                    value={provider}
                    onChange={(e) => {
                      setProvider(e.target.value);
                      setConfirmed(false);
                    }}
                  />
                </label>
              </div>
              <label className={s.field}>
                Report snapshot time (your local time)
                <input
                  className={s.input}
                  type="datetime-local"
                  value={snapshot}
                  onChange={(e) => {
                    setSnapshot(e.target.value);
                    setConfirmed(false);
                  }}
                />
              </label>
            </div>
          </div>
          <div className={s.tableWrap}>
            <table className={s.table}>
              <thead>
                <tr>
                  <th>Metric</th>
                  <th>Count</th>
                  <th>Source percentage (optional)</th>
                </tr>
              </thead>
              <tbody>
                {reportMetrics.map(([k, label]) => (
                  <tr key={k}>
                    <td>{label}</td>
                    <td>
                      <input
                        aria-label={label + " count"}
                        className={s.input}
                        type="number"
                        min="0"
                        step="1"
                        value={counts[k] ?? ""}
                        disabled={reading}
                        onChange={(e) => {
                          setCounts({
                            ...counts,
                            [k]:
                              e.target.value === ""
                                ? null
                                : Number(e.target.value),
                          });
                          setConfirmed(false);
                        }}
                      />
                    </td>
                    <td>
                      <input
                        aria-label={label + " source percentage"}
                        className={s.input}
                        type="number"
                        min="0"
                        max="100"
                        step="any"
                        value={percents[k] ?? ""}
                        disabled={reading}
                        onChange={(e) => {
                          setPercents({
                            ...percents,
                            [k]:
                              e.target.value === ""
                                ? null
                                : Number(e.target.value),
                          });
                          setConfirmed(false);
                        }}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {reportWarnings(counts).map((x) => (
            <div key={x} className={s.notice}>
              {x}
            </div>
          ))}
          <p className={s.muted}>
            Source percentages may use different denominators. They are retained
            separately and never recalculated or added together. Multiple
            snapshots of one campaign count once on the dashboard.
          </p>
          <label className={s.field}>
            <span>
              <input
                type="checkbox"
                checked={confirmed}
                disabled={reading}
                onChange={(e) => setConfirmed(e.target.checked)}
              />{" "}
              I checked the campaign, date, provider and figures against this
              original report.
            </span>
          </label>
          <button
            className={s.primary}
            disabled={
              !file ||
              !confirmed ||
              reading ||
              !!busy ||
              !name ||
              !date ||
              !provider ||
              !snapshot
            }
            onClick={() => void save()}
          >
            <CheckCircle2 size={15} />
            {busy === "report-upload"
              ? "Saving report…"
              : "Save verified report"}
          </button>
        </DialogContent>
      </Dialog>
      <Dialog open={!!detail} onOpenChange={() => setDetail(null)}>
        <DialogContent
          style={{
            maxWidth: 950,
            maxHeight: "92vh",
            background: "#f8faf9",
            color: "#142f27",
            borderRadius: 18,
            overflowY: "auto",
          }}
        >
          <DialogHeader>
            <DialogTitle>{detail?.campaignName}</DialogTitle>
            <DialogDescription>
              {detail?.provider} · {detail?.campaignDate} · Uploaded provider
              report
            </DialogDescription>
          </DialogHeader>
          {detail && (
            <>
              <div className={s.equal}>
                {[reportMetrics.slice(0, 5), reportMetrics.slice(5)].map(
                  (group, i) => (
                    <section className={s.card} key={i}>
                      {group.map(([k, label]) => (
                        <div className={s.cardHead} key={k}>
                          <span
                            style={{
                              display: "flex",
                              gap: 10,
                              alignItems: "center",
                            }}
                          >
                            <span
                              style={{
                                width: 9,
                                height: 9,
                                borderRadius: "50%",
                                background:
                                  k === "sent" || k === "opens"
                                    ? "#090e62"
                                    : "#16a0c4",
                              }}
                            />
                            {label}
                          </span>
                          <div style={{ textAlign: "right" }}>
                            <strong style={{ fontSize: 21 }}>
                              {num(detail.counts[k])}
                            </strong>
                            <br />
                            <small className={s.muted}>
                              {detail.percentages[k] === null
                                ? "Percentage not supplied"
                                : detail.percentages[k] + "% · as reported"}
                            </small>
                          </div>
                        </div>
                      ))}
                    </section>
                  ),
                )}
              </div>
              {reportWarnings(detail.counts).map((x) => (
                <p className={s.notice} key={x}>
                  {x}
                </p>
              ))}
              <p className={s.muted}>
                Source percentages are shown as reported, without assuming a
                denominator. Snapshot:{" "}
                {new Date(detail.snapshotAt).toLocaleString("en-IN")}. Earlier
                snapshots remain in the register.
              </p>
              <a
                className={s.secondary}
                href={"/api/email/workbench/report-file?id=" + detail.id}
              >
                <FileText size={15} /> Download original · {detail.fileName}
              </a>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
