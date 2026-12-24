import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import * as db from "./store";
import {
  reportMetrics,
  type ReportingCampaign,
  type ReportAttachment,
  type UploadedReport,
} from "./uploaded-report-model";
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
  providerCampaignId: z.string().trim().max(100).optional(),
  sendStatus: z.enum(["Finished", "Aborted", "Other"]).optional(),
  fileIds: z
    .array(z.string().regex(/^[a-f0-9]{64}$/))
    .min(1)
    .max(5)
    .optional(),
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
  fileName: z.string().min(1).max(200).optional(),
  mime: z
    .enum(["image/png", "image/jpeg", "image/webp", "application/pdf"])
    .optional(),
  content: z
    .string()
    .min(4)
    .max(2_800_000)
    .regex(/^[A-Za-z0-9+/]*={0,2}$/)
    .optional(),
});
export const uploadedReports = () =>
  db.document<UploadedReport[]>("report-index:main", []);
export const uploadedReportFile = (id: string) =>
  db.document<{ content: string; mime: string; fileName: string } | null>(
    "report-file:" + id,
    null,
  );

const fileSchema = z.object({
  fileName: z.string().min(1).max(200),
  mime: z.enum(["image/png", "image/jpeg", "image/webp", "application/pdf"]),
  content: z
    .string()
    .min(4)
    .max(2_800_000)
    .regex(/^[A-Za-z0-9+/]*={0,2}$/),
});
export const reportingCampaigns = () =>
  db.document<ReportingCampaign[]>("report-campaigns:main", []);
export async function registerPastCampaign(input: unknown, by: string) {
  const b = z
    .object({
      templateId: z.string().min(1).max(120),
      provider: z.string().trim().min(2).max(80),
      providerCampaignId: z.string().trim().max(100).default(""),
      sentAt: z
        .string()
        .datetime()
        .refine(
          (s) => Date.parse(s) <= Date.now() + 300000,
          "Past send time cannot be in the future",
        ),
      sourceUrl: z
        .string()
        .url()
        .max(1500)
        .refine((s) => {
          const u = new URL(s);
          return (
            u.protocol === "https:" &&
            !u.username &&
            !u.password &&
            ["mail.google.com", "app.mailercloud.com"].includes(u.hostname)
          );
        }, "Use the original Gmail or Mailercloud campaign record"),
      confirmed: z.literal(true),
    })
    .parse(input);
  const { BUILT_IN_EMAIL_TEMPLATES } = await import("../built-in-templates");
  let template: { name: string; subject: string } | undefined =
    BUILT_IN_EMAIL_TEMPLATES.find((t) => t.id === b.templateId);
  if (!template) {
    const { getPool } = await import("../../db");
    const [rows] = await (
      await getPool()
    ).query<import("mysql2").RowDataPacket[]>(
      "SELECT t.name,v.subject FROM email_templates t JOIN email_template_versions v ON v.template_id=t.id WHERE t.id=? ORDER BY v.version DESC LIMIT 1",
      [b.templateId],
    );
    if (!rows[0]) throw Error("Library template not found");
    template = { name: String(rows[0].name), subject: String(rows[0].subject) };
  }
  const value: ReportingCampaign = {
    key: "template:" + b.templateId,
    templateId: b.templateId,
    name: template!.name,
    subject: template!.subject,
    provider: b.provider,
    providerCampaignId: b.providerCampaignId,
    sentAt: b.sentAt,
    sourceUrl: b.sourceUrl,
    recordedAt: new Date().toISOString(),
    recordedBy: by,
  };
  return db.mutate<ReportingCampaign[], ReportingCampaign>(
    "report-campaigns:main",
    [],
    (rows) => {
      const old = rows.find((r) => r.key === value.key);
      if (old) return old;
      if (rows.length >= 1000) throw Error("Campaign register is full");
      rows.push(value);
      return value;
    },
  );
}
export async function stageReportFile(
  input: unknown,
): Promise<ReportAttachment> {
  const b = fileSchema.parse(input),
    bytes = Buffer.from(b.content, "base64");
  if (bytes.length > 2_000_000) throw Error("Use each report file under 2 MB");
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
  const id = createHash("sha256").update(bytes).digest("hex");
  await db.mutate(
    "report-file:" + id,
    { content: b.content, mime: b.mime, fileName: b.fileName },
    () => {},
  );
  return { id, fileName: b.fileName, mime: b.mime, size: bytes.length };
}
export async function saveUploadedReport(input: unknown, by: string) {
  const b = schema.parse(input);
  if (!Object.values(b.counts).some((x) => x !== null))
    throw Error("Confirm at least one report count");
  const files: ReportAttachment[] = [];
  if (b.fileIds) {
    if (new Set(b.fileIds).size !== b.fileIds.length)
      throw Error("Duplicate original file in this report");
    for (const id of b.fileIds) {
      const f = await uploadedReportFile(id);
      if (!f) throw Error("Original report file was not uploaded");
      files.push({
        id,
        fileName: f.fileName,
        mime: f.mime,
        size: Buffer.from(f.content, "base64").length,
      });
    }
  } else files.push(await stageReportFile(b));
  const id =
    files.length === 1
      ? files[0].id
      : createHash("sha256")
          .update(
            files
              .map((f) => f.id)
              .sort()
              .join("|"),
          )
          .digest("hex");
  const internal = b.campaignKey?.startsWith("internal:")
    ? await db.campaign(b.campaignKey.slice(9))
    : null;
  const registered = (await reportingCampaigns()).find(
    (r) => r.key === b.campaignKey,
  );
  return db.mutate<UploadedReport[], UploadedReport>(
    "report-index:main",
    [],
    (rows) => {
      if (rows.some((x) => x.hash === id))
        throw Error(
          "This exact report file or report pack is already saved. Open its existing entry to avoid duplicate results.",
        );
      if (rows.length >= 1000)
        throw Error("Report register is full; contact the administrator");
      if (
        b.campaignKey &&
        !internal &&
        !registered &&
        !rows.some((x) => x.campaignKey === b.campaignKey)
      )
        throw Error("Selected campaign was not found");
      const row: UploadedReport = {
        id,
        hash: id,
        campaignKey: b.campaignKey || "external:" + randomUUID(),
        campaignName: internal?.name || registered?.name || b.campaignName,
        campaignDate: b.campaignDate,
        snapshotAt: b.snapshotAt,
        provider: b.provider,
        providerCampaignId:
          b.providerCampaignId || registered?.providerCampaignId || undefined,
        sendStatus: b.sendStatus,
        counts: b.counts,
        percentages: b.percentages,
        importedAt: new Date().toISOString(),
        importedBy: by,
        fileName: files[0].fileName,
        mime: files[0].mime,
        size: files.reduce((n, f) => n + f.size, 0),
        files,
      };
      rows.unshift(row);
      return row;
    },
  );
}
