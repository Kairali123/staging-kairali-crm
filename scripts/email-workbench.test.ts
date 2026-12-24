import test, { before } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import {
  defaults,
  type Campaign,
} from "../lib/email-marketing/workbench/model";
import {
  cleanHtml,
  plainText,
  attributes,
  newCampaign,
  inspect,
  digest,
  editCampaign,
  eligible,
  cadenceSlots,
  approvalReady,
} from "../lib/email-marketing/workbench/quality";
import { publicAddress } from "../lib/email-marketing/workbench/network";
import { parseCsv } from "../lib/email-marketing/workbench/csv";
import { demoReports } from "../lib/email-marketing/workbench/demo";
import {
  historyWarnings,
  liveMetrics,
  clickReport,
} from "../lib/email-marketing/workbench/reporting";
import {
  render,
  publicUrl,
  send,
} from "../lib/email-marketing/workbench/delivery";
import * as db from "../lib/email-marketing/workbench/store";
import { makeJob } from "../lib/email-marketing/workbench/runner";
import { GET, POST } from "../app/api/email/workbench/route";
import {
  GET as publicGET,
  POST as publicPOST,
} from "../app/api/email/workbench/public/[action]/route";
import { GET as cronGET } from "../app/api/cron/email-workbench/route";
import { createSessionCookieValue } from "../lib/session";
before(async () => {
  for (const key of Object.keys(process.env))
    if (/^(DB_|SMTP_|EMAIL_|GOOGLE_)/.test(key)) delete process.env[key];
  process.env.EMAIL_WORKBENCH_TEST_DIR = await mkdtemp(
    path.join(tmpdir(), "email-workbench-"),
  );
  process.env.NEXTAUTH_SECRET = "synthetic-test-key-only-000000000000000000";
  process.env.NEXT_PUBLIC_APP_URL = "https://mail.example.test";
  process.env.EMAIL_MARKETING_SEND_ENABLED = "false";
});
const html =
  '<html><head><style>@media(max-width:600px){.m{width:100%!important}}</style></head><body><h1>Newsletter</h1><p>Original editorial copy for the newsletter.</p><a href="https://example.org/story?utm_source=wa&amp;utm_campaign=jan">Read story</a><p>D-130, Mehrauli, New Delhi 110030, India</p><a href="{{PREFERENCES_URL}}">Preferences</a><a href="{{UNSUBSCRIBE_URL}}">Unsubscribe</a></body></html>';
function fixture() {
  const s = defaults();
  s.sender = {
    provider: "smtp",
    from: "sender@example.test",
    replyTo: "reply@example.test",
    fromName: "Kairali",
    postalAddress: "D-130, Mehrauli, New Delhi 110030, India",
  };
  const c = newCampaign(
    {
      name: "Synthetic QA edition",
      subject: "Newsletter QA",
      html,
      source: { kind: "test", reference: "synthetic" },
    },
    s,
    "test",
  );
  return c;
}
function reviewed() {
  const c = fixture();
  c.linkResults = [
    {
      url: "https://example.org/story?utm_source=wa&utm_campaign=jan",
      ok: true,
      status: 200,
      checkedAt: new Date().toISOString(),
    },
  ];
  c.attestations = {
    desktop: true,
    mobile: true,
    content: true,
    imageRights: true,
    senderAuth: true,
  };
  c.tests = [
    {
      id: "test-id",
      version: 1,
      recipient: "sysadmin@kairali.com",
      state: "accepted",
      at: new Date().toISOString(),
      confirmedAt: new Date().toISOString(),
    },
  ];
  return c;
}
function request(
  body: unknown,
  role = "super_admin",
  origin = "https://mail.example.test",
) {
  const cookie = createSessionCookieValue({
    id: "qa",
    email: "qa@example.invalid",
    role,
    permissions: role === "viewer" ? ["email_marketing.view"] : ["all"],
  });
  return new NextRequest("https://mail.example.test/api/email/workbench", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      cookie: "kairali_user=" + cookie,
      origin,
    },
    body: JSON.stringify(body),
  });
}
test("HTML sanitizer removes scripts, event handlers, forms and unsafe CSS while retaining media queries", () => {
  const cleaned = cleanHtml(
    html +
      '<script>alert(1)</script><img src="https://example.org/a.png" onerror="alert(1)"><a href="javascript:alert(1)">x</a><form>x</form><style>@import "https://evil.test";</style>',
  );
  assert.doesNotMatch(cleaned, /<script|onerror|javascript:|<form|@import/);
  assert.match(cleaned, /@media/);
  assert.match(cleaned, /utm_campaign=jan/);
});
test("original footer merge fields and unique article URL survive sanitizing", () => {
  const c = fixture();
  assert.ok(c.html.includes("{{UNSUBSCRIBE_URL}}"));
  assert.equal(attributes(c.html, "a", "href").length, 3);
  assert.match(c.text, /Original editorial copy/);
});
test("missing human checks block readiness; completed current-version review passes", () => {
  assert.ok(inspect(fixture()).filter((x) => x.level === "block").length >= 5);
  const c = reviewed();
  assert.deepEqual(
    inspect(c).filter((x) => x.level === "block"),
    [],
  );
  assert.equal(approvalReady(c), true);
});
test("stale live link checks expire and block approval", () => {
  const c = reviewed();
  c.linkResults[0].checkedAt = "2020-01-01T00:00:00Z";
  assert.equal(approvalReady(c), false);
});
test("content edit creates a new version and invalidates approval, schedule, attestations and receipt", () => {
  const c = reviewed();
  c.approval = { by: "qa", at: new Date().toISOString(), digest: digest(c) };
  c.scheduledAt = "2027-01-06T04:30:00Z";
  c.status = "scheduled";
  editCampaign(c, { subject: "Changed" }, "qa");
  assert.equal(c.version, 2);
  assert.equal(c.approval, undefined);
  assert.equal(c.scheduledAt, undefined);
  assert.equal(c.status, "draft");
  assert.equal(approvalReady(c), false);
});
test("approval digest binds sender, audience version and private-vs-audience mode", () => {
  const c = reviewed(),
    h = digest(c);
  c.from = "other@example.test";
  assert.notEqual(digest(c), h);
  const copy = reviewed(),
    a = digest(copy);
  copy.audienceVersion++;
  assert.notEqual(digest(copy), a);
  const b = digest(copy);
  copy.mode = "audience";
  assert.notEqual(digest(copy), b);
});
test("six consent lifecycle cases remain excluded after unsubscribe, replay and restore", () => {
  const base = {
      email: "fictional@example.invalid",
      consent: false,
      consentAt: "2026-12-24T00:00:00Z",
      source: "synthetic QA",
    },
    suppressed = new Set<string>();
  assert.equal(eligible([base], suppressed).contacts.length, 0);
  const confirmed = { ...base, consent: true };
  assert.equal(eligible([confirmed], suppressed).contacts.length, 1);
  assert.equal(eligible([confirmed, confirmed], suppressed).contacts.length, 1);
  suppressed.add(base.email);
  assert.equal(eligible([confirmed], suppressed).contacts.length, 0);
  assert.equal(eligible([confirmed, confirmed], suppressed).contacts.length, 0);
  assert.equal(
    eligible([{ ...confirmed, source: "restored backup" }], suppressed).contacts
      .length,
    0,
  );
});
test("consent import excludes invalid, duplicate, no-consent and suppressed addresses", () => {
  const row = {
    email: "one@example.invalid",
    consent: true,
    consentAt: "2026-01-01",
    source: "test",
  };
  const r = eligible(
    [
      row,
      { ...row, email: "ONE@example.invalid" },
      { ...row, email: "bad" },
      { ...row, email: "two@example.invalid", consent: false },
      { ...row, email: "three@example.invalid" },
    ],
    new Set(["three@example.invalid"]),
  );
  assert.equal(r.contacts.length, 1);
  assert.deepEqual(r.excluded, {
    invalid: 1,
    duplicate: 1,
    noConsent: 1,
    suppressed: 1,
  });
});
test("twice-monthly slots use IST deterministically and reject duplicate/invalid days", () => {
  const slots = cadenceSlots(
    [5, 20],
    "10:00",
    1,
    new Date("2027-01-01T00:00:00Z"),
  );
  assert.deepEqual(slots, [
    "2027-01-05T04:30:00.000Z",
    "2027-01-20T04:30:00.000Z",
  ]);
  assert.throws(() => cadenceSlots([5, 5], "10:00", 1));
  assert.throws(() => cadenceSlots([1, 29], "10:00", 1));
});
test("CSV parser preserves quoted commas, embedded newlines and escaped quotes", () => {
  assert.deepEqual(
    parseCsv('name,value\n"a,b","line1\nline2"\n"say ""hi""",2'),
    [
      ["name", "value"],
      ["a,b", "line1\nline2"],
      ['say "hi"', "2"],
    ],
  );
  assert.throws(() => parseCsv('a,"unclosed'));
});
test("demo reporting is labelled fictional and has internally consistent quantities", () => {
  const rows = demoReports();
  assert.equal(rows.length, 12);
  assert.ok(rows.every((r) => r.source.includes("DEMO")));
  assert.ok(
    rows.every((r) => r.recipients === r.delivered + r.failed + r.pending),
  );
  assert.ok(rows.every((r) => !r.sourceUrl && !r.templateUrl));
});
test("provider acceptance is separate from delivered, unique events and tests", () => {
  const c = fixture(),
    a = makeJob(c, "one@example.invalid", "audience"),
    t = makeJob(c, "sysadmin@kairali.com", "test");
  a.state = "accepted";
  t.state = "accepted";
  const metrics = liveMetrics(
    [a, t],
    [
      {
        id: "1",
        jobId: t.id,
        campaignId: c.id,
        type: "delivered",
        at: new Date().toISOString(),
      },
    ],
  );
  assert.equal(metrics.accepted, 1);
  assert.equal(metrics.delivered, 0);
  assert.equal(metrics.deliveryKnown, false);
  const clicks = clickReport([
    {
      id: "c1",
      jobId: a.id,
      campaignId: c.id,
      type: "click",
      url: "https://example.org",
      at: "now",
    },
    {
      id: "c2",
      jobId: a.id,
      campaignId: c.id,
      type: "click",
      url: "https://example.org",
      at: "now",
    },
  ]);
  assert.equal(clicks[0].unique, 1);
  assert.equal(clicks[0].total, 2);
});
test("private/public/reserved address boundaries are rejected without fetching", () => {
  for (const ip of [
    "127.0.0.1",
    "10.0.0.1",
    "192.168.1.1",
    "169.254.169.254",
    "172.16.1.1",
    "100.64.1.1",
    "::1",
    "::ffff:127.0.0.1",
    "fd00::1",
  ])
    assert.equal(publicAddress(ip), false, ip);
  assert.equal(publicAddress("8.8.8.8"), true);
});
test("job insertion is idempotent and claimed jobs are not reclaimed", async () => {
  const c = fixture(),
    j = makeJob(c, "fictional@example.invalid", "audience");
  await db.enqueue([j, j]);
  assert.equal((await db.jobs(c.id)).length, 1);
  assert.equal((await db.claim())?.id, j.id);
  assert.equal(await db.claim(), null);
});
test("rendering resolves both footer URLs, preserves UTMs behind tracking and includes plain-text unsubscribe", () => {
  const c = fixture();
  c.preheader = "Preview & safe <text>";
  const j = makeJob(c, "fictional@example.invalid", "audience");
  const r = render(c, j);
  assert.doesNotMatch(r.html, /\{\{/);
  assert.match(r.html, /Preview &amp; safe &lt;text&gt;/);
  assert.match(r.html, /public\/click/);
  assert.match(r.text, /Unsubscribe[^\n]*https:/);
  assert.match(r.html, /List-Unsubscribe|public\/unsubscribe/);
});
test("delivery remains blocked without explicit server enablement", async () => {
  const c = fixture();
  await assert.rejects(
    send(c, makeJob(c, "fictional@example.invalid", "audience")),
    /disabled/,
  );
});
test("API rejects anonymous requests, view-only writes and cross-origin writes", async () => {
  const no = new NextRequest("https://mail.example.test/api/email/workbench");
  assert.equal((await GET(no)).status, 403);
  assert.equal(
    (await POST(request({ action: "cadence" }, "viewer"))).status,
    403,
  );
  assert.equal(
    (
      await POST(
        request({ action: "cadence" }, "super_admin", "https://other.test"),
      )
    ).status,
    400,
  );
});
test("actual import/edit handler persists source, rejects stale edits and holds disabled tests", async () => {
  const r = await POST(
    request({
      action: "import",
      kind: "html",
      name: "API QA edition",
      subject: "API QA",
      content: html,
      reference: "synthetic.html",
    }),
  );
  assert.equal(r.status, 200);
  const { id } = await r.json();
  const c = (await db.campaign(id))!;
  assert.equal(c.source.reference, "synthetic.html");
  const bad = await POST(
    request({ action: "edit", id, revision: 0, patch: {} }),
  );
  assert.equal(bad.status, 400);
  const held = await POST(
    request({
      action: "test",
      id,
      revision: c.revision,
      reviewed: true,
      requestId: "6b9cf8df-8743-45b6-86fe-bab748f93cda",
    }),
  );
  assert.equal(held.status, 400);
  assert.match((await held.json()).error, /disabled/);
});
test("actual approval handler blocks missing evidence and permits only reviewed current receipt", async () => {
  const c = reviewed();
  await db.saveNew(c);
  let r = await POST(
    request({
      action: "approve",
      id: c.id,
      revision: c.revision,
      reviewed: false,
    }),
  );
  assert.equal(r.status, 400);
  r = await POST(
    request({
      action: "approve",
      id: c.id,
      revision: c.revision,
      reviewed: true,
    }),
  );
  assert.equal(r.status, 200);
  const after = (await db.campaign(c.id))!;
  assert.equal(after.status, "approved");
  assert.equal(after.approval?.digest, digest(after));
  r = await POST(
    request({
      action: "schedule",
      id: c.id,
      revision: after.revision,
      reviewed: true,
      scheduledAt: "2099-01-06T10:00:00+05:30",
    }),
  );
  assert.equal(r.status, 200);
  assert.equal(
    (await db.campaign(c.id))?.scheduledAt,
    "2099-01-06T04:30:00.000Z",
  );
});
test("actual unsubscribe GET never changes consent; POST suppresses once", async () => {
  const c = fixture();
  await db.saveNew(c);
  const j = makeJob(c, "unsubscribe-qa@example.invalid", "audience");
  await db.enqueue([j]);
  const url = publicUrl(j, "unsubscribe");
  assert.equal(
    (
      await publicGET(new NextRequest(url), {
        params: Promise.resolve({ action: "unsubscribe" }),
      })
    ).status,
    200,
  );
  assert.equal((await db.suppressions()).has(j.email), false);
  await publicPOST(new NextRequest(url, { method: "POST" }), {
    params: Promise.resolve({ action: "unsubscribe" }),
  });
  await publicPOST(new NextRequest(url, { method: "POST" }), {
    params: Promise.resolve({ action: "unsubscribe" }),
  });
  assert.equal((await db.suppressions()).has(j.email), true);
  assert.equal(
    (await db.events(c.id)).filter((e) => e.type === "unsubscribe").length,
    1,
  );
});
test("private test unsubscribe leaves the real marketing suppression list unchanged", async () => {
  const c = fixture();
  await db.saveNew(c);
  const j = makeJob(c, "sysadmin@kairali.com", "test");
  await db.enqueue([j]);
  await publicPOST(
    new NextRequest(publicUrl(j, "unsubscribe"), { method: "POST" }),
    { params: Promise.resolve({ action: "unsubscribe" }) },
  );
  assert.equal((await db.suppressions()).has(j.email), false);
});
test("tampered tracking links and unauthenticated cron are denied", async () => {
  const c = fixture(),
    j = makeJob(c, "fictional@example.invalid", "test");
  const url = publicUrl(j, "click", "0") + "&u=https://evil.test";
  const r = await publicGET(new NextRequest(url), {
    params: Promise.resolve({ action: "click" }),
  });
  assert.equal(r.status, 403);
  assert.equal(
    (
      await cronGET(
        new NextRequest("https://mail.example.test/api/cron/email-workbench"),
      )
    ).status,
    401,
  );
});

import {
  prepareEmail,
  envelopeFields,
} from "../lib/email-marketing/workbench/imports";
test("email attachment import selects the template, its text alternative and envelope subject", () => {
  const file = (name: string, text: string) => ({
    name,
    mime: "text/plain",
    content: Buffer.from(text).toString("base64"),
  });
  const r = prepareEmail({
    subject: "Instructions to IT",
    html: "<p>Please find attachments</p>",
    attachments: [
      file("review.html", html),
      file("review.txt", "Actual plain newsletter with all story URLs"),
      file(
        "envelope.txt",
        "Subject\nThe actual newsletter subject\n\nPreview\nActual preview text",
      ),
    ],
  });
  assert.equal(r.subject, "The actual newsletter subject");
  assert.equal(r.preheader, "Actual preview text");
  assert.equal(r.text, "Actual plain newsletter with all story URLs");
  assert.match(r.html, /Original editorial copy/);
});
test("multiple HTML email attachments are held instead of silently picking a revision", () => {
  assert.throws(
    () =>
      prepareEmail({
        subject: "QA",
        attachments: [
          {
            name: "a.html",
            mime: "text/html",
            content: Buffer.from(html).toString("base64"),
          },
          {
            name: "b.html",
            mime: "text/html",
            content: Buffer.from(html).toString("base64"),
          },
        ],
      }),
    /Multiple HTML/,
  );
});
test("generated plain text retains article URLs and safe font shorthand survives import", () => {
  const c = fixture();
  assert.match(
    c.text,
    /https:\/\/example.org\/story\?utm_source=wa&utm_campaign=jan/,
  );
  assert.match(
    cleanHtml(
      '<p style="font:normal 17px/27px Arial,sans-serif;border-top:1px solid #dddddd">Copy</p>',
    ),
    /font:normal 17px\/27px Arial,sans-serif/,
  );
});

import {
  reserveCapacity,
  deliveryLimits,
} from "../lib/email-marketing/workbench/capacity";
test("rolling provider quotas reserve once per job and hold excess recipients", async () => {
  process.env.EMAIL_MARKETING_DAILY_LIMIT = "2";
  process.env.EMAIL_MARKETING_HOURLY_LIMIT = "1";
  try {
    const c = fixture(),
      one = makeJob(c, "quota-one@example.invalid", "audience"),
      two = makeJob(c, "quota-two@example.invalid", "audience");
    assert.equal(await reserveCapacity(one, "brevo"), true);
    assert.equal(await reserveCapacity(one, "brevo"), true);
    assert.equal(await reserveCapacity(two, "brevo"), false);
  } finally {
    delete process.env.EMAIL_MARKETING_DAILY_LIMIT;
    delete process.env.EMAIL_MARKETING_HOURLY_LIMIT;
  }
});
test("audience dispatch cannot reserve capacity when account limits are unset", async () => {
  assert.equal(
    await reserveCapacity(
      makeJob(fixture(), "quota@example.invalid", "audience"),
      "sendgrid",
    ),
    false,
  );
});
test("parallel local queue claims never return the same recipient job twice", async () => {
  const c = fixture();
  await db.enqueue([
    makeJob(c, "parallel1@example.invalid", "audience"),
    makeJob(c, "parallel2@example.invalid", "audience"),
  ]);
  const claims = await Promise.all([db.claim(), db.claim()]);
  assert.ok(claims.every(Boolean));
  assert.notEqual(claims[0]?.id, claims[1]?.id);
});
test("Brevo acceptance, rejection and uncertain outcomes stay distinct without real sends", async () => {
  const original = globalThis.fetch;
  process.env.EMAIL_MARKETING_SEND_ENABLED = "true";
  process.env.EMAIL_MARKETING_BREVO_API_KEY = "synthetic-test-key";
  const c = fixture();
  c.provider = "brevo";
  const j = makeJob(c, "provider-qa@example.invalid", "audience");
  try {
    let envelope: any;
    globalThis.fetch = async (_url, init) => {
      envelope = JSON.parse(String(init?.body));
      return Response.json({ messageId: "synthetic-message" });
    };
    assert.equal((await send(c, j)).state, "accepted");
    assert.deepEqual(envelope.to, [{ email: j.email }]);
    assert.match(envelope.headers["List-Unsubscribe-Post"], /One-Click/);
    globalThis.fetch = async () => new Response("", { status: 400 });
    assert.equal((await send(c, j)).state, "rejected");
    globalThis.fetch = async () => {
      throw Error("simulated timeout");
    };
    assert.equal((await send(c, j)).state, "uncertain");
  } finally {
    globalThis.fetch = original;
    process.env.EMAIL_MARKETING_SEND_ENABLED = "false";
    delete process.env.EMAIL_MARKETING_BREVO_API_KEY;
  }
});

import { googleScopes } from "../lib/email-marketing/workbench/imports";
import { performanceSeries } from "../lib/email-marketing/workbench/reporting";
test("demo reference never connects a spreadsheet or enters live totals", async () => {
  assert.equal(
    googleScopes.some((scope) => scope.includes("spreadsheets")),
    false,
  );
  const base = request({});
  const req = new NextRequest("https://mail.example.test/api/email/workbench", {
    headers: { cookie: base.headers.get("cookie")! },
  });
  const r = await GET(req);
  assert.equal(r.status, 200);
  const data = await r.json();
  assert.equal(data.demo.length, 12);
  assert.equal(data.sheetUrl, undefined);
  assert.equal(data.settings.sheet, undefined);
  assert.ok(data.demo.every((row: any) => row.source.includes("DEMO")));
  assert.ok(data.metrics.accepted < data.demo[0].sent);
});
test("monthly performance derives actual accepted/delivered jobs and excludes tests", () => {
  const c = fixture(),
    j = makeJob(c, "month@example.invalid", "audience"),
    t = makeJob(c, "sysadmin@kairali.com", "test");
  j.state = "accepted";
  t.state = "accepted";
  j.updatedAt = "2026-12-24T00:00:00Z";
  const e = {
    id: "month-delivery",
    campaignId: c.id,
    jobId: j.id,
    type: "delivered" as const,
    at: "2026-12-24T01:00:00Z",
  };
  assert.deepEqual(performanceSeries([j, t], [e, { ...e, id: "duplicate" }]), [
    { month: "2026-12", sent: 1, delivered: 1 },
  ]);
});

test("uploaded report parser retains explicit zero and leaves missing/ambiguous metrics unknown", async () => {
  const { parseReportText } =
    await import("../lib/email-marketing/workbench/report-parser");
  const r = parseReportText(
    "Total sent: 1,200 40.0%\nDelivered: 1,080 90%\nQueue: 0\nClicks: 21\nOpens: 150\nOpens: 180",
  );
  assert.equal(r.counts.sent, 1200);
  assert.equal(r.percentages.sent, 40);
  assert.equal(r.counts.queue, 0);
  assert.equal(r.counts.spamComplaints, null);
  assert.equal(r.counts.opens, null);
  assert.equal(parseReportText("Opens: 4.5%").counts.opens, null);
  assert.equal(
    parseReportText("Sent: 100 Clicks: 7\n40% 7%").percentages.clicks,
    null,
  );
});
test("uploaded report persistence requires reviewed figures, avoids duplicates and keeps originals private", async () => {
  const { blankReportValues, latestReports } =
    await import("../lib/email-marketing/workbench/uploaded-report-model");
  const { saveUploadedReport, uploadedReports, uploadedReportFile } =
    await import("../lib/email-marketing/workbench/uploaded-reports");
  const { GET: fileGET } =
    await import("../app/api/email/workbench/report-file/route");
  const input = {
    campaignName: "Synthetic report fixture",
    campaignDate: "2026-12-20",
    snapshotAt: "2026-12-24T10:00:00.000Z",
    provider: "Test provider",
    counts: { ...blankReportValues(), sent: 1200, delivered: 1080, queue: 0 },
    percentages: { ...blankReportValues(), delivered: 90 },
    fileName: "fixture.pdf",
    mime: "application/pdf",
    content: Buffer.from("%PDF-1.7 synthetic-unit-test").toString("base64"),
    confirmed: true,
  };
  await assert.rejects(() =>
    saveUploadedReport({ ...input, confirmed: false }, "test"),
  );
  await assert.rejects(() =>
    saveUploadedReport({ ...input, campaignDate: "2026-02-31" }, "test"),
  );
  await assert.rejects(() =>
    saveUploadedReport({ ...input, mime: "image/png" }, "test"),
  );
  const row = await saveUploadedReport(input, "test");
  assert.equal(row.counts.queue, 0);
  assert.equal(row.counts.opens, null);
  assert.equal("content" in row, false);
  assert.equal((await uploadedReportFile(row.id))?.content, input.content);
  await assert.rejects(
    () => saveUploadedReport(input, "test"),
    /already saved/,
  );
  const second = await saveUploadedReport(
    {
      ...input,
      campaignKey: row.campaignKey,
      snapshotAt: "2026-12-25T10:00:00.000Z",
      content: Buffer.from("%PDF-1.7 newer-synthetic-fixture").toString(
        "base64",
      ),
      counts: { ...input.counts, delivered: 1100 },
    },
    "test",
  );
  assert.equal(
    latestReports(await uploadedReports()).filter(
      (x) => x.campaignKey === row.campaignKey,
    ).length,
    1,
  );
  assert.equal(latestReports([row, second])[0].counts.delivered, 1100);
  assert.equal(
    (
      await fileGET(
        new NextRequest(
          "https://mail.example.test/api/email/workbench/report-file?id=" +
            row.id,
        ),
      )
    ).status,
    403,
  );
  const base = request({});
  const downloaded = await fileGET(
    new NextRequest(
      "https://mail.example.test/api/email/workbench/report-file?id=" + row.id,
      { headers: { cookie: base.headers.get("cookie")! } },
    ),
  );
  assert.equal(downloaded.status, 200);
  assert.equal(
    downloaded.headers.get("content-disposition")?.startsWith("attachment"),
    true,
  );
  assert.equal(
    await downloaded.text(),
    Buffer.from(input.content, "base64").toString(),
  );
  assert.equal(
    (await POST(request({ ...input, action: "report-upload" }, "viewer")))
      .status,
    403,
  );
});
