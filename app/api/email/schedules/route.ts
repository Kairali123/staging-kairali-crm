import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  actor,
  boundedJson,
  headers,
  requireOrigin,
} from "@/lib/email-marketing/workbench/auth";
import {
  scheduleStatuses,
  scheduleDate,
  scheduleTime,
  scheduleIdentity,
  preparedScheduleStatus,
  scheduleActive,
  scheduleFailure,
} from "@/lib/email-marketing/schedule-rules";
const getPool = async () => (await import("@/lib/db")).getPool();

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const createScheduleSchema = z
  .object({
    mode: z
      .enum(["single", "cadence", "autofill"])
      .optional()
      .default("single"),
    // Single schedule fields
    monthLabel: z.string().trim().max(32).optional(),
    slotNumber: z.coerce.number().int().min(1).max(2).optional().default(1),
    scheduledDate: scheduleDate.optional(),
    sendTimeIst: scheduleTime.optional().default("10:00"),
    topic: z.string().trim().max(200).optional().default(""),
    highlights: z.string().trim().max(2500).optional().default(""),
    layoutStyle: z
      .enum(["editorial", "newsletter", "b2b_trade", "festive_offer"])
      .optional()
      .default("editorial"),
    audienceSegment: z
      .string()
      .trim()
      .max(160)
      .optional()
      .default("All Database Clients & Trade Partners"),
    vendorProvider: z
      .string()
      .trim()
      .max(80)
      .optional()
      .default("Pending Vendor API"),
    templateId: z.string().trim().max(120).optional().default(""),
    templateName: z
      .string()
      .trim()
      .max(140)
      .optional()
      .default("Auto-Generate Pending"),
    subject: z.string().trim().max(255).optional().default(""),
    htmlContent: z.string().max(600_000).optional().default(""),
    status: z.enum(scheduleStatuses).optional().default("Scheduled"),
    // Cadence config fields
    slot1Day: z.coerce.number().int().min(1).max(28).optional(),
    slot2Day: z.coerce.number().int().min(1).max(28).optional(),
    autoGenerateMissing: z.boolean().optional(),
    cadenceActive: z.boolean().optional(),
    monthsCount: z.coerce.number().int().min(1).max(6).optional().default(3),
  })
  .strict();

async function ensureScheduleTables(pool: Awaited<ReturnType<typeof getPool>>) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS email_marketing_cadence_config (
      id VARCHAR(32) PRIMARY KEY,
      slot1_day INT NOT NULL DEFAULT 5,
      slot2_day INT NOT NULL DEFAULT 20,
      send_time_ist VARCHAR(16) NOT NULL DEFAULT '10:00',
      default_audience VARCHAR(160) NOT NULL DEFAULT 'All Database Clients & Trade Partners',
      default_vendor VARCHAR(80) NOT NULL DEFAULT 'Pending Vendor API',
      auto_generate_missing TINYINT(1) NOT NULL DEFAULT 1,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS email_marketing_schedules (
      id VARCHAR(36) PRIMARY KEY,
      schedule_code VARCHAR(32) NOT NULL UNIQUE,
      month_label VARCHAR(32) NOT NULL,
      slot_number INT NOT NULL DEFAULT 1,
      scheduled_date VARCHAR(32) NOT NULL,
      send_time_ist VARCHAR(16) NOT NULL DEFAULT '10:00',
      topic VARCHAR(200) NOT NULL,
      highlights TEXT NULL,
      layout_style VARCHAR(32) NOT NULL DEFAULT 'editorial',
      audience_segment VARCHAR(160) NOT NULL DEFAULT 'All Database Clients & Trade Partners',
      vendor_provider VARCHAR(80) NOT NULL DEFAULT 'Pending Vendor API',
      template_id VARCHAR(120) NULL,
      template_name VARCHAR(140) NULL,
      subject VARCHAR(255) NULL,
      html_content LONGTEXT NULL,
      status VARCHAR(32) NOT NULL DEFAULT 'Scheduled',
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
      INDEX idx_ems_date (scheduled_date)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
}

function makeScheduleCode(dateStr: string, slot: number): string {
  const ym = (dateStr || new Date().toISOString().slice(0, 7))
    .replace(/[^0-9]/g, "")
    .slice(0, 6);
  const rand = Math.floor(100 + Math.random() * 900);
  return `SCH-${ym}-S${slot}-${rand}`;
}

export async function GET(req: NextRequest) {
  if (!actor(req))
    return NextResponse.json(
      { error: "Permission denied" },
      { status: 403, headers },
    );

  try {
    const pool = await getPool();
    await ensureScheduleTables(pool);

    const [cfgRows] = await pool.query<any[]>(
      `SELECT * FROM email_marketing_cadence_config WHERE id = 'default' LIMIT 1`,
    );
    const cfg = cfgRows?.[0]
      ? {
          slot1Day: Number(cfgRows[0].slot1_day || 5),
          slot2Day: Number(cfgRows[0].slot2_day || 20),
          sendTimeIst: String(cfgRows[0].send_time_ist || "10:00"),
          defaultAudience: String(
            cfgRows[0].default_audience ||
              "All Database Clients & Trade Partners",
          ),
          defaultVendor: String(
            cfgRows[0].default_vendor || "Pending Vendor API",
          ),
          autoGenerateMissing: Boolean(cfgRows[0].auto_generate_missing),
          isActive: Boolean(cfgRows[0].is_active),
        }
      : {
          slot1Day: 5,
          slot2Day: 20,
          sendTimeIst: "10:00",
          defaultAudience: "All Database Clients & Trade Partners",
          defaultVendor: "Pending Vendor API",
          autoGenerateMissing: true,
          isActive: true,
        };

    const [rows] = await pool.query<any[]>(
      `SELECT * FROM email_marketing_schedules ORDER BY scheduled_date ASC, slot_number ASC LIMIT 120`,
    );

    const schedules = (rows || []).map((r) => ({
      id: String(r.id),
      scheduleCode: String(r.schedule_code),
      monthLabel: String(r.month_label),
      slotNumber: Number(r.slot_number || 1),
      scheduledDate: String(r.scheduled_date),
      sendTimeIst: String(r.send_time_ist || "10:00"),
      topic: String(r.topic || ""),
      highlights: String(r.highlights || ""),
      layoutStyle: String(r.layout_style || "editorial"),
      audienceSegment: String(r.audience_segment || ""),
      vendorProvider: String(r.vendor_provider || "Pending Vendor API"),
      templateId: String(r.template_id || ""),
      templateName: String(r.template_name || ""),
      subject: String(r.subject || ""),
      htmlContent: String(r.html_content || ""),
      status: String(r.status || "Scheduled"),
      isActive: scheduleActive(String(r.status || "Scheduled")),
      createdAt: r.created_at
        ? new Date(r.created_at).toISOString()
        : new Date().toISOString(),
    }));

    return NextResponse.json(
      { success: true, cadence: cfg, schedules },
      { headers },
    );
  } catch (err: any) {
    console.error("[api/email/schedules GET] Storage unavailable");
    return NextResponse.json(
      {
        success: false,
        schedules: [],
        error: "Schedule storage unavailable. Please retry.",
      },
      { status: 500, headers },
    );
  }
}

export async function POST(req: NextRequest) {
  if (!actor(req, true))
    return NextResponse.json(
      { error: "Administrator access required" },
      { status: 403, headers },
    );

  try {
    requireOrigin(req);
    const raw = await boundedJson(req);
    const parsed = createScheduleSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: parsed.error.issues.map((i) => i.message).join(", "),
        },
        { status: 400 },
      );
    }

    const d = parsed.data;
    const pool = await getPool();
    await ensureScheduleTables(pool);

    if (d.mode === "cadence") {
      await pool.query(
        `INSERT INTO email_marketing_cadence_config
         (id, slot1_day, slot2_day, send_time_ist, default_audience, default_vendor, auto_generate_missing, is_active)
         VALUES ('default', ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           slot1_day = VALUES(slot1_day),
           slot2_day = VALUES(slot2_day),
           send_time_ist = VALUES(send_time_ist),
           default_audience = VALUES(default_audience),
           default_vendor = VALUES(default_vendor),
           auto_generate_missing = VALUES(auto_generate_missing),
           is_active = VALUES(is_active)`,
        [
          d.slot1Day ?? 5,
          d.slot2Day ?? 20,
          d.sendTimeIst || "10:00",
          d.audienceSegment,
          d.vendorProvider,
          d.autoGenerateMissing !== false ? 1 : 0,
          d.cadenceActive !== false ? 1 : 0,
        ],
      );
      return NextResponse.json({
        success: true,
        message: "Monthly 2-emailer cadence saved.",
      });
    }

    if (d.mode === "autofill") {
      const slot1Day = d.slot1Day ?? 5;
      const slot2Day = d.slot2Day ?? 20;
      const monthsCount = d.monthsCount ?? 3;
      const now = new Date();
      let created = 0;

      for (let m = 0; m < monthsCount; m++) {
        const base = new Date(now.getFullYear(), now.getMonth() + m + 1, 1);
        const year = base.getFullYear();
        const monthNum = base.getMonth() + 1;
        const monthStr = String(monthNum).padStart(2, "0");
        const monthName = base.toLocaleString("en-IN", {
          month: "long",
          year: "numeric",
        });

        const slots = [
          {
            slot: 1,
            day: String(slot1Day).padStart(2, "0"),
            topic: `${monthName} — Edition 1: Ayurvedic Wellness & Product Spotlight`,
            layout: "editorial",
          },
          {
            slot: 2,
            day: String(slot2Day).padStart(2, "0"),
            topic: `${monthName} — Edition 2: B2B Trade & Seasonal Care Brief`,
            layout: "b2b_trade",
          },
        ];

        for (const s of slots) {
          const dateStr = `${year}-${monthStr}-${s.day}`;
          const [exists] = await pool.query<any[]>(
            `SELECT id FROM email_marketing_schedules WHERE scheduled_date = ? AND slot_number = ? LIMIT 1`,
            [dateStr, s.slot],
          );
          if (exists?.length > 0) continue;

          await pool.query(
            `INSERT INTO email_marketing_schedules
             (id, schedule_code, month_label, slot_number, scheduled_date, send_time_ist, topic, highlights, layout_style, audience_segment, vendor_provider, template_name, status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending Auto-Generate', 'Scheduled')`,
            [
              crypto.randomUUID(),
              makeScheduleCode(dateStr, s.slot),
              monthName,
              s.slot,
              dateStr,
              d.sendTimeIst || "10:00",
              s.topic,
              "Highlight key Kairali Ayurvedic products, seasonal wellness tips, and trade/client enquiry callout.",
              s.layout,
              d.audienceSegment,
              d.vendorProvider,
            ],
          );
          created++;
        }
      }

      return NextResponse.json({
        success: true,
        created,
        message: `Auto-filled ${created} upcoming monthly emailer slot(s) (2 per month).`,
      });
    }

    // Single schedule insert
    if (!d.topic || d.topic.length < 3) {
      return NextResponse.json(
        {
          success: false,
          error: "Please enter a topic for this scheduled emailer.",
        },
        { status: 400 },
      );
    }
    if (!d.scheduledDate) {
      return NextResponse.json(
        { success: false, error: "Please pick a scheduled date." },
        { status: 400 },
      );
    }

    const parsedDate = new Date(d.scheduledDate);
    const monthLabel =
      d.monthLabel ||
      (isNaN(parsedDate.getTime())
        ? d.scheduledDate.slice(0, 7)
        : parsedDate.toLocaleString("en-IN", {
            month: "long",
            year: "numeric",
          }));

    if (
      d.status === "Sent" &&
      Date.parse(d.scheduledDate + "T" + d.sendTimeIst + "+05:30") >
        Date.now() + 300000
    )
      throw Error("A historical sent record cannot have a future date");
    if (d.templateId) {
      const [existing] = await pool.query<import("mysql2").RowDataPacket[]>(
        "SELECT id,schedule_code,status FROM email_marketing_schedules WHERE template_id=? AND scheduled_date=? AND send_time_ist=? AND slot_number=? LIMIT 1",
        [d.templateId, d.scheduledDate, d.sendTimeIst, d.slotNumber],
      );
      if (existing[0])
        return NextResponse.json(
          {
            success: true,
            id: existing[0].id,
            scheduleCode: existing[0].schedule_code,
            status: existing[0].status,
            message: "Existing matching schedule retained.",
          },
          { headers },
        );
    }
    const id = d.templateId
      ? scheduleIdentity(
          d.templateId,
          d.scheduledDate,
          d.sendTimeIst,
          d.slotNumber,
        )
      : crypto.randomUUID();
    const scheduleCode = d.templateId
      ? `SCH-${id.slice(0, 20)}`
      : makeScheduleCode(d.scheduledDate, d.slotNumber);
    const computedStatus = preparedScheduleStatus(d.status, d.htmlContent);

    await pool.query(
      `INSERT IGNORE INTO email_marketing_schedules
       (id, schedule_code, month_label, slot_number, scheduled_date, send_time_ist, topic, highlights, layout_style, audience_segment, vendor_provider, template_id, template_name, subject, html_content, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        scheduleCode,
        monthLabel,
        d.slotNumber,
        d.scheduledDate,
        d.sendTimeIst || "10:00",
        d.topic,
        d.highlights || null,
        d.layoutStyle,
        d.audienceSegment,
        d.vendorProvider,
        d.templateId || null,
        d.templateName ||
          (d.htmlContent ? "Linked HTML Template" : "Pending Auto-Generate"),
        d.subject || d.topic,
        d.htmlContent || null,
        computedStatus,
      ],
    );

    return NextResponse.json(
      { success: true, id, scheduleCode, status: computedStatus },
      { status: 201 },
    );
  } catch (err: any) {
    const failure = scheduleFailure(err);
    return NextResponse.json(
      { success: false, error: failure.error },
      { status: failure.status, headers },
    );
  }
}
