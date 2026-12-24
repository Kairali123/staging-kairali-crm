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
  reportFiles,
  mergeReportParts,
  type ReportingCampaign,
  type ReportMetric,
  type UploadedReport,
  type ReportValues,
} from "@/lib/email-marketing/workbench/uploaded-report-model";
import PastCampaigns from "./past-campaigns";
import s from "./workbench.module.css";
const num = (n: number | null) =>
  n === null ? "—" : n.toLocaleString("en-IN");
type Props = {
  actionError?: string;
  rows: UploadedReport[];
  registered: ReportingCampaign[];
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
            {current.length} campaign sends · latest confirmed snapshot per
            provider campaign ID. Separate from API events and demo figures.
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
  registered,
  campaigns,
  canManage,
  busy,
  act,
}: Props) {
  const [open, setOpen] = useState(false),
    [detail, setDetail] = useState<UploadedReport | null>(null),
    [file, setFile] = useState<File | null>(null),
    [files, setFiles] = useState<File[]>([]),
    [baseReport, setBaseReport] = useState<UploadedReport | null>(null),
    [conflicts, setConflicts] = useState<
      Partial<Record<ReportMetric, { fileName: string; value: number }[]>>
    >({}),
    [batch, setBatch] = useState(""),
    [sendStatus, setSendStatus] = useState<"Finished" | "Aborted" | "Other">(
      "Other",
    ),
    [preview, setPreview] = useState(""),
    [pdfPreview, setPdfPreview] = useState(""),
    [reading, setReading] = useState(false),
    [saving, setSaving] = useState(false),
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
  async function selectFiles(list?: FileList) {
    if (!list?.length) return;
    const picked = Array.from(list);
    setError("");
    setConfirmed(false);
    if (
      picked.length + (baseReport ? reportFiles(baseReport).length : 0) > 5 ||
      picked.some(
        (f) =>
          ![
            "image/png",
            "image/jpeg",
            "image/webp",
            "application/pdf",
          ].includes(f.type) || f.size > 2_000_000,
      )
    ) {
      setError("Choose up to 5 PNG, JPG, WebP or PDF files, each under 2 MB");
      return;
    }
    setFiles(picked);
    setFile(picked[0]);
    setPreview(URL.createObjectURL(picked[0]));
    setPdfPreview("");
    setReading(true);
    const parts = baseReport
      ? [
          {
            fileName: "Existing confirmed report",
            counts: baseReport.counts,
            percentages: baseReport.percentages,
          },
        ]
      : [];
    try {
      const { readReport } = await import("./report-reader");
      for (const [i, f] of picked.entries()) {
        setStatus(`Reading ${i + 1}/${picked.length}: ${f.name}`);
        try {
          const result = await readReport(f, (m) =>
            setStatus(`${f.name}: ${m}`),
          );
          parts.push({
            fileName: f.name,
            counts: result.counts,
            percentages: result.percentages,
          });
          if (i === 0) setPdfPreview(result.preview);
        } catch {
          setError(
            "Some figures could not be read automatically. Check all originals and enter the missing figures manually.",
          );
        }
      }
      const merged = mergeReportParts(parts);
      setCounts(merged.counts);
      setPercents(merged.percentages);
      setConflicts(merged.conflicts);
      setStatus(
        "Report files ready. Conflicting figures must be resolved below; overlapping pages are never added together.",
      );
    } finally {
      setReading(false);
    }
  }
  async function save() {
    if (!file || saving) return;
    setSaving(true);
    setError("");
    try {
      const fileIds = baseReport
        ? reportFiles(baseReport).map((f) => f.id)
        : [];
      for (const f of files) {
        const content = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result).split(",")[1]);
          reader.onerror = () => reject(Error("Could not read report"));
          reader.readAsDataURL(f);
        });
        const uploaded = (await act("report-file-upload", {
          fileName: f.name,
          mime: f.type,
          content,
        })) as { file?: { id: string } } | null;
        if (!uploaded?.file)
          throw Error(
            "Original file upload failed; no report results were saved",
          );
        if (fileIds.includes(uploaded.file.id))
          throw Error("This original file is already in the report pack");
        fileIds.push(uploaded.file.id);
      }
      const result = await act("report-upload", {
        campaignKey: key || undefined,
        campaignName: name,
        campaignDate: date,
        snapshotAt: baseReport?.snapshotAt || new Date(snapshot).toISOString(),
        provider,
        counts,
        percentages: percents,
        confirmed,
        fileIds,
        providerCampaignId: batch,
        sendStatus,
      });
      if (result) {
        setOpen(false);
        setFile(null);
        setFiles([]);
        setBaseReport(null);
        setConfirmed(false);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save report");
    } finally {
      setSaving(false);
    }
  }
  function choose(value: string) {
    setKey(value);
    setConfirmed(false);
    const saved = registered.find((r) => r.key === value);
    if (saved) {
      setName(saved.name);
      setDate(
        new Date(Date.parse(saved.sentAt) + 330 * 60000)
          .toISOString()
          .slice(0, 10),
      );
      setProvider(saved.provider);
      setBatch(saved.providerCampaignId);
      return;
    }
    const row = external.find((r) => r.campaignKey === value),
      internal = campaigns.find((r) => "internal:" + r.id === value);
    if (row) {
      setName(row.campaignName);
      setDate(row.campaignDate);
      setProvider(row.provider);
      setBatch(row.providerCampaignId || "");
    } else setName(internal?.name || "");
  }
  function startUpload(value = "", base: UploadedReport | null = null) {
    setBaseReport(base);
    setFile(null);
    setFiles([]);
    setPreview("");
    setPdfPreview("");
    setError("");
    setStatus("");
    setConflicts({});
    setConfirmed(false);
    setCounts(base?.counts || blankReportValues());
    setPercents(base?.percentages || blankReportValues());
    setKey(value);
    setName("");
    setDate("");
    setProvider("");
    setBatch("");
    setSendStatus("Other");
    choose(value);
    if (base) {
      setName(base.campaignName);
      setDate(base.campaignDate);
      setProvider(base.provider);
      setBatch(base.providerCampaignId || "");
      setSendStatus(base.sendStatus || "Other");
    }
    setSnapshot(
      new Date(
        Date.parse(base?.snapshotAt || new Date().toISOString()) -
          new Date().getTimezoneOffset() * 60000,
      )
        .toISOString()
        .slice(0, 16),
    );
    setOpen(true);
  }
  return (
    <>
      <PastCampaigns
        rows={registered}
        reports={rows}
        canManage={canManage}
        busy={busy}
        act={act}
        upload={(value) => startUpload(value)}
      />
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
          onClick={() => startUpload()}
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
                      {r.provider} · {r.sendStatus || "Status not supplied"}
                      <br />
                      <small>
                        Batch {r.providerCampaignId || "not supplied"}
                      </small>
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
          if (!reading && !busy && !saving) setOpen(v);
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
                Report images or PDFs · up to 5 files · 2 MB each
                <input
                  type="file"
                  multiple
                  accept="image/png,image/jpeg,image/webp,application/pdf"
                  disabled={reading || !!busy || saving}
                  onChange={(e) =>
                    void selectFiles(e.target.files || undefined)
                  }
                />
              </label>
              <ul>
                {baseReport &&
                  reportFiles(baseReport).map((f) => (
                    <li key={f.id}>Saved original: {f.fileName}</li>
                  ))}
                {files.map((f, i) => (
                  <li key={i}>
                    <button
                      className={s.secondary}
                      onClick={() => {
                        setFile(f);
                        setPreview(URL.createObjectURL(f));
                        setPdfPreview("");
                      }}
                    >
                      {f.name}
                    </button>
                  </li>
                ))}
              </ul>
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
                  disabled={!!baseReport}
                  onChange={(e) => choose(e.target.value)}
                >
                  <option value="">New external campaign</option>
                  {registered.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.name} · previously sent
                    </option>
                  ))}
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
                Provider campaign ID / send batch
                <input
                  className={s.input}
                  value={batch}
                  disabled={!!baseReport}
                  onChange={(e) => {
                    setBatch(e.target.value);
                    setConfirmed(false);
                  }}
                  placeholder="Keep the same ID for later snapshots of this send"
                />
              </label>
              <label className={s.field}>
                Provider send status
                <select
                  className={s.input}
                  value={sendStatus}
                  onChange={(e) => {
                    setSendStatus(
                      e.target.value as "Finished" | "Aborted" | "Other",
                    );
                    setConfirmed(false);
                  }}
                >
                  <option value="Other">Other / Not supplied</option>
                  <option value="Finished">Finished</option>
                  <option value="Aborted">Aborted · partial send</option>
                </select>
              </label>
              <label className={s.field}>
                Report snapshot time (your local time)
                <input
                  className={s.input}
                  type="datetime-local"
                  disabled={!!baseReport}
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
                          setConflicts((old) => {
                            const next = { ...old };
                            delete next[k];
                            return next;
                          });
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
                      {conflicts[k] && (
                        <p role="alert" className={s.notice}>
                          Conflicting source figures:{" "}
                          {conflicts[k]!.map(
                            (v) => `${v.fileName}: ${v.value}`,
                          ).join(" · ")}
                          . Check the originals and enter the correct figure
                          above.
                        </p>
                      )}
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
            snapshots of the same provider campaign ID count once on the
            dashboard. Distinct send batches are reported separately; recipients
            may overlap.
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
              Object.keys(conflicts).length > 0 ||
              saving ||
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
              {detail?.provider} · {detail?.campaignDate} ·{" "}
              {detail?.sendStatus || "Status not supplied"} · Batch{" "}
              {detail?.providerCampaignId || "not supplied"}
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
              {reportFiles(detail).map((f) => (
                <a
                  key={f.id}
                  className={s.secondary}
                  href={"/api/email/workbench/report-file?id=" + f.id}
                >
                  <FileText size={15} /> Download original · {f.fileName}
                </a>
              ))}
              <button
                className={s.primary}
                disabled={!canManage || reportFiles(detail).length >= 5}
                onClick={() => {
                  startUpload(detail.campaignKey, detail);
                  setDetail(null);
                }}
              >
                Add files to this report
              </button>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
