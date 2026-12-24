import type { Event, HistoryRow, Job } from "./model";
export function performanceSeries(
  js: Job[],
  events: Event[],
  mode: "audience" | "test" = "audience",
) {
  const map = new Map<
      string,
      { month: string; sent: number; delivered: number }
    >(),
    ids = new Set(js.filter((j) => j.mode === mode).map((j) => j.id));
  const row = (month: string) => {
    const r = map.get(month) || { month, sent: 0, delivered: 0 };
    map.set(month, r);
    return r;
  };
  for (const j of js)
    if (j.mode === mode && j.state === "accepted")
      row(j.updatedAt.slice(0, 7)).sent++;
  const seen = new Set<string>();
  for (const e of events)
    if (e.type === "delivered" && ids.has(e.jobId) && !seen.has(e.jobId)) {
      seen.add(e.jobId);
      row(e.at.slice(0, 7)).delivered++;
    }
  return [...map.values()].sort((a, b) => a.month.localeCompare(b.month));
}
export function liveMetrics(
  jobs: Job[],
  events: Event[],
  mode: "test" | "audience" = "audience",
) {
  const js = jobs.filter((j) => j.mode === mode),
    ids = new Set(js.map((j) => j.id)),
    es = events.filter((e) => ids.has(e.jobId));
  const unique = (type: Event["type"]) =>
    new Set(es.filter((e) => e.type === type).map((e) => e.jobId)).size;
  const accepted = js.filter((j) => j.state === "accepted").length,
    delivered = unique("delivered");
  return {
    queued: js.filter((j) => j.state === "queued").length,
    processing: js.filter((j) => j.state === "processing").length,
    accepted,
    delivered,
    rejected: js.filter((j) => j.state === "rejected").length,
    uncertain: js.filter((j) => j.state === "uncertain").length,
    suppressed: js.filter((j) => j.state === "suppressed").length,
    opens: unique("open"),
    clicks: unique("click"),
    bounces: unique("bounce"),
    complaints: unique("complaint"),
    unsubscribed: unique("unsubscribe"),
    openRate: delivered ? (unique("open") / delivered) * 100 : 0,
    ctr: delivered ? (unique("click") / delivered) * 100 : 0,
    deliveryKnown: delivered > 0,
  };
}
export function historyWarnings(r: HistoryRow) {
  const warnings: string[] = [];
  if (r.recipients !== r.pending + r.delivered + r.failed)
    warnings.push("Recipients differ from Pending + Delivered + Failed");
  if (r.sent !== r.recipients)
    warnings.push("Sent quantity differs from recipient count");
  if (r.clicks > r.opens)
    warnings.push("Clicks exceed opens; source definitions need review");
  if (r.delivered > r.recipients) warnings.push("Delivered exceeds recipients");
  return warnings;
}
export function clickReport(events: Event[]) {
  const map = new Map<
    string,
    { url: string; total: number; unique: Set<string> }
  >();
  for (const e of events.filter((e) => e.type === "click" && e.url)) {
    const r = map.get(e.url!) || {
      url: e.url!,
      total: 0,
      unique: new Set<string>(),
    };
    r.total++;
    r.unique.add(e.jobId);
    map.set(e.url!, r);
  }
  return [...map.values()]
    .map((r) => ({ url: r.url, total: r.total, unique: r.unique.size }))
    .sort((a, b) => b.unique - a.unique);
}
