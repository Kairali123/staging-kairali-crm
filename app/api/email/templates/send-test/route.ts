import { NextRequest, NextResponse } from "next/server";
import nodemailer from "nodemailer";
const getPool = async () => (await import("@/lib/db")).getPool();

import {
  actor,
  boundedJson,
  requireOrigin,
} from "@/lib/email-marketing/workbench/auth";
import { marketingMailConfig } from "@/lib/marketing-report-email";
import {
  BUILT_IN_EMAIL_TEMPLATES,
  isVendorManagedEmailTemplate,
} from "@/lib/email-marketing/built-in-templates";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HEADERS = { "Cache-Control": "private, no-store" };

function parseEmailList(raw: unknown): string[] {
  if (typeof raw !== "string") return [];
  if (/[\r\n]/.test(raw)) return [];
  return [
    ...new Set(
      raw
        .split(/[,;]/)
        .map((s) => s.trim().toLowerCase())
        .filter((s) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s)),
    ),
  ];
}

async function resolveTemplateById(
  templateId: string,
): Promise<{ name: string; subject: string; htmlContent: string } | null> {
  const builtIn = BUILT_IN_EMAIL_TEMPLATES.find((t) => t.id === templateId);
  if (builtIn) {
    return {
      name: builtIn.name,
      subject: builtIn.subject,
      htmlContent: builtIn.htmlContent,
    };
  }

  try {
    const pool = await getPool();
    const [rows] = await pool.query<any[]>(
      `SELECT t.name, v.subject, v.html_content
       FROM email_templates t
       INNER JOIN email_template_versions v
         ON v.template_id = t.id
       WHERE t.id = ?
       ORDER BY v.version DESC
       LIMIT 1`,
      [templateId],
    );
    const row = rows?.[0];
    if (!row || !row.html_content) return null;
    return {
      name: String(row.name || "Email Template"),
      subject: String(row.subject || "Kairali Email Template"),
      htmlContent: String(row.html_content),
    };
  } catch (err) {
    console.warn(
      "[api/email/templates/send-test] DB lookup error:",
      (err as Error)?.message,
    );
    return null;
  }
}

export async function POST(req: NextRequest) {
  if (!actor(req, true))
    return NextResponse.json(
      { error: "Administrator access required" },
      { status: 403, headers: HEADERS },
    );
  try {
    requireOrigin(req);
  } catch {
    return NextResponse.json(
      { error: "Invalid request origin" },
      { status: 403, headers: HEADERS },
    );
  }
  if (process.env.EMAIL_MARKETING_SEND_ENABLED !== "true")
    return NextResponse.json(
      { error: "Email delivery is paused. No test email was sent." },
      { status: 423, headers: HEADERS },
    );
  try {
    const body = (await boundedJson(req)) as any;
    const templateId =
      typeof body?.templateId === "string" ? body.templateId.trim() : "";
    const toList = parseEmailList(body?.to);
    const ccList = parseEmailList(body?.cc).filter(
      (email) => !toList.includes(email),
    );

    if (!templateId) {
      return NextResponse.json(
        { success: false, error: "Template ID is required." },
        { status: 400, headers: HEADERS },
      );
    }
    if (toList.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error: "Please enter at least one valid recipient email address.",
        },
        { status: 400, headers: HEADERS },
      );
    }
    if (toList.length + ccList.length > 10) {
      return NextResponse.json(
        {
          success: false,
          error: "Maximum 10 recipients allowed for a test email.",
        },
        { status: 400, headers: HEADERS },
      );
    }

    const template = await resolveTemplateById(templateId);
    if (!template) {
      return NextResponse.json(
        { success: false, error: "Email template not found." },
        { status: 404, headers: HEADERS },
      );
    }

    if (
      isVendorManagedEmailTemplate({
        id: templateId,
        htmlContent: template.htmlContent,
      })
    )
      return NextResponse.json(
        {
          error:
            "Use this template in its original provider; vendor-managed footer fields cannot be sent through CRM SMTP.",
        },
        { status: 409, headers: HEADERS },
      );
    const customSubject =
      typeof body?.subject === "string" &&
      !/[\r\n]/.test(body.subject) &&
      body.subject.trim()
        ? body.subject.trim().slice(0, 240)
        : `[TEST] ${template.subject}`;

    const smtp = marketingMailConfig();
    if (!smtp.configured) {
      return NextResponse.json(
        {
          success: false,
          error: "SMTP email credentials are not configured on this server.",
        },
        { status: 503, headers: HEADERS },
      );
    }

    const transport = nodemailer.createTransport({
      host: smtp.host,
      port: smtp.port,
      secure: smtp.port === 465,
      auth: { user: smtp.user!, pass: smtp.pass! },
      connectionTimeout: 15000,
      socketTimeout: 30000,
      disableFileAccess: true,
      disableUrlAccess: true,
    });

    try {
      const fromAddress =
        process.env.SMTP_FROM || `"Kairali Ayurvedic Products" <${smtp.user}>`;
      const info = await transport.sendMail({
        from: fromAddress,
        replyTo: "support@kairaliproducts.com",
        to: toList.join(", "),
        cc: ccList.join(", ") || undefined,
        subject: customSubject.startsWith("[TEST]")
          ? customSubject
          : `[TEST] ${customSubject}`,
        html: template.htmlContent,
        text: `${customSubject}\n\nPlease open this email in an HTML-capable email client to view the full template.`,
        disableFileAccess: true,
        disableUrlAccess: true,
      });
      return NextResponse.json(
        {
          success:
            (info.rejected?.length || 0) === 0 &&
            (info.accepted?.length || 0) > 0,
          messageId: info.messageId || null,
          from: fromAddress,
          sentTo: toList,
          cc: ccList,
          accepted: info.accepted?.length || 0,
          rejected: info.rejected?.length || 0,
        },
        { headers: HEADERS },
      );
    } finally {
      transport.close();
    }
  } catch (err: any) {
    console.error("[api/email/templates/send-test] Error:", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to send test email." },
      { status: 500, headers: HEADERS },
    );
  }
}
