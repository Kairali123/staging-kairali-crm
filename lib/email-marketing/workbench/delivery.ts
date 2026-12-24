import nodemailer from "nodemailer";
import { createHmac, timingSafeEqual } from "node:crypto";
import { marketingMailConfig } from "../../marketing-report-email";
import { appOrigin } from "../../trigger-monitor/security";
import { attributes } from "./quality";
import type { Campaign, Job, Provider } from "./model";

function signingKey() {
  const key =
    process.env.EMAIL_MARKETING_SIGNING_KEY || process.env.NEXTAUTH_SECRET;
  if (!key || key.length < 32)
    throw Error("Email tracking signing key is not configured");
  return key;
}
export function sign(value: string) {
  return createHmac("sha256", signingKey())
    .update("email-workbench:" + value)
    .digest("hex");
}
export function validSignature(value: string, sig: string) {
  try {
    const a = Buffer.from(sign(value)),
      b = Buffer.from(sig);
    return a.length === b.length && timingSafeEqual(a, b);
  } catch {
    return false;
  }
}
export function publicUrl(job: Job, action: string, extra = "") {
  const token = Buffer.from(job.id).toString("base64url");
  const data = [job.id, action, extra].join("|");
  return `${appOrigin()}/api/email/workbench/public/${action}?j=${token}&s=${sign(data)}${extra ? "&u=" + encodeURIComponent(extra) : ""}`;
}
export function render(c: Campaign, j: Job) {
  const unsubscribe = publicUrl(j, "unsubscribe"),
    preferences = publicUrl(j, "preferences");
  let html = c.html
    .replaceAll("{{UNSUBSCRIBE_URL}}", unsubscribe)
    .replaceAll("{{PREFERENCES_URL}}", preferences)
    .replaceAll("{{NAME}}", "Reader");
  // Track the known link index, never an arbitrary user-supplied redirect URL.
  const links = attributes(c.html, "a", "href");
  links.forEach((u, index) => {
    if (/^https:\/\//i.test(u))
      html = html
        .split(`href="${u.replace(/&/g, "&amp;")}"`)
        .join(`href="${publicUrl(j, "click", String(index))}"`)
        .split(`href="${u}"`)
        .join(`href="${publicUrl(j, "click", String(index))}"`);
  });
  if (c.preheader) {
    const escaped = c.preheader.replace(
      /[&<>"']/g,
      (ch) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[ch]!,
    );
    const preview = `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">${escaped}</div>`;
    html = /<body\b[^>]*>/i.test(html)
      ? html.replace(/(<body\b[^>]*>)/i, "$1" + preview)
      : preview + html;
  }
  html += `<img src="${publicUrl(j, "open")}" width="1" height="1" alt="" style="display:block;width:1px;height:1px" />`;
  let text = c.text
    .replaceAll("{{UNSUBSCRIBE_URL}}", unsubscribe)
    .replaceAll("{{PREFERENCES_URL}}", preferences)
    .replaceAll("{{NAME}}", "Reader");
  if (!text.includes(unsubscribe))
    text += `\n\nEmail preferences: ${preferences}\nUnsubscribe: ${unsubscribe}`;
  return { html, text, unsubscribe };
}
export function connectionState(provider: Provider) {
  if (provider === "smtp") {
    const c = marketingMailConfig();
    return {
      configured: c.configured,
      detail: c.configured
        ? "SMTP credentials available"
        : "SMTP credentials missing",
    };
  }
  const configured =
    !!process.env[
      provider === "brevo"
        ? "EMAIL_MARKETING_BREVO_API_KEY"
        : "EMAIL_MARKETING_SENDGRID_API_KEY"
    ];
  return {
    configured,
    detail: configured ? "API credential available" : "API credential missing",
  };
}
export async function verifyProvider(provider: Provider) {
  if (!connectionState(provider).configured)
    throw Error("Configure the sending connection first");
  if (provider === "smtp") {
    const c = marketingMailConfig();
    const t = nodemailer.createTransport({
      host: c.host,
      port: c.port,
      secure: c.port === 465,
      auth: { user: c.user!, pass: c.pass! },
      connectionTimeout: 12000,
      socketTimeout: 12000,
    });
    try {
      return await t.verify();
    } finally {
      t.close();
    }
  }
  const brevo = provider === "brevo";
  const r = await fetch(
    brevo
      ? "https://api.brevo.com/v3/account"
      : "https://api.sendgrid.com/v3/scopes",
    {
      headers: brevo
        ? { "api-key": process.env.EMAIL_MARKETING_BREVO_API_KEY! }
        : {
            Authorization: `Bearer ${process.env.EMAIL_MARKETING_SENDGRID_API_KEY}`,
          },
      signal: AbortSignal.timeout(12000),
    },
  );
  if (!r.ok) throw Error("Provider refused the connection check");
  return true;
}
export async function send(
  c: Campaign,
  j: Job,
): Promise<{
  state: "accepted" | "rejected" | "uncertain";
  messageId?: string;
}> {
  if (process.env.EMAIL_MARKETING_SEND_ENABLED !== "true")
    throw Error(
      "Delivery is disabled until the connection and release are approved",
    );
  if (
    j.mode === "test" &&
    ![
      ...(
        process.env.EMAIL_MARKETING_TEST_RECIPIENTS || "sysadmin@kairali.com"
      ).split(","),
    ]
      .map((x) => x.trim().toLowerCase())
      .includes(j.email)
  )
    throw Error("Recipient is outside the private test allowlist");
  const { html, text, unsubscribe } = render(c, j);
  const subject = j.mode === "test" ? `[TEST] ${c.subject}` : c.subject;
  const headers = {
    "List-Unsubscribe": `<${unsubscribe}>`,
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    "X-Campaign-ID": c.id,
    "X-Job-ID": j.id,
  };
  try {
    if (c.provider === "smtp") {
      const p = marketingMailConfig();
      const t = nodemailer.createTransport({
        host: p.host,
        port: p.port,
        secure: p.port === 465,
        auth: { user: p.user!, pass: p.pass! },
        connectionTimeout: 15000,
        socketTimeout: 30000,
        disableFileAccess: true,
        disableUrlAccess: true,
      });
      try {
        const r = await t.sendMail({
          from: { address: c.from, name: c.fromName },
          replyTo: c.replyTo,
          to: j.email,
          subject,
          html,
          text,
          headers,
          messageId: `<${j.id}@${c.from.split("@")[1]}>`,
          attachments: c.assets?.map((a) => ({
            filename: a.name,
            content: Buffer.from(a.content, "base64"),
            contentType: a.mime,
            cid: a.cid,
          })),
          disableFileAccess: true,
          disableUrlAccess: true,
        });
        return {
          state: r.accepted?.length ? "accepted" : "rejected",
          messageId: r.messageId,
        };
      } finally {
        t.close();
      }
    }
    const brevo = c.provider === "brevo";
    if (brevo && c.assets?.length)
      throw Error("Use SMTP or SendGrid for attached inline images");
    const payload = brevo
      ? {
          sender: { email: c.from, name: c.fromName },
          to: [{ email: j.email }],
          replyTo: { email: c.replyTo },
          subject,
          htmlContent: html,
          textContent: text,
          headers: {
            ...headers,
            "X-Mailin-custom": JSON.stringify({
              campaignId: c.id,
              jobId: j.id,
            }),
          },
          tags: [c.id, j.id],
        }
      : {
          personalizations: [
            {
              to: [{ email: j.email }],
              custom_args: { campaign_id: c.id, job_id: j.id },
            },
          ],
          from: { email: c.from, name: c.fromName },
          reply_to: { email: c.replyTo },
          subject,
          content: [
            { type: "text/plain", value: text },
            { type: "text/html", value: html },
          ],
          headers,
          tracking_settings: {
            click_tracking: { enable: false },
            open_tracking: { enable: false },
          },
          attachments: c.assets?.map((a) => ({
            content: a.content,
            type: a.mime,
            filename: a.name,
            disposition: "inline",
            content_id: a.cid,
          })),
        };
    const r = await fetch(
      brevo
        ? "https://api.brevo.com/v3/smtp/email"
        : "https://api.sendgrid.com/v3/mail/send",
      {
        method: "POST",
        headers: brevo
          ? {
              "api-key": process.env.EMAIL_MARKETING_BREVO_API_KEY!,
              "Content-Type": "application/json",
            }
          : {
              Authorization: `Bearer ${process.env.EMAIL_MARKETING_SENDGRID_API_KEY}`,
              "Content-Type": "application/json",
            },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(30000),
      },
    );
    if (!r.ok) return { state: r.status >= 500 ? "uncertain" : "rejected" };
    const body = brevo ? await r.json() : {};
    return {
      state: "accepted",
      messageId: brevo
        ? body.messageId
        : r.headers.get("x-message-id") || undefined,
    };
  } catch {
    return { state: "uncertain" };
  } // A timeout may occur after provider acceptance. Never automatically retry it.
}
