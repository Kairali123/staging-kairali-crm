import {
  actor,
  boundedJson,
  headers,
  requireOrigin,
} from "@/lib/email-marketing/workbench/auth";
import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
const getPool = async () => (await import("@/lib/db")).getPool();

import {
  BUILT_IN_EMAIL_TEMPLATES,
  EmailTemplateItem,
} from "@/lib/email-marketing/built-in-templates";

const createTemplateSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Template name must be at least 2 characters")
    .max(120),
  category: z.string().trim().min(1).max(60).default("Custom"),
  subject: z.string().trim().min(2, "Email subject line is required").max(255),
  description: z.string().trim().max(1000).optional().default(""),
  htmlContent: z
    .string()
    .trim()
    .min(20, "HTML content is required")
    .max(500_000, "HTML template must be under 500 KB"),
});

function slugifyFileName(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  return `${slug || "email-template"}.html`;
}

async function ensureTemplateTables(pool: Awaited<ReturnType<typeof getPool>>) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS email_templates (
      id VARCHAR(36) PRIMARY KEY,
      name VARCHAR(120) NOT NULL,
      category VARCHAR(60) NULL,
      description TEXT NULL,
      default_provider_id VARCHAR(36) NULL,
      created_by VARCHAR(60) NOT NULL,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS email_template_versions (
      id VARCHAR(36) PRIMARY KEY,
      template_id VARCHAR(36) NOT NULL,
      version INT NOT NULL,
      subject VARCHAR(255) NOT NULL,
      html_content LONGTEXT NOT NULL,
      created_by VARCHAR(60) NOT NULL,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      INDEX idx_etv_template_ver (template_id, version)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
}

export async function GET(req: NextRequest) {
  if (!actor(req))
    return NextResponse.json(
      { error: "Administrator access required" },
      { status: 403, headers },
    );

  const uploadedTemplates: EmailTemplateItem[] = [];
  let dbConnected = true;

  try {
    const pool = await getPool();
    const [rows] = await pool.query<any[]>(`
      SELECT
        t.id,
        t.name,
        t.category,
        t.description,
        t.created_by,
        t.created_at,
        t.updated_at,
        v.version,
        v.subject,
        v.html_content
      FROM email_templates t
      LEFT JOIN email_template_versions v
        ON v.template_id = t.id
       AND v.version = (
         SELECT MAX(v2.version)
         FROM email_template_versions v2
         WHERE v2.template_id = t.id
       )
      ORDER BY t.updated_at DESC
      LIMIT 200
    `);

    for (const row of rows || []) {
      uploadedTemplates.push({
        id: String(row.id),
        name: String(row.name || "Untitled Template"),
        category: String(row.category || "Custom"),
        subject: String(row.subject || ""),
        description: String(row.description || ""),
        htmlContent: String(row.html_content || ""),
        version: Number(row.version || 1),
        source: "uploaded",
        createdBy: String(row.created_by || "CRM User"),
        createdAt: row.created_at
          ? new Date(row.created_at).toISOString()
          : new Date().toISOString(),
        updatedAt: row.updated_at
          ? new Date(row.updated_at).toISOString()
          : new Date().toISOString(),
        fileName: slugifyFileName(String(row.name || "email-template")),
      });
    }
  } catch (err) {
    // Gracefully return built-in templates if DB is unavailable or tables not yet created
    dbConnected = false;
    console.warn(
      "[email/templates GET] DB fallback to built-in templates:",
      (err as Error)?.message,
    );
  }

  return NextResponse.json({
    success: true,
    dbConnected,
    templates: [...uploadedTemplates, ...BUILT_IN_EMAIL_TEMPLATES],
  });
}

export async function POST(req: NextRequest) {
  if (!actor(req, true))
    return NextResponse.json(
      { error: "Administrator access required" },
      { status: 403, headers },
    );

  try {
    requireOrigin(req);
    const rawBody = (await boundedJson(req)) as any;
    const parsed = createTemplateSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: parsed.error.issues.map((i) => i.message).join(", "),
        },
        { status: 400 },
      );
    }

    const { name, category, subject, description, htmlContent } = parsed.data;
    const templateId = crypto.randomUUID();
    const versionId = crypto.randomUUID();
    const createdBy = String(
      actor(req, true)?.email || actor(req, true)?.id,
    ).slice(0, 60);

    const pool = await getPool();
    await ensureTemplateTables(pool);

    await pool.query(
      `INSERT INTO email_templates (id, name, category, description, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, NOW(3), NOW(3))`,
      [templateId, name, category, description || null, createdBy],
    );

    await pool.query(
      `INSERT INTO email_template_versions (id, template_id, version, subject, html_content, created_by, created_at)
       VALUES (?, ?, 1, ?, ?, ?, NOW(3))`,
      [versionId, templateId, subject, htmlContent, createdBy],
    );

    const nowIso = new Date().toISOString();
    const template: EmailTemplateItem = {
      id: templateId,
      name,
      category,
      subject,
      description,
      htmlContent,
      version: 1,
      source: "uploaded",
      createdBy,
      createdAt: nowIso,
      updatedAt: nowIso,
      fileName: slugifyFileName(name),
    };

    return NextResponse.json({ success: true, template }, { status: 201 });
  } catch (error: any) {
    if (error instanceof Error && error.message === "Invalid request origin")
      return NextResponse.json(
        { error: "Invalid request origin" },
        { status: 403, headers },
      );
    console.error("[email/templates POST] Error:", error);
    return NextResponse.json(
      {
        success: false,
        error: "Email Marketing request failed. Please retry.",
      },
      { status: 500 },
    );
  }
}
