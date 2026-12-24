import test from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import ExcelJS from "exceljs";
import nodemailer from "nodemailer";
import { simpleParser } from "mailparser";
import { convert } from "html-to-text";
import { format } from "mysql2";
import { jsPDF } from "jspdf";
import sharp from "sharp";
import { configSchema } from "../lib/whatsapp-triggers/schema";
import { emailSchema, ingestSchema } from "../lib/trigger-monitor/model";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);

test("patched SheetJS retains spreadsheets, dates, identifiers and formulas without touching user files", () => {
  const sheet = XLSX.utils.aoa_to_sheet([
    ["ID", "Amount", "Date", "Formula"],
    ["00123", 125.5, new Date("2026-12-24T00:00:00Z"), null],
  ]);
  sheet.D2 = { t: "n", f: "B2*2", v: 251 };
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Summary");
  const bytes = XLSX.write(book, {
    type: "buffer",
    bookType: "xlsx",
    cellDates: true,
  });
  const copy = XLSX.read(bytes, { type: "buffer", cellDates: true });
  assert.equal(copy.Sheets.Summary.A2.v, "00123");
  assert.equal(copy.Sheets.Summary.B2.v, 125.5);
  assert.equal(copy.Sheets.Summary.D2.f, "B2*2");
  assert.ok(copy.Sheets.Summary.C2.v instanceof Date);
});
test("patched ExcelJS ZIP and UUID dependencies preserve workbook values, formulas, styling and dates", async () => {
  const book = new ExcelJS.Workbook(),
    sheet = book.addWorksheet("Summary");
  sheet.addRow(["ID", "Amount", "Date", "Formula"]);
  sheet.addRow([
    "00123",
    125.5,
    new Date("2026-12-24T00:00:00Z"),
    { formula: "B2*2", result: 251 },
  ]);
  sheet.getCell("B2").numFmt = "0.00";
  const bytes = await book.xlsx.writeBuffer();
  const copy = new ExcelJS.Workbook();
  await copy.xlsx.load(bytes);
  const result = copy.getWorksheet("Summary")!;
  assert.equal(result.getCell("A2").value, "00123");
  assert.equal(result.getCell("B2").value, 125.5);
  assert.equal(result.getCell("B2").numFmt, "0.00");
  assert.equal(
    (result.getCell("D2").value as { formula: string }).formula,
    "B2*2",
  );
  assert.ok(result.getCell("C2").value instanceof Date);
});
test("patched Nodemailer and mailparser preserve a private in-memory MIME message; no SMTP transport or network send", async () => {
  const transport = nodemailer.createTransport({
    streamTransport: true,
    buffer: true,
    newline: "unix",
    disableFileAccess: true,
    disableUrlAccess: true,
  });
  const info = await transport.sendMail({
    from: "sender@example.invalid",
    to: '"QA, internal fixture" <qa@example.invalid>',
    subject: "Synthetic compatibility fixture",
    text: "Plain alternative",
    html: '<p>Existing template <a href="https://example.invalid/story">Read story</a></p>',
    attachments: [
      {
        filename: "pixel.png",
        content: Buffer.from([137, 80, 78, 71]),
        cid: "pixel",
      },
    ],
  });
  const mail = await simpleParser(info.message as Buffer);
  assert.equal(mail.subject, "Synthetic compatibility fixture");
  assert.equal(
    (Array.isArray(mail.to) ? mail.to[0] : mail.to)?.value.length,
    1,
  );
  assert.equal(
    (Array.isArray(mail.to) ? mail.to[0] : mail.to)?.value[0].address,
    "qa@example.invalid",
  );
  assert.equal(mail.text?.trim(), "Plain alternative");
  assert.equal(mail.attachments[0].cid, "pixel");
  transport.close();
});
test("next-auth email provider still loads with the patched optional Nodemailer peer", () => {
  const provider = require("next-auth/providers/email");
  assert.equal(typeof (provider.default || provider), "function");
});
test("patched DOM utilities retain text and HTTPS links during HTML-to-text conversion", () => {
  const result = convert(
    '<h1>Report</h1><p>Read <a href="https://example.invalid/story">the story</a>.</p>',
  );
  assert.match(result, /REPORT/);
  assert.match(result, /https:\/\/example.invalid\/story/);
});
test("patched MySQL2 formatting still escapes quoted values and identifiers without connecting to a database", () => {
  assert.equal(
    format("SELECT ? AS ??", ["O'Reilly", "display`name"]),
    "SELECT 'O\\'Reilly' AS `display``name`",
  );
});
test("patched Sharp and PDF export dependencies produce valid in-memory image/PDF artifacts", async () => {
  const image = await sharp({
    create: { width: 2, height: 2, channels: 3, background: "#ffffff" },
  })
    .png()
    .toBuffer();
  assert.equal((await sharp(image).metadata()).width, 2);
  const pdf = new jsPDF();
  pdf.text("Synthetic compatibility fixture", 10, 10);
  assert.ok(
    Buffer.from(pdf.output("arraybuffer"))
      .subarray(0, 5)
      .equals(Buffer.from("%PDF-")),
  );
});
test("Zod 4 retains authorization-related validation for trigger telemetry and WhatsApp consent", () => {
  assert.equal(emailSchema.parse(" QA@EXAMPLE.INVALID "), "qa@example.invalid");
  const input = {
    name: "Synthetic report",
    reportId: "daily-sales-report",
    company: "ALL",
    recipients: ["+919876543210"],
    consent: true,
    status: "Draft",
    time: "10:00",
    timezone: "Asia/Kolkata",
    start: "2027-01-01",
    details: false,
  };
  assert.equal(configSchema.parse(input).period, "Today");
  assert.equal(
    configSchema.safeParse({ ...input, status: "Active", consent: false })
      .success,
    false,
  );
  assert.equal(
    configSchema.safeParse({ ...input, extra: "unexpected" }).success,
    false,
  );
  assert.equal(
    ingestSchema.safeParse({
      kind: "inventory",
      email: "qa@example.invalid",
      scriptId: "synthetic-script",
      at: new Date().toISOString(),
      triggers: [],
    }).success,
    true,
  );
});

test("Next route compatibility awaits promised help-ticket rule identifiers before SQL binding", async () => {
  const { readFile } = await import("node:fs/promises"),
    ts = await import("typescript"),
    vm = await import("node:vm");
  const source = await readFile(
    new URL("../app/api/ht-rules/[id]/route.ts", import.meta.url),
    "utf8",
  );
  const queries: { sql: string; values: unknown[] }[] = [];
  const exports: Record<string, unknown> = {};
  const js = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  vm.runInNewContext(js, {
    exports,
    module: { exports },
    require: (id: string) =>
      id === "@/lib/db"
        ? {
            getPool: async () => ({
              query: async (sql: string, values: unknown[]) => {
                queries.push({ sql, values });
                return [[{ id: "fixture-rule" }]];
              },
            }),
          }
        : require(id),
    console,
  });
  const response = await (
    exports.GET as (request: unknown, context: unknown) => Promise<Response>
  )({}, { params: Promise.resolve({ id: "fixture-rule" }) });
  assert.equal(response.status, 200);
  assert.deepEqual(Array.from(queries[0].values), ["fixture-rule"]);
});

test("Zod 4 keeps optional report preview dates optional and validates selected-date schedules", async () => {
  const { triggerSchema } = await import("../lib/email-triggers/schema");
  const input = {
    name: "Synthetic report",
    reportId: "daily-sales-report",
    source: "Daily Sales Report Alert",
    template: "Daily Sales Report Alert",
    department: "Sales",
    company: "All companies",
    to: "qa@example.invalid",
    cc: "",
    bcc: "",
    subject: "Report",
    bodyType: "Full report in email body",
    period: "Yesterday",
    reportDetail: "Full report",
    status: "Draft",
    frequency: "Daily",
    time: "10:00",
    custom: "",
    interval: "6",
    weekday: "Monday",
    monthday: "1",
    timezone: "Asia/Kolkata",
    start: "2027-01-01",
    end: "",
    attachment: "None",
    mode: "Same email to all recipients",
    condition: "Always send",
    retry: "No retries",
    missed: "Skip missed run",
    replyTo: "",
  };
  assert.equal(triggerSchema.parse(input).previewDate, undefined);
  assert.equal(
    triggerSchema.parse({ ...input, previewDate: "" }).previewDate,
    undefined,
  );
  assert.equal(
    triggerSchema.safeParse({ ...input, previewDate: "2027-02-30" }).success,
    false,
  );
  assert.equal(
    triggerSchema.safeParse({ ...input, period: "Selected date" }).success,
    false,
  );
  assert.equal(
    triggerSchema.parse({
      ...input,
      period: "Selected date",
      previewDate: "2027-01-01",
    }).previewDate,
    "2027-01-01",
  );
});
