import type { RowDataPacket } from "mysql2";
import { jobs, events } from "./store";
import { liveMetrics, clickReport, performanceSeries } from "./reporting";
// Aggregation happens in MySQL, so large audiences never turn into truncated client totals.
export async function report(
  id?: string,
  mode: "test" | "audience" = "audience",
) {
  if (!(process.env.DB_HOST && process.env.DB_NAME && process.env.DB_USER)) {
    const js = await jobs(id),
      es = await events(id);
    const ids = new Set(js.filter((x) => x.mode === mode).map((x) => x.id));
    return {
      metrics: liveMetrics(js, es, mode),
      clicks: clickReport(es.filter((e) => ids.has(e.jobId))),
      performance: performanceSeries(js, es, mode),
    };
  }
  const { getPool } = await import("../../db");
  const c = await (await getPool()).getConnection();
  const filter =
    "JSON_UNQUOTE(JSON_EXTRACT(j.payload,'$.mode'))=?" +
    (id ? " AND j.campaign_id=?" : "");
  const args = id ? [mode, id] : [mode];
  try {
    await c.beginTransaction();
    const [statuses] = await c.query<RowDataPacket[]>(
      `SELECT j.status,COUNT(*) n FROM em_jobs j WHERE ${filter} GROUP BY j.status`,
      args,
    );
    const [types] = await c.query<RowDataPacket[]>(
      `SELECT e.event_type,COUNT(DISTINCT e.job_id) n FROM em_events e JOIN em_jobs j ON j.id=e.job_id WHERE ${filter} GROUP BY e.event_type`,
      args,
    );
    const [links] = await c.query<RowDataPacket[]>(
      `SELECT JSON_UNQUOTE(JSON_EXTRACT(e.payload,'$.url')) COLLATE utf8mb4_bin url,COUNT(*) total,COUNT(DISTINCT e.job_id) unique_count FROM em_events e JOIN em_jobs j ON j.id=e.job_id WHERE ${filter} AND e.event_type='click' GROUP BY url`,
      args,
    );
    const [activity] = await c.query<RowDataPacket[]>(
      `SELECT LEFT(JSON_UNQUOTE(JSON_EXTRACT(j.payload,'$.updatedAt')),7) month,COUNT(*) sent FROM em_jobs j WHERE ${filter} AND j.status='accepted' GROUP BY month`,
      args,
    );
    const [deliveryActivity] = await c.query<RowDataPacket[]>(
      `SELECT LEFT(JSON_UNQUOTE(JSON_EXTRACT(e.payload,'$.at')),7) month,COUNT(DISTINCT e.job_id) delivered FROM em_events e JOIN em_jobs j ON j.id=e.job_id WHERE ${filter} AND e.event_type='delivered' GROUP BY month`,
      args,
    );
    const monthly = new Map<
      string,
      { month: string; sent: number; delivered: number }
    >();
    for (const r of activity)
      monthly.set(String(r.month), {
        month: String(r.month),
        sent: Number(r.sent),
        delivered: 0,
      });
    for (const r of deliveryActivity) {
      const old = monthly.get(String(r.month)) || {
        month: String(r.month),
        sent: 0,
        delivered: 0,
      };
      old.delivered = Number(r.delivered);
      monthly.set(old.month, old);
    }
    await c.commit();
    const status = (key: string) =>
        Number(statuses.find((x) => x.status === key)?.n || 0),
      event = (key: string) =>
        Number(types.find((x) => x.event_type === key)?.n || 0),
      delivered = event("delivered");
    return {
      performance: [...monthly.values()].sort((a, b) =>
        a.month.localeCompare(b.month),
      ),
      metrics: {
        queued: status("queued"),
        processing: status("processing"),
        accepted: status("accepted"),
        delivered,
        rejected: status("rejected"),
        uncertain: status("uncertain"),
        suppressed: status("suppressed"),
        opens: event("open"),
        clicks: event("click"),
        bounces: event("bounce"),
        complaints: event("complaint"),
        unsubscribed: event("unsubscribe"),
        openRate: delivered ? (event("open") / delivered) * 100 : 0,
        ctr: delivered ? (event("click") / delivered) * 100 : 0,
        deliveryKnown: delivered > 0,
      },
      clicks: links
        .map((x) => ({
          url: String(x.url),
          total: Number(x.total),
          unique: Number(x.unique_count),
        }))
        .sort((a, b) => b.unique - a.unique),
    };
  } catch (e) {
    await c.rollback();
    throw e;
  } finally {
    c.release();
  }
}
