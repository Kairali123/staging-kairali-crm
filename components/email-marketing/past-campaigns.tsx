"use client";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import type {
  ReportingCampaign,
  UploadedReport,
} from "@/lib/email-marketing/workbench/uploaded-report-model";
import {
  latestReports,
  reportFiles,
} from "@/lib/email-marketing/workbench/uploaded-report-model";
import s from "./workbench.module.css";
type Props = {
  rows: ReportingCampaign[];
  reports: UploadedReport[];
  canManage: boolean;
  busy: string;
  act: (action: string, extra: Record<string, unknown>) => Promise<unknown>;
  upload: (key: string) => void;
};
export default function PastCampaigns({
  rows,
  reports,
  canManage,
  busy,
  act,
  upload,
}: Props) {
  const query = useSearchParams(),
    requested = query.get("template") || "";
  const [templates, setTemplates] = useState<{ id: string; name: string }[]>(
      [],
    ),
    [open, setOpen] = useState(false),
    [templateId, setTemplateId] = useState(requested),
    [provider, setProvider] = useState("Mailercloud"),
    [batch, setBatch] = useState(""),
    [sent, setSent] = useState(""),
    [source, setSource] = useState(""),
    [confirmed, setConfirmed] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    let alive = true;
    fetch("/api/email/templates")
      .then(async (r) => {
        if (!r.ok) throw Error("Could not load library");
        return r.json();
      })
      .then((d) => {
        if (alive) setTemplates(d.templates || []);
      })
      .catch(() => {
        if (alive)
          setError(
            "Library could not be loaded. Retry before registering a past send.",
          );
      });
    return () => {
      alive = false;
    };
  }, []);
  async function save() {
    setError("");
    try {
      const result = await act("register-past-campaign", {
        templateId,
        provider,
        providerCampaignId: batch,
        sentAt: new Date(sent + "+05:30").toISOString(),
        sourceUrl: source,
        confirmed,
      });
      if (result) setOpen(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not record past send");
    }
  }
  const visible = requested
    ? rows.filter((r) => r.templateId === requested)
    : rows;
  return (
    <section className={s.card}>
      <div className={s.cardHead}>
        <div>
          <div className={s.eyebrow}>ORIGINAL CAMPAIGNS</div>
          <h2>Previously sent from the template library</h2>
          <p className={s.muted}>
            Past-send records preserve the original send time. Upload all report
            pages together for each provider campaign ID. Registering history
            never sends email.
          </p>
        </div>
        <button
          className={s.secondary}
          disabled={!canManage}
          onClick={() => {
            setOpen(!open);
            setTemplateId(requested);
            setConfirmed(false);
          }}
        >
          Record past send
        </button>
      </div>
      {visible.map((r) => {
        const latest = latestReports(
          reports.filter((p) => p.campaignKey === r.key),
        );
        return (
          <article key={r.key} className={s.card}>
            <div className={s.cardHead}>
              <div>
                <h3>{r.name}</h3>
                <p>{r.subject}</p>
                <p className={s.muted}>
                  Done · {r.provider} · Campaign ID{" "}
                  {r.providerCampaignId || "Not supplied"} ·{" "}
                  {new Date(r.sentAt).toLocaleString("en-IN", {
                    timeZone: "Asia/Kolkata",
                  })}{" "}
                  IST
                </p>
              </div>
              <button
                className={s.primary}
                disabled={!canManage}
                onClick={() => upload(r.key)}
              >
                Upload campaign reports
              </button>
            </div>
            <p className={s.muted}>
              {latest.length
                ? `${latest.length} send report(s) · ${latest.reduce((n, p) => n + reportFiles(p).length, 0)} original files in latest snapshots`
                : "Report upload pending · Performance figures will appear after you upload and confirm the original reports."}
            </p>
            <a
              href={r.sourceUrl}
              target="_blank"
              rel="noreferrer"
              className={s.secondary}
            >
              Open original send evidence
            </a>
          </article>
        );
      })}
      {!visible.length && (
        <p className={s.muted}>
          {requested
            ? "This library template has no past-send record yet. Record the actual send using its original evidence."
            : "Record a previously sent library campaign to connect its original reports."}
        </p>
      )}
      {open && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
          className={s.card}
        >
          <h3>Record an already-sent campaign</h3>
          <label className={s.field}>
            Library template
            <select
              className={s.input}
              required
              value={templateId}
              onChange={(e) => {
                setTemplateId(e.target.value);
                setConfirmed(false);
              }}
            >
              <option value="">Choose template</option>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          <div className={s.equal}>
            <label className={s.field}>
              Provider
              <input
                className={s.input}
                required
                value={provider}
                onChange={(e) => {
                  setProvider(e.target.value);
                  setConfirmed(false);
                }}
              />
            </label>
            <label className={s.field}>
              Provider campaign ID
              <input
                className={s.input}
                required
                value={batch}
                onChange={(e) => {
                  setBatch(e.target.value);
                  setConfirmed(false);
                }}
              />
            </label>
          </div>
          <label className={s.field}>
            Actual send date and time (IST)
            <input
              className={s.input}
              type="datetime-local"
              step="1"
              required
              value={sent}
              onChange={(e) => {
                setSent(e.target.value);
                setConfirmed(false);
              }}
            />
          </label>
          <label className={s.field}>
            Original Gmail or Mailercloud record link
            <input
              className={s.input}
              type="url"
              required
              value={source}
              onChange={(e) => {
                setSource(e.target.value);
                setConfirmed(false);
              }}
            />
          </label>
          <label className={s.field}>
            <span>
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
              />{" "}
              I checked this actual campaign send, excluding private tests.
            </span>
          </label>
          {error && (
            <p role="alert" className={s.notice}>
              {error}
            </p>
          )}
          <button className={s.primary} disabled={!confirmed || !!busy}>
            Save past-send record
          </button>
        </form>
      )}
    </section>
  );
}
