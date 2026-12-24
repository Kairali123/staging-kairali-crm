import { google } from "googleapis";
import { OAuth2Client } from "google-auth-library";
import { simpleParser } from "mailparser";
import { decrypt, encrypt, appOrigin } from "../../trigger-monitor/security";
import { settings, mutate, saveNew } from "./store";
import { newCampaign, cleanHtml, plainText } from "./quality";
import { type Campaign, type HistoryRow, type Settings } from "./model";
import { publicFetch } from "./network";

export const googleScopes = [
  "openid",
  "email",
  "https://www.googleapis.com/auth/gmail.readonly",
];
export function oauth() {
  const id =
      process.env.EMAIL_MARKETING_GOOGLE_CLIENT_ID ||
      process.env.GOOGLE_CLIENT_ID,
    secret =
      process.env.EMAIL_MARKETING_GOOGLE_CLIENT_SECRET ||
      process.env.GOOGLE_CLIENT_SECRET;
  if (!id || !secret) throw Error("Configure Google OAuth client credentials");
  return new OAuth2Client(
    id,
    secret,
    appOrigin() + "/api/email/workbench/google/callback",
  );
}
async function googleAuth() {
  const s = await settings();
  if (!s.intake.refreshToken)
    throw Error("Connect the company Google mailbox in Connections");
  const client = oauth();
  client.setCredentials({ refresh_token: decrypt(s.intake.refreshToken) });
  return client;
}
export async function finishGoogle(code: string, verifier: string) {
  const client = oauth();
  const { tokens } = await client.getToken({ code, codeVerifier: verifier });
  if (!tokens.id_token) throw Error("Google identity missing");
  const ticket = await client.verifyIdToken({
    idToken: tokens.id_token,
    audience:
      process.env.EMAIL_MARKETING_GOOGLE_CLIENT_ID ||
      process.env.GOOGLE_CLIENT_ID,
  });
  const p = ticket.getPayload();
  if (!p?.email_verified || !p.email)
    throw Error("Verified Google account required");
  const allowed = (
    process.env.EMAIL_MARKETING_GOOGLE_ACCOUNTS || "sysadmin@kairali.com"
  )
    .split(",")
    .map((x) => x.trim().toLowerCase());
  if (!allowed.includes(p.email.toLowerCase()))
    throw Error("Connect an allowed company mailbox");
  if (!tokens.scope?.includes("gmail.readonly"))
    throw Error("Gmail read permission is required");
  await mutate<Settings, void>("settings:main", await settings(), (s) => {
    if (tokens.refresh_token)
      s.intake.refreshToken = encrypt(tokens.refresh_token);
    if (!s.intake.refreshToken)
      throw Error("Offline consent required; reconnect Google");
    s.intake.gmailEmail = p.email;
    s.intake.lastError = undefined;
  });
}
export async function importUrl(url: string) {
  const r = await publicFetch(url);
  if (
    r.status < 200 ||
    r.status >= 300 ||
    !r.type.toLowerCase().includes("text/html")
  )
    throw Error("URL must return an accessible HTML email page");
  return cleanHtml(r.body);
}
export interface EmailAsset {
  name: string;
  mime: string;
  content: string;
  cid?: string;
}
export function envelopeFields(value: string) {
  const subject = value
    .match(/(?:^|\n)Subject\s*:?\s*\n?([^\n]+)/i)?.[1]
    ?.trim();
  const preheader = value
    .match(/(?:^|\n)(?:Preview|Preheader)\s*:?\s*\n?([^\n]+)/i)?.[1]
    ?.trim();
  return { subject, preheader };
}
export function prepareEmail(input: {
  subject: string;
  html?: string;
  text?: string;
  attachments: EmailAsset[];
}) {
  const htmlFiles = input.attachments.filter((a) => /\.html?$/i.test(a.name));
  if (htmlFiles.length > 1)
    throw Error(
      "Multiple HTML attachments found. Upload the intended final HTML file to avoid choosing the wrong revision.",
    );
  const picked = htmlFiles[0];
  const html = picked
    ? Buffer.from(picked.content, "base64").toString("utf8")
    : input.html;
  if (!html)
    throw Error(
      "No HTML newsletter found. Upload the newsletter image separately to create an image edition.",
    );
  if (Buffer.byteLength(html) > 500000) throw Error("HTML exceeds 500 KB");
  const envelope = input.attachments.find((a) =>
    /envelope.*\.txt$/i.test(a.name),
  );
  const fields: ReturnType<typeof envelopeFields> = envelope
    ? envelopeFields(Buffer.from(envelope.content, "base64").toString("utf8"))
    : { subject: undefined, preheader: undefined };
  const title = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  const textFile = picked
    ? input.attachments.find(
        (a) =>
          a.name.toLowerCase() ===
          picked.name.replace(/\.html?$/i, ".txt").toLowerCase(),
      )
    : undefined;
  const assets = input.attachments
    .filter((a) => a.cid && /^image\/(png|jpeg|gif|webp)$/.test(a.mime))
    .map((a) => ({ ...a, cid: a.cid! }));
  if (
    assets.length > 10 ||
    assets.reduce((n, a) => n + Buffer.from(a.content, "base64").length, 0) >
      2_000_000
  )
    throw Error("Inline images exceed the 2 MB limit");
  return {
    subject: (
      fields.subject ||
      (title ? plainText(title) : input.subject) ||
      "Imported newsletter"
    ).slice(0, 240),
    preheader: fields.preheader?.slice(0, 200) || "",
    html: cleanHtml(html),
    text: textFile
      ? Buffer.from(textFile.content, "base64").toString("utf8")
      : picked
        ? plainText(html)
        : input.text || plainText(html),
    assets,
  };
}
export async function importEml(content: string) {
  const parsed = await simpleParser(Buffer.from(content, "base64"), {
    skipImageLinks: true,
    skipTextToHtml: true,
  });
  return prepareEmail({
    subject: parsed.subject || "",
    html: parsed.html || undefined,
    text: parsed.text,
    attachments: parsed.attachments.map((a) => ({
      name: a.filename || "attachment",
      mime: a.contentType,
      cid: a.cid,
      content: a.content.toString("base64"),
    })),
  });
}
type Part = {
  mimeType?: string;
  filename?: string;
  body?: { data?: string; attachmentId?: string; size?: number };
  parts?: Part[];
  headers?: { name?: string; value?: string }[];
};
function flatten(p: Part): Part[] {
  return [p, ...(p.parts || []).flatMap(flatten)];
}
export async function inboxCandidates() {
  const s = await settings(),
    auth = await googleAuth();
  const gmail = google.gmail({ version: "v1", auth });
  const from = s.intake.senders.map((x) => "from:" + x).join(" ");
  const q = `label:"${s.intake.label.replace(/["\\]/g, "")}" {${from}} newer_than:90d`;
  const r = await gmail.users.messages.list({
    userId: "me",
    q,
    maxResults: 25,
  });
  const rows = [];
  for (const item of r.data.messages || []) {
    if (!item.id) continue;
    const m = await gmail.users.messages.get({
      userId: "me",
      id: item.id,
      format: "metadata",
      metadataHeaders: ["Subject", "From", "Date"],
    });
    const h = m.data.payload?.headers || [];
    rows.push({
      id: item.id,
      subject:
        h.find((x) => x.name?.toLowerCase() === "subject")?.value ||
        "(no subject)",
      from: h.find((x) => x.name?.toLowerCase() === "from")?.value || "",
      date: h.find((x) => x.name?.toLowerCase() === "date")?.value || "",
      imported: s.intake.seen.includes(item.id),
    });
  }
  return rows;
}
export async function importMessage(
  id: string,
  by: string,
): Promise<Campaign | null> {
  if (!/^[a-f\d]{10,32}$/i.test(id))
    throw Error("Select an email from the connected intake list");
  const s = await settings();
  if (s.intake.seen.includes(id)) return null;
  const auth = await googleAuth(),
    gmail = google.gmail({ version: "v1", auth });
  const { data: m } = await gmail.users.messages.get({
    userId: "me",
    id,
    format: "full",
  });
  const p = m.payload as Part;
  const from =
    p.headers?.find((x) => x.name?.toLowerCase() === "from")?.value || "";
  const address = (from.match(/<([^>]+)>/)?.[1] || from).toLowerCase().trim();
  if (!s.intake.senders.includes(address))
    throw Error("Sender is not in the intake allowlist");
  const label = await gmail.users.labels.list({ userId: "me" });
  const labelId = label.data.labels?.find((x) => x.name === s.intake.label)?.id;
  if (!labelId || !m.labelIds?.includes(labelId))
    throw Error("Apply the configured intake label to this email first");
  const parts = flatten(p);
  const readPart = async (part: Part) => {
    if ((part.body?.size || 0) > 2_000_000)
      throw Error("Email part exceeds 2 MB");
    let value = part.body?.data;
    if (!value && part.body?.attachmentId) {
      const r = await gmail.users.messages.attachments.get({
        userId: "me",
        messageId: id,
        id: part.body.attachmentId,
      });
      value = r.data.data || undefined;
    }
    return value ? Buffer.from(value, "base64url") : Buffer.alloc(0);
  };
  const files: EmailAsset[] = [];
  for (const part of parts
    .filter((x) => x.filename || x.mimeType?.startsWith("image/"))
    .slice(0, 15)) {
    if (
      !/\.(html?|txt)$/i.test(part.filename || "") &&
      !part.mimeType?.startsWith("image/")
    )
      continue;
    const cid = part.headers
      ?.find((x) => x.name?.toLowerCase() === "content-id")
      ?.value?.replace(/[<>]/g, "");
    files.push({
      name: part.filename || "inline-image",
      mime: part.mimeType || "application/octet-stream",
      cid,
      content: (await readPart(part)).toString("base64"),
    });
  }
  const body = parts.find((x) => x.mimeType === "text/html" && !x.filename);
  const prepared = prepareEmail({
    subject:
      p.headers?.find((x) => x.name?.toLowerCase() === "subject")?.value || "",
    html: body ? (await readPart(body)).toString("utf8") : undefined,
    attachments: files,
  });
  const { subject, html } = prepared;
  // Stable source ID makes repeated cron scans and parallel manual imports idempotent.
  const c = newCampaign(
    {
      name: subject.slice(0, 120),
      subject: subject.slice(0, 240),
      html,
      source: {
        kind: "gmail",
        reference: `https://mail.google.com/mail/u/?authuser=${encodeURIComponent(s.intake.gmailEmail || "")}#all/${id}`,
      },
    },
    s,
    by,
  );
  c.id = "gmail-" + id;
  c.text = prepared.text;
  c.preheader = prepared.preheader;
  c.assets = prepared.assets;
  await saveNew(c);
  await mutate<Settings, void>("settings:main", s, (x) => {
    if (!x.intake.seen.includes(id)) x.intake.seen.push(id);
    x.intake.seen = x.intake.seen.slice(-5000);
  });
  return c;
}
