import { protectExportResources } from "@/lib/email-marketing/workbench/export-resources";
import { cleanHtml } from "@/lib/email-marketing/workbench/quality";
import {
  actor,
  boundedJson,
  headers,
  requireOrigin,
} from "@/lib/email-marketing/workbench/auth";
import { NextRequest, NextResponse } from "next/server";
const getPool = async () => (await import("@/lib/db")).getPool();

import { BUILT_IN_EMAIL_TEMPLATES } from "@/lib/email-marketing/built-in-templates";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function launchChromium() {
  const pw = await import("playwright-core");
  const chromium = pw.chromium;

  const isServerless = !!(
    process.env.VERCEL ||
    process.env.AWS_LAMBDA_FUNCTION_NAME ||
    process.env.AWS_EXECUTION_ENV
  );

  if (isServerless) {
    const sparticuz = await import("@sparticuz/chromium");
    const executablePath = await sparticuz.default.executablePath();
    return chromium.launch({
      args: sparticuz.default.args,
      executablePath,
      headless: true,
      timeout: 50000,
    });
  }

  const candidates: (() => Promise<any>)[] = [
    () =>
      chromium.launch({ headless: true, channel: "chrome", timeout: 25000 }),
    () =>
      chromium.launch({ headless: true, channel: "msedge", timeout: 25000 }),
    () =>
      chromium.launch({
        headless: true,
        executablePath:
          "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        timeout: 25000,
      }),
  ];
  let lastErr: unknown;
  for (const attempt of candidates) {
    try {
      return await attempt();
    } catch (e) {
      lastErr = e;
    }
  }
  throw (
    lastErr ?? new Error("No Chromium browser available for JPG rendering.")
  );
}

async function resolveTemplateHtml(
  templateId: string,
): Promise<{ fileName: string; htmlContent: string } | null> {
  const builtIn = BUILT_IN_EMAIL_TEMPLATES.find((t) => t.id === templateId);
  if (builtIn) {
    return {
      fileName: builtIn.fileName.replace(/\.html?$/i, "") + ".jpg",
      htmlContent: builtIn.htmlContent,
    };
  }

  try {
    const pool = await getPool();
    const [rows] = await pool.query<any[]>(
      `SELECT t.name, v.html_content
       FROM email_templates t
       INNER JOIN email_template_versions v ON v.template_id = t.id
       WHERE t.id = ?
       ORDER BY v.version DESC
       LIMIT 1`,
      [templateId],
    );
    const row = rows?.[0];
    if (!row || !row.html_content) return null;
    const slug = String(row.name || "email-template")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60);
    return {
      fileName: `${slug || "email-template"}.jpg`,
      htmlContent: String(row.html_content),
    };
  } catch (err) {
    console.warn(
      "[api/email/templates/export-jpg] DB lookup error:",
      (err as Error)?.message,
    );
    return null;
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
    const body = (await boundedJson(req)) as any;
    const templateId =
      typeof body?.templateId === "string" ? body.templateId.trim() : "";
    if (!templateId) {
      return NextResponse.json(
        { success: false, error: "Template ID is required" },
        { status: 400 },
      );
    }

    const template = await resolveTemplateHtml(templateId);
    if (!template) {
      return NextResponse.json(
        { success: false, error: "Template not found" },
        { status: 404 },
      );
    }

    const browser = await launchChromium();
    try {
      const context = await browser.newContext({
        viewport: { width: 740, height: 1000 },
        deviceScaleFactor: 1.5,
        javaScriptEnabled: false,
        serviceWorkers: "block",
      });
      await protectExportResources(context);
      const page = await context.newPage();
      await page.emulateMedia({ media: "screen" });
      await page.setContent(cleanHtml(template.htmlContent), {
        waitUntil: "networkidle",
        timeout: 35000,
      });
      await page.evaluate(() => document.fonts?.ready).catch(() => {});

      const jpgBuffer = await page.screenshot({
        type: "jpeg",
        quality: 88,
        fullPage: true,
        timeout: 35000,
      });

      return new NextResponse(new Uint8Array(jpgBuffer), {
        status: 200,
        headers: {
          "Content-Type": "image/jpeg",
          "Content-Length": String(jpgBuffer.length),
          "Content-Disposition": `attachment; filename="${template.fileName}"`,
          "Cache-Control": "private, no-store",
        },
      });
    } finally {
      await browser.close();
    }
  } catch (err: any) {
    if (err instanceof Error && err.message === "Invalid request origin")
      return NextResponse.json(
        { error: "Invalid request origin" },
        { status: 403, headers },
      );
    console.error("[api/email/templates/export-jpg] Error:", err);
    return NextResponse.json(
      {
        success: false,
        error: "Email Marketing request failed. Please retry.",
      },
      { status: 500 },
    );
  }
}
