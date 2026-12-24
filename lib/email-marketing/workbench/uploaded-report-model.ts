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
export type ReportAttachment = {
  id: string;
  fileName: string;
  mime: string;
  size: number;
};
export type ReportingCampaign = {
  key: string;
  templateId: string;
  name: string;
  subject: string;
  provider: string;
  providerCampaignId: string;
  sentAt: string;
  sourceUrl: string;
  recordedAt: string;
  recordedBy: string;
};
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
  files?: ReportAttachment[];
  providerCampaignId?: string;
  sendStatus?: "Finished" | "Aborted" | "Other";
};
export function latestReports(rows: UploadedReport[]) {
  const map = new Map<string, UploadedReport>();
  for (const row of rows) {
    const key = JSON.stringify([
      row.campaignKey,
      (row.provider || "").trim().toLowerCase(),
      row.providerCampaignId || "",
    ]);
    const old = map.get(key);
    if (
      !old ||
      row.snapshotAt > old.snapshotAt ||
      (row.snapshotAt === old.snapshotAt && row.importedAt > old.importedAt)
    )
      map.set(key, row);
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

export function reportFiles(row: UploadedReport): ReportAttachment[] {
  return row.files?.length
    ? row.files
    : [
        {
          id: row.hash || row.id,
          fileName: row.fileName,
          mime: row.mime,
          size: row.size,
        },
      ];
}
export function mergeReportParts(
  parts: {
    fileName: string;
    counts: ReportValues;
    percentages: ReportValues;
  }[],
) {
  const counts = blankReportValues(),
    percentages = blankReportValues(),
    conflicts: Partial<
      Record<ReportMetric, { fileName: string; value: number }[]>
    > = {};
  for (const [key] of reportMetrics) {
    const known = parts
      .filter((p) => p.counts[key] !== null)
      .map((p) => ({ fileName: p.fileName, value: p.counts[key]! }));
    const distinct = [...new Set(known.map((p) => p.value))];
    if (distinct.length === 1) counts[key] = distinct[0];
    else if (distinct.length > 1) conflicts[key] = known;
    const rates = [
      ...new Set(
        parts
          .map((p) => p.percentages[key])
          .filter((v): v is number => v !== null),
      ),
    ];
    if (rates.length === 1 && !conflicts[key]) percentages[key] = rates[0];
  }
  return { counts, percentages, conflicts };
}
