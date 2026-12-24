import { deliveryLimits, reserveCapacity } from "./capacity";
import { createHash, randomUUID } from "node:crypto";
import * as db from "./store";
import {
  approvalReady,
  cadenceSlots,
  digest,
  eligible,
  newCampaign,
} from "./quality";
import { send, connectionState } from "./delivery";
import { inboxCandidates, importMessage } from "./imports";
import type { Campaign, Job, Settings } from "./model";
export function makeJob(
  c: Campaign,
  email: string,
  mode: "test" | "audience",
  key = "",
): Job {
  const now = new Date().toISOString();
  return {
    id: createHash("sha256")
      .update([c.id, c.version, c.audienceVersion, email, mode, key].join("|"))
      .digest("hex"),
    campaignId: c.id,
    email,
    state: "queued",
    token: randomUUID(),
    mode,
    version: c.version,
    createdAt: now,
    updatedAt: now,
  };
}
export async function populate(c: Campaign) {
  if (!c.approval || c.approval.digest !== digest(c) || !approvalReady(c))
    throw Error("Current version is not approved and verified");
  const list =
    c.mode === "test"
      ? [c.testRecipient]
      : eligible(
          await db.contacts(c.id, c.audienceVersion),
          await db.suppressions(),
        ).contacts.map((x) => x.email);
  if (!list.length) throw Error("No eligible recipients");
  if (!connectionState(c.provider).configured)
    throw Error("Sending connection is not configured");
  await db.enqueue(list.map((email) => makeJob(c, email, c.mode)));
  await db.change(c.id, c.revision, (x) => {
    if (x.status !== "scheduled" && x.status !== "sending")
      throw Error("Campaign is no longer scheduled");
    x.status = "sending";
    x.audit.push({
      at: new Date().toISOString(),
      by: "scheduler",
      action: `Queued ${list.length} ${c.mode} recipient(s)`,
    });
  });
}
export async function cadence() {
  const s = await db.settings();
  if (!s.cadence.active) return 0;
  const dates = cadenceSlots(
    s.cadence.days,
    s.cadence.time,
    s.cadence.monthsAhead,
  );
  let made = 0;
  for (const at of dates) {
    const id = "slot-" + at.replace(/[^0-9]/g, "").slice(0, 12);
    if (await db.campaign(id)) continue;
    const c = newCampaign(
      {
        name:
          new Intl.DateTimeFormat("en-IN", {
            timeZone: "Asia/Kolkata",
            month: "long",
            year: "numeric",
            day: "numeric",
          }).format(new Date(at)) + " · Newsletter",
        subject: "",
        html: "",
        source: { kind: "monthly-slot", reference: at },
      },
      s,
      "cadence",
    );
    c.id = id;
    c.plannedAt = at;
    c.status = "draft";
    await db.saveNew(c);
    made++;
  }
  return made;
}
export async function run() {
  const started = Date.now(),
    result = {
      imported: 0,
      slots: 0,
      accepted: 0,
      rejected: 0,
      uncertain: 0,
      held: 0,
    };
  let s = await db.settings();
  if (s.intake.active && s.intake.refreshToken) {
    try {
      const rows = await inboxCandidates();
      for (const r of rows.filter((x) => !x.imported).slice(0, 3)) {
        if (await importMessage(r.id, "inbox automation")) result.imported++;
      }
      await db.mutate<Settings, void>("settings:main", s, (x) => {
        x.intake.lastScan = new Date().toISOString();
        x.intake.lastError = undefined;
      });
    } catch {
      await db.mutate<Settings, void>("settings:main", s, (x) => {
        x.intake.lastError =
          "Inbox scan failed; reconnect Google or verify the intake label and sender list";
      });
    }
  }
  result.slots = await cadence();
  // Timed-out in-flight jobs are held for reconciliation, never sent again automatically.
  for (const j of await db.staleProcessing()) {
    j.state = "uncertain";
    j.updatedAt = new Date().toISOString();
    await db.finish(j);
  }
  if (process.env.EMAIL_MARKETING_SEND_ENABLED === "true") {
    for (const c of (await db.campaigns()).filter(
      (c) =>
        c.status === "scheduled" &&
        !!c.scheduledAt &&
        Date.parse(c.scheduledAt) <= Date.now(),
    )) {
      try {
        await populate(c);
      } catch {
        result.held++;
      }
    }
    const limits = deliveryLimits();
    let issued = 0,
      capacityHeld = false;
    const consume = async () => {
      while (
        issued < limits.batch &&
        !capacityHeld &&
        Date.now() - started < 210000
      ) {
        issued++;
        const j = await db.claim();
        if (!j) return;
        const c = await db.campaign(j.campaignId);
        const valid =
          c &&
          j.version === c.version &&
          (j.mode === "test" ||
            (c.status === "sending" &&
              !!c.approval &&
              c.approval.digest === digest(c) &&
              approvalReady(c)));
        if (
          !valid ||
          !c ||
          c.status === "paused" ||
          (await db.isSuppressed(j.email))
        ) {
          j.state = "suppressed";
          await db.finish(j);
          continue;
        }
        if (j.mode === "audience" && !(await reserveCapacity(j, c.provider))) {
          j.state = "queued";
          await db.finish(j);
          capacityHeld = true;
          result.held++;
          return;
        }
        try {
          const r = await send(c, j);
          j.state = r.state;
          j.messageId = r.messageId;
          result[r.state]++;
        } catch {
          j.state = "rejected";
          result.rejected++;
        }
        j.updatedAt = new Date().toISOString();
        await db.finish(j);
        if (j.mode === "test")
          await db.change(c.id, undefined, (x) => {
            x.tests.push({
              id: j.id,
              version: j.version,
              recipient: j.email,
              at: j.updatedAt,
              state: j.state as "accepted" | "rejected" | "uncertain",
              messageId: j.messageId,
            });
          });
      }
    };
    await Promise.all(
      Array.from({ length: process.env.DB_HOST ? limits.concurrency : 1 }, () =>
        consume(),
      ),
    );

    for (const c of (await db.campaigns()).filter(
      (c) => c.status === "sending",
    )) {
      const js = (await db.jobs(c.id)).filter(
        (j) => j.version === c.version && j.mode === c.mode,
      );
      if (
        js.length &&
        !js.some((j) => ["queued", "processing", "uncertain"].includes(j.state))
      )
        await db.change(c.id, undefined, (x) => {
          x.status = "sent";
          x.audit.push({
            at: new Date().toISOString(),
            by: "delivery worker",
            action:
              "Dispatch finished; delivery results are reported separately",
          });
        });
    }
  }
  await db.mutate<Settings, void>("settings:main", await db.settings(), (x) => {
    x.heartbeat = new Date().toISOString();
  });
  return result;
}
