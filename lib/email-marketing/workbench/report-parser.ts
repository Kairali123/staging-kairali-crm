import { blankReportValues, type ReportMetric } from "./uploaded-report-model";
const patterns: [ReportMetric, RegExp][] = [
  ["sent", /\b(?:total\s+sent|emails?\s+sent|sent)\s*:?\s*/gi],
  ["delivered", /\bdelivered\s*:?\s*/gi],
  ["queue", /\bqueue(?:d)?\s*:?\s*/gi],
  ["hardBounce", /\bhard\s+bounces?\s*:?\s*/gi],
  ["softBounce", /\bsoft\s+bounces?\s*:?\s*/gi],
  ["opens", /\b(?:unique\s+)?opens\s*:?\s*/gi],
  ["clicks", /\b(?:unique\s+)?clicks\s*:?\s*/gi],
  ["conversions", /\bconversions?\s*:?\s*/gi],
  ["unsubscribes", /\bunsubscrib(?:es|ed)\s*:?\s*/gi],
  ["abuse", /\babuse\s*:?\s*/gi],
  ["spamComplaints", /\bspam\s+complaints?\s*:?\s*/gi],
];
// Only unambiguous adjacent counts are proposed. Multi-column percentages are left for review.
export function parseReportText(text: string) {
  const counts = blankReportValues(),
    percentages = blankReportValues();
  for (const [key, pattern] of patterns) {
    const candidates: { count: number; percent: number | null }[] = [];
    for (const match of text.matchAll(pattern)) {
      const tail = text.slice(match.index! + match[0].length);
      const value = tail.match(
        /^([0-9]+(?:,[0-9]{3})*)(?![0-9,.])(?:[ \t]*([0-9]+(?:\.[0-9]+)?)%)?/,
      );
      if (!value || tail.slice(value[1].length).trimStart().startsWith("%"))
        continue;
      const n = Number(value[1].replaceAll(",", ""));
      if (Number.isSafeInteger(n))
        candidates.push({
          count: n,
          percent: value[2] ? Number(value[2]) : null,
        });
    }
    if (
      candidates.length &&
      new Set(candidates.map((x) => x.count)).size === 1
    ) {
      counts[key] = candidates[0].count;
      if (
        candidates.every((x) => x.percent === candidates[0].percent) &&
        (candidates[0].percent ?? 0) <= 100
      )
        percentages[key] = candidates[0].percent;
    }
  }
  return { counts, percentages };
}
