import { mkdir, readFile, writeFile, rename, rmdir } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { RowDataPacket } from "mysql2";
import {
  defaults,
  type Campaign,
  type Contact,
  type Event,
  type HistoryRow,
  type Job,
  type Settings,
} from "./model";

const database = () =>
  Boolean(process.env.DB_HOST && process.env.DB_NAME && process.env.DB_USER);
const root = () => {
  if (process.env.VERCEL || process.env.NODE_ENV === "production")
    throw Error("Shared email workbench database is required");
  return (
    process.env.EMAIL_WORKBENCH_TEST_DIR ||
    path.join(process.cwd(), ".local/email-workbench")
  );
};
type Local = {
  docs: Record<string, unknown>;
  jobs: Job[];
  contacts: Record<string, Contact[]>;
  events: Event[];
  suppressed: string[];
};
const empty = (): Local => ({
  docs: {},
  jobs: [],
  contacts: {},
  events: [],
  suppressed: [],
});
async function localRead(): Promise<Local> {
  try {
    return JSON.parse(await readFile(path.join(root(), "state.json"), "utf8"));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return empty();
    throw e;
  }
}
async function localTx<T>(fn: (s: Local) => T): Promise<T> {
  const dir = root();
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const lock = path.join(dir, "lock");
  for (let attempt = 0; ; attempt++) {
    try {
      await mkdir(lock, { mode: 0o700 });
      break;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST" || attempt >= 80)
        throw e;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
  }
  try {
    const s = await localRead(),
      r = fn(s),
      temp = path.join(dir, randomUUID() + ".tmp");
    await writeFile(temp, JSON.stringify(s), { mode: 0o600 });
    await rename(temp, path.join(dir, "state.json"));
    return r;
  } finally {
    await rmdir(lock);
  }
}
async function pool() {
  const { getPool } = await import("../../db");
  return getPool();
}
export async function document<T>(key: string, fallback: T): Promise<T> {
  if (!database()) return ((await localRead()).docs[key] as T) ?? fallback;
  const [r] = await (
    await pool()
  ).query<RowDataPacket[]>("SELECT payload FROM em_documents WHERE id=?", [
    key,
  ]);
  return r[0]
    ? typeof r[0].payload === "string"
      ? JSON.parse(r[0].payload)
      : r[0].payload
    : fallback;
}
export async function mutate<T, R>(
  key: string,
  fallback: T,
  fn: (value: T) => R,
): Promise<R> {
  if (!database())
    return localTx((s) => {
      const v = (s.docs[key] as T) ?? structuredClone(fallback);
      const r = fn(v);
      s.docs[key] = v;
      return r;
    });
  const c = await (await pool()).getConnection();
  try {
    await c.beginTransaction();
    await c.execute(
      "INSERT IGNORE INTO em_documents (id,kind,payload) VALUES (?,?,?)",
      [key, key.split(":")[0], JSON.stringify(fallback)],
    );
    const [rows] = await c.query<RowDataPacket[]>(
      "SELECT payload FROM em_documents WHERE id=? FOR UPDATE",
      [key],
    );
    const v =
      typeof rows[0].payload === "string"
        ? JSON.parse(rows[0].payload)
        : rows[0].payload;
    const r = fn(v);
    await c.execute(
      "UPDATE em_documents SET payload=?,updated_at=UTC_TIMESTAMP(3) WHERE id=?",
      [JSON.stringify(v), key],
    );
    await c.commit();
    return r;
  } catch (e) {
    await c.rollback();
    throw e;
  } finally {
    c.release();
  }
}
export const settings = () => document<Settings>("settings:main", defaults());
export const campaign = (id: string) =>
  document<Campaign | null>("campaign:" + id, null);
export async function campaigns(): Promise<Campaign[]> {
  if (!database())
    return Object.entries((await localRead()).docs)
      .filter(([k]) => k.startsWith("campaign:"))
      .map(([, v]) => v as Campaign)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const [r] = await (
    await pool()
  ).query<RowDataPacket[]>(
    "SELECT payload FROM em_documents WHERE kind='campaign' ORDER BY updated_at DESC LIMIT 1000",
  );
  return r.map((x) =>
    typeof x.payload === "string" ? JSON.parse(x.payload) : x.payload,
  );
}
export async function saveNew(c: Campaign) {
  await mutate<Campaign, void>("campaign:" + c.id, c, () => {});
}
export async function change<T>(
  id: string,
  revision: number | undefined,
  fn: (c: Campaign) => T,
) {
  return mutate<Campaign | null, T>("campaign:" + id, null, (c) => {
    if (!c) throw Error("Campaign not found");
    if (revision !== undefined && c.revision !== revision)
      throw Error("This campaign changed. Refresh before saving.");
    const r = fn(c);
    c.revision++;
    c.updatedAt = new Date().toISOString();
    return r;
  });
}
export async function importContacts(
  id: string,
  version: number,
  rows: Contact[],
) {
  if (!database())
    return localTx((s) => {
      s.contacts[id + ":" + version] = rows;
    });
  const p = await pool();
  const c = await p.getConnection();
  try {
    await c.beginTransaction();
    for (let offset = 0; offset < rows.length; offset += 500) {
      const chunk = rows.slice(offset, offset + 500);
      if (chunk.length)
        await c.query(
          "INSERT IGNORE INTO em_contacts (campaign_id,audience_version,email,consent,consent_at,source) VALUES ?",
          [
            chunk.map((x) => [
              id,
              version,
              x.email.toLowerCase().trim(),
              x.consent ? 1 : 0,
              x.consentAt,
              x.source,
            ]),
          ],
        );
    }
    await c.commit();
  } catch (e) {
    await c.rollback();
    throw e;
  } finally {
    c.release();
  }
}
export async function contacts(
  id: string,
  version: number,
): Promise<Contact[]> {
  if (!database())
    return (await localRead()).contacts[id + ":" + version] || [];
  const [r] = await (
    await pool()
  ).query<RowDataPacket[]>(
    "SELECT email,consent,consent_at,source FROM em_contacts WHERE campaign_id=? AND audience_version=?",
    [id, version],
  );
  return r.map((x) => ({
    email: x.email,
    consent: !!x.consent,
    consentAt: x.consent_at,
    source: x.source,
  }));
}
export async function suppress(email: string, reason: string) {
  if (!database())
    return localTx((s) => {
      if (!s.suppressed.includes(email)) s.suppressed.push(email);
    });
  await (
    await pool()
  ).execute(
    "INSERT INTO em_suppressions (email,reason) VALUES (?,?) ON DUPLICATE KEY UPDATE reason=VALUES(reason)",
    [email.toLowerCase(), reason],
  );
}
export async function suppressions(): Promise<Set<string>> {
  if (!database()) return new Set((await localRead()).suppressed);
  const [r] = await (
    await pool()
  ).query<RowDataPacket[]>("SELECT email FROM em_suppressions");
  return new Set(r.map((x) => String(x.email)));
}
export async function isSuppressed(email: string) {
  if (!database()) return (await localRead()).suppressed.includes(email);
  const [rows] = await (
    await pool()
  ).query<RowDataPacket[]>(
    "SELECT email FROM em_suppressions WHERE email=? LIMIT 1",
    [email],
  );
  return rows.length > 0;
}
export async function staleProcessing(): Promise<Job[]> {
  if (!database())
    return (await localRead()).jobs.filter(
      (j) =>
        j.state === "processing" &&
        Date.parse(j.updatedAt) < Date.now() - 10 * 60000,
    );
  const [rows] = await (
    await pool()
  ).query<RowDataPacket[]>(
    "SELECT payload FROM em_jobs WHERE status='processing' AND updated_at < UTC_TIMESTAMP(3) - INTERVAL 10 MINUTE",
  );
  return rows.map((x) =>
    typeof x.payload === "string" ? JSON.parse(x.payload) : x.payload,
  );
}
export async function enqueue(rows: Job[]) {
  if (!database())
    return localTx((s) => {
      for (const r of rows)
        if (!s.jobs.some((j) => j.id === r.id)) s.jobs.push(r);
    });
  for (let offset = 0; offset < rows.length; offset += 500) {
    const chunk = rows.slice(offset, offset + 500);
    await (
      await pool()
    ).query(
      "INSERT IGNORE INTO em_jobs (id,campaign_id,email,status,payload) VALUES ?",
      [
        chunk.map((j) => [
          j.id,
          j.campaignId,
          j.email,
          j.state,
          JSON.stringify(j),
        ]),
      ],
    );
  }
}
export async function jobs(id?: string): Promise<Job[]> {
  if (!database())
    return (await localRead()).jobs.filter((j) => !id || j.campaignId === id);
  const [r] = await (
    await pool()
  ).query<RowDataPacket[]>(
    "SELECT payload FROM em_jobs" +
      (id ? " WHERE campaign_id=?" : "") +
      " ORDER BY updated_at DESC LIMIT 250000",
    id ? [id] : [],
  );
  return r.map((x) =>
    typeof x.payload === "string" ? JSON.parse(x.payload) : x.payload,
  );
}
export async function job(id: string): Promise<Job | null> {
  if (!database())
    return (await localRead()).jobs.find((j) => j.id === id) || null;
  const [r] = await (
    await pool()
  ).query<RowDataPacket[]>("SELECT payload FROM em_jobs WHERE id=?", [id]);
  return r[0]
    ? typeof r[0].payload === "string"
      ? JSON.parse(r[0].payload)
      : r[0].payload
    : null;
}
export async function claim(): Promise<Job | null> {
  if (!database())
    return localTx((s) => {
      const j = s.jobs.find((j) => j.state === "queued");
      if (!j) return null;
      j.state = "processing";
      j.updatedAt = new Date().toISOString();
      return structuredClone(j);
    });
  const c = await (await pool()).getConnection();
  try {
    await c.beginTransaction();
    const [r] = await c.query<RowDataPacket[]>(
      "SELECT id,payload FROM em_jobs WHERE status='queued' ORDER BY updated_at ASC LIMIT 1 FOR UPDATE SKIP LOCKED",
    );
    if (!r[0]) {
      await c.commit();
      return null;
    }
    const j: Job =
      typeof r[0].payload === "string"
        ? JSON.parse(r[0].payload)
        : r[0].payload;
    j.state = "processing";
    j.updatedAt = new Date().toISOString();
    await c.execute(
      "UPDATE em_jobs SET status='processing',payload=?,updated_at=UTC_TIMESTAMP(3) WHERE id=?",
      [JSON.stringify(j), j.id],
    );
    await c.commit();
    return j;
  } catch (e) {
    await c.rollback();
    throw e;
  } finally {
    c.release();
  }
}
export async function finish(j: Job) {
  if (!database())
    return localTx((s) => {
      const i = s.jobs.findIndex((x) => x.id === j.id);
      if (i < 0) throw Error("Job missing");
      s.jobs[i] = j;
    });
  await (
    await pool()
  ).execute(
    "UPDATE em_jobs SET status=?,message_id=?,payload=?,updated_at=UTC_TIMESTAMP(3) WHERE id=?",
    [j.state, j.messageId || null, JSON.stringify(j), j.id],
  );
}
export async function recordEvent(e: Event): Promise<boolean> {
  if (!database())
    return localTx((s) => {
      if (s.events.some((x) => x.id === e.id)) return false;
      s.events.push(e);
      return true;
    });
  const [r] = await (
    await pool()
  ).execute<import("mysql2").ResultSetHeader>(
    "INSERT IGNORE INTO em_events (id,campaign_id,job_id,event_type,payload) VALUES (?,?,?,?,?)",
    [e.id, e.campaignId, e.jobId, e.type, JSON.stringify(e)],
  );
  return r.affectedRows === 1;
}
export async function events(id?: string): Promise<Event[]> {
  if (!database())
    return (await localRead()).events.filter((x) => !id || x.campaignId === id);
  const [r] = await (
    await pool()
  ).query<RowDataPacket[]>(
    "SELECT payload FROM em_events" +
      (id ? " WHERE campaign_id=?" : "") +
      " ORDER BY created_at DESC LIMIT 250000",
    id ? [id] : [],
  );
  return r.map((x) =>
    typeof x.payload === "string" ? JSON.parse(x.payload) : x.payload,
  );
}
export async function jobForMessage(messageId: string): Promise<Job | null> {
  if (!messageId || messageId.length > 500) return null;
  if (!database())
    return (
      (await localRead()).jobs.find(
        (j) =>
          j.messageId &&
          (j.messageId === messageId ||
            messageId.startsWith(j.messageId + ".")),
      ) || null
    );
  const [rows] = await (
    await pool()
  ).query<RowDataPacket[]>(
    "SELECT payload FROM em_jobs WHERE message_id IN (?,?) LIMIT 1",
    [messageId, messageId.split(".")[0]],
  );
  return rows[0]
    ? typeof rows[0].payload === "string"
      ? JSON.parse(rows[0].payload)
      : rows[0].payload
    : null;
}
