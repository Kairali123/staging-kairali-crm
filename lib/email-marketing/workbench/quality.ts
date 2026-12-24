import sanitizeHtml from "sanitize-html";
import { createHash, randomUUID } from "node:crypto";
import type { Campaign, Check, Contact, Settings } from "./model";

export const emailValid = (s: string) =>
  /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(s) &&
  !/[\r\n]/.test(s) &&
  s.length <= 254;
export function cleanHtml(input: string) {
  input = input.replace(
    /<style\b([^>]*)>([\s\S]*?)<\/style\s*>/gi,
    (_all, attrs, css) =>
      /@import|url\s*\(|expression\s*\(|\\/i.test(css)
        ? ""
        : `<style${attrs}>${css}</style>`,
  );
  return sanitizeHtml(input, {
    allowedTags: [
      "html",
      "head",
      "title",
      "meta",
      "style",
      "body",
      "table",
      "thead",
      "tbody",
      "tfoot",
      "tr",
      "td",
      "th",
      "div",
      "span",
      "p",
      "a",
      "img",
      "h1",
      "h2",
      "h3",
      "h4",
      "h5",
      "h6",
      "ul",
      "ol",
      "li",
      "br",
      "hr",
      "strong",
      "b",
      "em",
      "i",
      "u",
      "small",
      "center",
      "blockquote",
      "sup",
      "sub",
    ],
    allowedAttributes: {
      "*": [
        "class",
        "style",
        "id",
        "role",
        "aria-label",
        "aria-hidden",
        "align",
        "valign",
        "width",
        "height",
        "bgcolor",
        "dir",
        "lang",
      ],
      a: ["href", "title", "target"],
      img: ["src", "alt", "width", "height", "title"],
      table: [
        "cellpadding",
        "cellspacing",
        "border",
        "role",
        "width",
        "align",
        "style",
      ],
      meta: ["name", "content", "charset"],
    },
    allowedSchemes: ["https", "http", "mailto", "tel", "cid"],
    allowProtocolRelative: false,
    allowedStyles: {
      "*": {
        color: [/^#[\da-f]{3,8}$/i, /^rgba?\([\d,. %]+\)$/i, /^[a-z]+$/i],
        "background-color": [
          /^#[\da-f]{3,8}$/i,
          /^rgba?\([\d,. %]+\)$/i,
          /^[a-z]+$/i,
        ],
        "font-family": [/^[\w\s,"'-]+$/],
        font: [/^[\w\s,"'./%+-]+$/],
        "font-size": [/^[\d.]+(px|em|rem|%)$/],
        "font-weight": [/^[\w]+$/],
        "font-style": [/^[\w]+$/],
        "line-height": [/^[\d.]+(px|em|rem|%)?$/],
        "text-align": [/^(left|right|center|justify)$/],
        "text-decoration": [/^[\w -]+$/],
        "text-transform": [/^(none|uppercase|lowercase|capitalize)$/],
        "letter-spacing": [/^-?[\d.]+(px|em)$/],
        width: [/^[\d.]+(px|%|em)$/],
        "max-width": [/^[\d.]+(px|%|em)$/],
        "max-height": [/^[\d.]+(px|%|em)?$/],
        overflow: [/^(hidden|visible|auto)$/],
        "mso-hide": [/^all$/],
        height: [/^[\d.]+(px|%|em)$/, /^auto$/],
        display: [/^(block|inline|inline-block|none|table|table-cell)$/],
        padding: [/^[\d. px%em]+$/],
        margin: [/^[\d. px%ema uto-]+$/],
        border: [/^[\w.#() ,%-]+$/],
        "border-top": [/^[\w.#() ,%-]+$/],
        "border-bottom": [/^[\w.#() ,%-]+$/],
        "border-left": [/^[\w.#() ,%-]+$/],
        "border-right": [/^[\w.#() ,%-]+$/],
        "border-collapse": [/^(collapse|separate)$/],
        "border-radius": [/^[\d. px%]+$/],
        "vertical-align": [/^(top|middle|bottom)$/],
        "padding-top": [/^[\d.]+(px|em|%)$/],
        "padding-bottom": [/^[\d.]+(px|em|%)$/],
        "padding-left": [/^[\d.]+(px|em|%)$/],
        "padding-right": [/^[\d.]+(px|em|%)$/],
      },
    },
    // Email media queries remain; scripts, event handlers, embeds and forms are removed.
    allowVulnerableTags: true,
  });
}
export function plainText(html: string) {
  const { convert } = require("html-to-text") as {
    convert: (html: string, options: unknown) => string;
  };
  return convert(cleanHtml(html), {
    wordwrap: 88,
    selectors: [
      { selector: "img", format: "skip" },
      { selector: "a", options: { hideLinkHrefIfSameAsText: true } },
    ],
  }).trim();
}
export function attributes(html: string, tag: string, attr: string): string[] {
  const values: string[] = [];
  sanitizeHtml(html, {
    allowedTags: false,
    allowedAttributes: false,
    allowVulnerableTags: true,
    transformTags: {
      [tag]: (name, a) => {
        if (a[attr]) values.push(a[attr]);
        return { tagName: name, attribs: a };
      },
    },
  });
  return [...new Set(values)];
}
export function articleLinks(html: string) {
  return attributes(html, "a", "href").filter(
    (x) =>
      /^https:\/\//i.test(x) && !x.includes("/api/email/workbench/public/"),
  );
}
export function digest(c: Campaign) {
  return createHash("sha256")
    .update(
      JSON.stringify([
        c.version,
        c.subject,
        c.preheader,
        c.html,
        c.text,
        c.from,
        c.fromName,
        c.replyTo,
        c.postalAddress,
        c.provider,
        c.mode,
        c.testRecipient,
        c.audienceSource,
        c.audienceVersion,
        c.attestations,
      ]),
    )
    .digest("hex");
}
export function inspect(c: Campaign): Check[] {
  const list: Check[] = [];
  const add = (
    key: string,
    label: string,
    level: Check["level"],
    detail: string,
  ) => list.push({ key, label, level, detail });
  add(
    "subject",
    "Subject & preview",
    c.subject.trim() && !/[\r\n]/.test(c.subject) ? "pass" : "block",
    c.subject
      ? `${c.subject.length} characters; ${c.preheader ? "preview text set" : "add preview text for inbox display"}`
      : "Subject required",
  );
  add(
    "html",
    "Safe HTML",
    c.html.trim().length > 20 &&
      !/<(?:script|iframe|form|object|embed)\b|\son[a-z]+\s*=|javascript\s*:/i.test(
        c.html,
      )
      ? "pass"
      : "block",
    "Active content must be removed before testing",
  );
  add(
    "text",
    "Plain text",
    c.text.trim().length > 20 ? "pass" : "block",
    "Plain-text version is included with the HTML",
  );
  add(
    "placeholders",
    "Final content",
    /Add accessible text and story links here|\bLorem ipsum\b/i.test(c.html)
      ? "block"
      : "pass",
    "Replace draft instructions and placeholder copy",
  );
  add(
    "audience",
    "Audience import",
    c.audienceImporting ? "block" : "pass",
    c.audienceImporting
      ? "Finish the current audience import"
      : "Audience import is complete",
  );
  add(
    "size",
    "Email size",
    Buffer.byteLength(c.html, "utf8") < 100000 ? "pass" : "warning",
    `${Math.round(Buffer.byteLength(c.html, "utf8") / 1024)} KB HTML; large emails may be clipped`,
  );
  const merges = [...c.html.matchAll(/\{\{\s*([^}]+)\s*\}\}/g)].map((x) =>
    x[1].trim(),
  );
  add(
    "merges",
    "Personalization fields",
    merges.some(
      (x) => !["UNSUBSCRIBE_URL", "PREFERENCES_URL", "NAME"].includes(x),
    )
      ? "block"
      : "pass",
    merges.length
      ? `Server resolves: ${[...new Set(merges)].join(", ")}`
      : "No merge fields",
  );
  add(
    "unsubscribe",
    "Unsubscribe & preferences",
    c.html.includes("{{UNSUBSCRIBE_URL}}") &&
      c.html.includes("{{PREFERENCES_URL}}")
      ? "pass"
      : "block",
    "Both links use recipient-specific system URLs; one-click header added on audience sends",
  );
  add(
    "address",
    "Postal address",
    c.postalAddress.trim().length > 12 &&
      plainText(c.html)
        .replace(/\s+/g, " ")
        .includes(c.postalAddress.replace(/\s+/g, " ").trim())
      ? "pass"
      : "block",
    "The configured postal address must be printed in the message",
  );
  const images = attributes(c.html, "img", "src");
  let missingAlt = false;
  sanitizeHtml(c.html, {
    allowedTags: false,
    allowVulnerableTags: true,
    transformTags: {
      img: (tagName, a) => {
        if (!a.alt?.trim()) missingAlt = true;
        return { tagName, attribs: a };
      },
    },
  });
  add(
    "images",
    "Images & accessibility",
    images.some(
      (x) =>
        !/^https:\/\//i.test(x) && !c.assets?.some((a) => "cid:" + a.cid === x),
    )
      ? "block"
      : missingAlt
        ? "warning"
        : "pass",
    `${images.length} image(s); ${missingAlt ? "add descriptive alt text" : "alt text checked"}. HTTPS or attached inline images required.`,
  );
  const links = articleLinks(c.html);
  add(
    "links",
    "Live destination checks",
    links.length &&
      links.every((u) =>
        c.linkResults.some(
          (r) =>
            r.url === u &&
            r.ok &&
            Date.parse(r.checkedAt) > Date.now() - 7 * 86400000,
        ),
      )
      ? "pass"
      : "block",
    `${links.length} unique HTTPS destination(s); check results expire after 7 days`,
  );
  const unsafe = attributes(c.html, "a", "href").filter(
    (u) =>
      !/^https:\/\/|^mailto:|^tel:|^\{\{(UNSUBSCRIBE_URL|PREFERENCES_URL)\}\}$/i.test(
        u,
      ),
  );
  add(
    "urls",
    "Link safety",
    unsafe.length ? "block" : "pass",
    unsafe.length
      ? `${unsafe.length} unsupported or insecure link(s)`
      : "HTTPS and approved merge fields only",
  );
  add(
    "sender",
    "Sender details",
    emailValid(c.from) && emailValid(c.replyTo) ? "pass" : "block",
    "A verified From address and a working Reply-To are required",
  );
  for (const [key, label] of Object.entries({
    desktop: "Desktop preview reviewed",
    mobile: "Phone preview reviewed",
    content: "Content & all links approved",
    imageRights: "Image permission recorded",
    senderAuth: "SPF/DKIM/DMARC verified",
  }))
    add(
      key,
      label,
      c.attestations[key as keyof Campaign["attestations"]] ? "pass" : "block",
      c.attestations[key as keyof Campaign["attestations"]]
        ? "Human review recorded for this version"
        : "Record this review before approval",
    );
  return list;
}
export function ready(c: Campaign) {
  const checks = inspect(c);
  return !checks.some((x) => x.level === "block");
}
export function approvalReady(c: Campaign) {
  return (
    ready(c) &&
    c.tests.some(
      (t) => t.version === c.version && t.state === "accepted" && t.confirmedAt,
    )
  );
}
export function editCampaign(
  c: Campaign,
  patch: Partial<Campaign>,
  by: string,
) {
  if (c.status === "sending" || c.status === "sent")
    throw Error("Duplicate this issue to make a new edition");
  Object.assign(c, patch);
  c.version++;
  c.revision++;
  c.updatedAt = new Date().toISOString();
  c.approval = undefined;
  c.scheduledAt = undefined;
  c.status = "draft";
  c.linkResults = [];
  c.attestations = {
    desktop: false,
    mobile: false,
    content: false,
    imageRights: false,
    senderAuth: false,
  };
  c.audit.push({
    at: c.updatedAt,
    by,
    action: `Saved version ${c.version}; previous approval and schedule invalidated`,
  });
  c.checks = inspect(c);
}
export function newCampaign(
  input: Pick<Campaign, "name" | "subject" | "html" | "source">,
  settings: Settings,
  by: string,
): Campaign {
  const now = new Date().toISOString();
  const c: Campaign = {
    ...input,
    id: randomUUID(),
    revision: 1,
    version: 1,
    brand: "Kairali",
    preheader: "",
    html: cleanHtml(input.html),
    text: plainText(input.html),
    status: "draft",
    createdAt: now,
    updatedAt: now,
    ...settings.sender,
    checks: [],
    linkResults: [],
    attestations: {
      desktop: false,
      mobile: false,
      content: false,
      imageRights: false,
      senderAuth: false,
    },
    tests: [],
    mode: "test",
    testRecipient: "sysadmin@kairali.com",
    audienceSource: "",
    audienceVersion: 0,
    audit: [{ at: now, by, action: "Imported template; review required" }],
  };
  c.checks = inspect(c);
  return c;
}
export function eligible(contacts: Contact[], suppressed: Set<string>) {
  const seen = new Set<string>();
  const excluded = { invalid: 0, duplicate: 0, noConsent: 0, suppressed: 0 };
  const kept: Contact[] = [];
  for (const x of contacts) {
    const email = x.email.trim().toLowerCase();
    if (!emailValid(email)) {
      excluded.invalid++;
      continue;
    }
    if (seen.has(email)) {
      excluded.duplicate++;
      continue;
    }
    seen.add(email);
    if (suppressed.has(email) || x.suppressed) {
      excluded.suppressed++;
      continue;
    }
    if (!x.consent || !x.consentAt || !x.source) {
      excluded.noConsent++;
      continue;
    }
    kept.push({ ...x, email });
  }
  return { contacts: kept, excluded };
}
export function cadenceSlots(
  days: number[],
  time: string,
  months: number,
  now = new Date(),
) {
  if (
    days.length !== 2 ||
    new Set(days).size !== 2 ||
    days.some((x) => !Number.isInteger(x) || x < 1 || x > 28) ||
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)
  )
    throw Error("Choose two different days (1–28) and a valid IST time");
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(now);
  const y = Number(parts.find((x) => x.type === "year")?.value),
    m = Number(parts.find((x) => x.type === "month")?.value);
  const result: string[] = [];
  for (let i = 0; i < months; i++) {
    const base = new Date(Date.UTC(y, m - 1 + i, 1));
    for (const day of [...days].sort((a, b) => a - b)) {
      const at = new Date(
        `${base.toISOString().slice(0, 7)}-${String(day).padStart(2, "0")}T${time}:00+05:30`,
      );
      if (at > now) result.push(at.toISOString());
    }
  }
  return result;
}
