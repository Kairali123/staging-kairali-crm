import type { RowDataPacket } from "mysql2";
import type { Job, Provider } from "./model";
import { mutate } from "./store";
export function deliveryLimits() {
  const number = (key: string, fallback: number, max: number) => {
    const value = Number(process.env[key] || fallback);
    return Number.isInteger(value) && value > 0 && value <= max ? value : 0;
  };
  return {
    batch: number("EMAIL_MARKETING_BATCH_SIZE", 500, 5000),
    concurrency: number("EMAIL_MARKETING_CONCURRENCY", 4, 8),
    daily: number("EMAIL_MARKETING_DAILY_LIMIT", 0, 1_000_000),
    hourly: number("EMAIL_MARKETING_HOURLY_LIMIT", 0, 100_000),
  };
}
// An attempt reserves capacity before provider I/O. Unknown outcomes still consume it.
// Rolling windows avoid assuming an ESP's account-specific midnight reset time.
export async function reserveCapacity(
  j: Job,
  provider: Provider,
): Promise<boolean> {
  const limits = deliveryLimits();
  if (!limits.daily || !limits.hourly) return false;
  if (!(process.env.DB_HOST && process.env.DB_NAME && process.env.DB_USER))
    return mutate<{ id: string; at: number }[], boolean>(
      "quota:" + provider,
      [],
      (rows) => {
        const now = Date.now();
        const kept = rows.filter((x) => x.at > now - 86400000);
        rows.splice(0, rows.length, ...kept);
        if (rows.some((x) => x.id === j.id)) return true;
        if (
          rows.length >= limits.daily ||
          rows.filter((x) => x.at > now - 3600000).length >= limits.hourly
        )
          return false;
        rows.push({ id: j.id, at: now });
        return true;
      },
    );
  const { getPool } = await import("../../db");
  const c = await (await getPool()).getConnection();
  try {
    await c.beginTransaction();
    await c.execute(
      "INSERT IGNORE INTO em_documents (id,kind,payload) VALUES (?,?,?)",
      ["quota-lock:" + provider, "quota", "{}"],
    );
    await c.query("SELECT id FROM em_documents WHERE id=? FOR UPDATE", [
      "quota-lock:" + provider,
    ]);
    const [found] = await c.query<RowDataPacket[]>(
      "SELECT job_id FROM em_attempts WHERE job_id=?",
      [j.id],
    );
    if (found.length) {
      await c.commit();
      return true;
    }
    const [rows] = await c.query<RowDataPacket[]>(
      "SELECT COUNT(*) daily, SUM(attempted_at > UTC_TIMESTAMP(3) - INTERVAL 1 HOUR) hourly FROM em_attempts WHERE provider=? AND attempted_at > UTC_TIMESTAMP(3) - INTERVAL 1 DAY",
      [provider],
    );
    if (
      Number(rows[0]?.daily || 0) >= limits.daily ||
      Number(rows[0]?.hourly || 0) >= limits.hourly
    ) {
      await c.commit();
      return false;
    }
    await c.execute(
      "INSERT INTO em_attempts (job_id,provider,attempted_at) VALUES (?,?,UTC_TIMESTAMP(3))",
      [j.id, provider],
    );
    await c.commit();
    return true;
  } catch (e) {
    await c.rollback();
    throw e;
  } finally {
    c.release();
  }
}
