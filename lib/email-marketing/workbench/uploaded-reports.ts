import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import * as db from "./store";
import { reportMetrics, type UploadedReport } from "./uploaded-report-model";
const values = z.object(
  Object.fromEntries(
    reportMetrics.map(([k]) => [
      k,
      z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).nullable(),
    ]),
  ) as Record<(typeof reportMetrics)[number][0], z.ZodNullable<z.ZodNumber>>,
);
const percents = z.object(
  Object.fromEntries(
    reportMetrics.map(([k]) => [k, z.number().min(0).max(100).nullable()]),
  ) as Record<(typeof reportMetrics)[number][0], z.ZodNullable<z.ZodNumber>>,
);
const schema = z.object({
  campaignKey: z.string().max(100).optional(),
  campaignName: z.string().trim().min(2).max(120),
  campaignDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .refine(
      (s) =>
        !isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s,
    ),
  snapshotAt: z.string().datetime(),
  provider: z.string().trim().min(2).max(80),
  counts: values,
  percentages: percents,
  confirmed: z.literal(true),
  fileName: z.string().min(1).max(200),
  mime: z.enum(["image/png", "image/jpeg", "image/webp", "application/pdf"]),
  content: z
    .string()
    .min(4)
    .max(2_800_000)
    .regex(/^[A-Za-z0-9+/]*={0,2}$/),
});
export const uploadedReports = () =>
  db.document<UploadedReport[]>("report-index:main", []);
export const uploadedReportFile = (id: string) =>
  db.document<{ content: string; mime: string; fileName: string } | null>(
    "report-file:" + id,
    null,
  );
export async function saveUploadedReport(input: unknown, by: string) {
  const b = schema.parse(input),
    bytes = Buffer.from(b.content, "base64");
  if (bytes.length > 2_000_000) throw Error("Use a report under 2 MB");
  const sig =
    b.mime === "application/pdf"
      ? bytes.subarray(0, 5).toString() === "%PDF-"
      : b.mime === "image/png"
        ? bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a"
        : b.mime === "image/jpeg"
          ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
          : bytes.subarray(0, 4).toString() === "RIFF" &&
            bytes.subarray(8, 12).toString() === "WEBP";
  if (!sig) throw Error("The file content does not match its image/PDF type");
  if (!Object.values(b.counts).some((x) => x !== null))
    throw Error("Confirm at least one report count");
  const hash = createHash("sha256").update(bytes).digest("hex"),
    id = hash;
  // File is saved before its register entry; failed saves never produce a broken report entry.
  await db.mutate(
    "report-file:" + id,
    { content: b.content, mime: b.mime, fileName: b.fileName },
    () => {},
  );
  const internal = b.campaignKey?.startsWith("internal:")
    ? await db.campaign(b.campaignKey.slice(9))
    : null;
  return db.mutate<UploadedReport[], UploadedReport>(
    "report-index:main",
    [],
    (rows) => {
      if (rows.some((x) => x.hash === hash))
        throw Error(
          "This exact report file is already saved. Open its existing entry to avoid duplicate results.",
        );
      if (rows.length >= 1000)
        throw Error("Report register is full; contact the administrator");
      if (
        b.campaignKey &&
        !internal &&
        !rows.some((x) => x.campaignKey === b.campaignKey)
      )
        throw Error("Selected campaign was not found");
      const row: UploadedReport = {
        id,
        campaignKey: b.campaignKey || "external:" + randomUUID(),
        campaignName: internal?.name || b.campaignName,
        campaignDate: b.campaignDate,
        snapshotAt: b.snapshotAt,
        provider: b.provider,
        counts: b.counts,
        percentages: b.percentages,
        importedAt: new Date().toISOString(),
        importedBy: by,
        fileName: b.fileName,
        mime: b.mime,
        size: bytes.length,
        hash,
      };
      rows.unshift(row);
      return row;
    },
  );
}
