"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
export default function CampaignRegister() {
  const [rows, setRows] = useState<
      {
        id: string;
        name: string;
        subject: string;
        status: string;
        version: number;
      }[]
    >([]),
    [error, setError] = useState("");
  useEffect(() => {
    fetch("/api/email/workbench")
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw Error(d.error || "Campaign register unavailable");
        setRows(d.campaigns || []);
      })
      .catch((e) => setError(e.message));
  }, []);
  return (
    <section className="bg-white border border-emerald-100 rounded-xl p-5 space-y-4">
      <div className="flex justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Reviewed campaigns</h2>
          <p className="text-sm text-slate-500">
            Imported editions, version history, private tests and approved
            delivery.
          </p>
        </div>
        <Link
          href="/email-marketing/intake"
          className="text-emerald-900 font-semibold underline"
        >
          Import new edition
        </Link>
      </div>
      {error ? (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      ) : !rows.length ? (
        <p className="text-slate-500">No reviewed campaigns yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead>
              <tr className="border-b">
                <th className="p-3">Campaign</th>
                <th>Version</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b">
                  <td className="p-3">
                    <strong>{r.name}</strong>
                    <p className="text-slate-500">{r.subject}</p>
                  </td>
                  <td>{r.version}</td>
                  <td>{r.status}</td>
                  <td className="space-x-3">
                    <Link
                      className="text-emerald-900 underline"
                      href={
                        "/email-marketing/review?id=" + encodeURIComponent(r.id)
                      }
                    >
                      Review & test
                    </Link>
                    <Link
                      className="text-emerald-900 underline"
                      href={
                        "/email-marketing/reports?id=" +
                        encodeURIComponent(r.id)
                      }
                    >
                      Report
                    </Link>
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
