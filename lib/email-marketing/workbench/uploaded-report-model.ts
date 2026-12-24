export const reportMetrics = [
  ["sent", "Total sent"],
  ["delivered", "Delivered"],
  ["queue", "Queue"],
  ["hardBounce", "Hard bounce"],
  ["softBounce", "Soft bounce"],
  ["opens", "Opens"],
  ["clicks", "Clicks"],
  ["conversions", "Conversions"],
  ["unsubscribes", "Unsubscribes"],
  ["abuse", "Abuse"],
  ["spamComplaints", "Spam complaints"],
] as const;
export type ReportMetric = (typeof reportMetrics)[number][0];
export type ReportValues = Record<ReportMetric, number | null>;
export const blankReportValues = (): ReportValues =>
  Object.fromEntries(reportMetrics.map(([k]) => [k, null])) as ReportValues;
export type UploadedReport = {
  id: string;
  campaignKey: string;
  campaignName: string;
  campaignDate: string;
  snapshotAt: string;
  provider: string;
  counts: ReportValues;
  percentages: ReportValues;
  importedAt: string;
  importedBy: string;
  fileName: string;
  mime: string;
  size: number;
  hash: string;
};
export function latestReports(rows: UploadedReport[]) {
  const map = new Map<string, UploadedReport>();
  for (const row of rows) {
    const old = map.get(row.campaignKey);
    if (
      !old ||
      row.snapshotAt > old.snapshotAt ||
      (row.snapshotAt === old.snapshotAt && row.importedAt > old.importedAt)
    )
      map.set(row.campaignKey, row);
  }
  return [...map.values()].sort((a, b) =>
    b.campaignDate.localeCompare(a.campaignDate),
  );
}
export function reportWarnings(counts: ReportValues) {
  const warnings: string[] = [];
  if (counts.sent !== null)
    for (const key of ["delivered", "opens", "clicks"] as const)
      if (counts[key] !== null && counts[key]! > counts.sent)
        warnings.push(
          `${key} exceeds total sent; check whether this provider reports total events or unique recipients.`,
        );
  if (
    counts.sent !== null &&
    counts.delivered !== null &&
    counts.hardBounce !== null &&
    counts.softBounce !== null &&
    counts.delivered + counts.hardBounce + counts.softBounce > counts.sent
  )
    warnings.push(
      "Delivered and bounce counts exceed sent when added. Provider categories may overlap; the original values are retained.",
    );
  return warnings;
}
