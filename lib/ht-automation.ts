import type { Pool } from "mysql2/promise";
import { google } from "googleapis";
import { GET as getLeadLoss } from "@/app/api/lead-loss/route";

export const LEGACY_HT_SPREADSHEET_ID = "1BkCQF1awWZ-jOVkTioItn7Fp_-kmq1oSQiSSBDKy-JA";
export const LEGACY_HT_SHEET_NAME = "Form Responses 1";

export const TEAM_HT_SPREADSHEET_ID = "1Kx1lrsi53ddPedkeHWF2LRgzKPqH5GFwWuVXn_oaWGs";
export const TEAM_HT_SHEET_NAME = "TeamHelpTicketCreate";
export const TEAM_HT_SHEET_URL =
  "https://docs.google.com/spreadsheets/d/1Kx1lrsi53ddPedkeHWF2LRgzKPqH5GFwWuVXn_oaWGs/edit?gid=1215672364#gid=1215672364";

const LEAD_LOST_SEED_KEY = "seed_lead_lost_monitor_v1";

export interface AffectedLostSource {
  company: string;
  source: string;
  gap2: number;
  gap3: number;
  actualLost: number;
  leadSamples?: string[];
}

export interface DateActualLostSummary {
  date: string;
  totalActualLost: number;
  affectedSources: AffectedLostSource[];
  sourcesSummary: string;
  shortSources: string;
}

// ── IST Date / Time Helpers ───────────────────────────────────────────────────

export function istDateString(at: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(at);
}

export function istTimeString(at: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(at);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || "00";
  const hh = get("hour") === "24" ? "00" : get("hour");
  return `${hh}:${get("minute")}:${get("second")}`;
}

export function istDayName(at: Date = new Date()): string {
  const short = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Kolkata",
    weekday: "short",
  }).format(at);
  return short.toLowerCase().slice(0, 3);
}

/** Format `YYYY-MM-DD HH:mm:ss` in IST (matches TeamHelpTicketCreate Col A). */
export function istTimestampSql(at: Date = new Date()): string {
  return `${istDateString(at)} ${istTimeString(at)}`;
}

/** Format `M/D/YYYY HH:mm:ss` in IST (matches Form Responses 1 Col B). */
export function istTimestampUs(at: Date = new Date()): string {
  const [y, m, d] = istDateString(at).split("-");
  return `${Number(m)}/${Number(d)}/${y} ${istTimeString(at)}`;
}

export function subtractIstDays(baseDateStr: string, days: number): string {
  const d = new Date(`${baseDateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

export function buildLeadLostHtCreationId(lostDate: string): string {
  return `HT-LL-${lostDate.replace(/-/g, "")}`;
}

// ── Google Sheets Client ──────────────────────────────────────────────────────

export function getGoogleSheetsClient() {
  const jsonStr = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!jsonStr) {
    throw new Error("GOOGLE_SERVICE_ACCOUNT_JSON is missing in environment configuration");
  }
  const credentials = JSON.parse(jsonStr);
  const auth = new google.auth.GoogleAuth({
    credentials,
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
  });
  return google.sheets({ version: "v4", auth });
}

// ── Schema & Auto-Seed ────────────────────────────────────────────────────────

async function ensureColumn(
  pool: Pool,
  tableName: string,
  columnName: string,
  columnDef: string
) {
  const [cols]: any[] = await pool.query(
    `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [tableName, columnName]
  );
  if (!cols || cols.length === 0) {
    await pool.query(`ALTER TABLE \`${tableName}\` ADD COLUMN \`${columnName}\` ${columnDef}`);
  }
}

export async function ensureHtAutomationTables(pool: Pool): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS ht_automation_rules (
      id INT AUTO_INCREMENT PRIMARY KEY,
      rule_name VARCHAR(255) NOT NULL,
      is_active TINYINT(1) DEFAULT 1,
      source_page VARCHAR(100) NOT NULL,
      source_label VARCHAR(255) NOT NULL,
      doer_name VARCHAR(255) NOT NULL,
      doer_email VARCHAR(255) NOT NULL,
      trigger_type ENUM('daily_deadline','task_incomplete') NOT NULL DEFAULT 'daily_deadline',
      trigger_time TIME NOT NULL DEFAULT '18:05:00',
      trigger_days VARCHAR(50) DEFAULT 'mon,tue,wed,thu,fri,sat,sun',
      form_url VARCHAR(1000) NOT NULL,
      target_spreadsheet_id VARCHAR(255) DEFAULT '',
      target_sheet_name VARCHAR(255) DEFAULT '',
      form_creator_name VARCHAR(255) DEFAULT 'System Automation',
      form_creator_email VARCHAR(255) DEFAULT '',
      form_department VARCHAR(100) DEFAULT 'Admin',
      form_issue_text VARCHAR(1000) DEFAULT '',
      form_issue_level ENUM('LOW','MEDIUM','HIGH') DEFAULT 'MEDIUM',
      form_solution1 VARCHAR(1000) DEFAULT '',
      form_solution2 VARCHAR(1000) DEFAULT '',
      form_solution3 VARCHAR(1000) DEFAULT '',
      entry_creator_name VARCHAR(100) DEFAULT '',
      entry_creator_email VARCHAR(100) DEFAULT '',
      entry_department VARCHAR(100) DEFAULT '',
      entry_issue VARCHAR(100) DEFAULT '',
      entry_issue_level VARCHAR(100) DEFAULT '',
      entry_delegated_to VARCHAR(100) DEFAULT '',
      entry_delegated_email VARCHAR(100) DEFAULT '',
      entry_solution1 VARCHAR(100) DEFAULT '',
      entry_solution2 VARCHAR(100) DEFAULT '',
      entry_solution3 VARCHAR(100) DEFAULT '',
      cooldown_hours INT DEFAULT 20,
      created_at DATETIME DEFAULT NOW(),
      updated_at DATETIME DEFAULT NOW() ON UPDATE NOW()
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `);

  await ensureColumn(pool, "ht_automation_rules", "target_spreadsheet_id", "VARCHAR(255) DEFAULT ''");
  await ensureColumn(pool, "ht_automation_rules", "target_sheet_name", "VARCHAR(255) DEFAULT ''");

  await pool.query(`
    CREATE TABLE IF NOT EXISTS ht_automation_log (
      id INT AUTO_INCREMENT PRIMARY KEY,
      rule_id INT NOT NULL,
      rule_name VARCHAR(255),
      doer_name VARCHAR(255),
      doer_email VARCHAR(255),
      source_page VARCHAR(100),
      form_status ENUM('success','failed','skipped') DEFAULT 'success',
      form_response VARCHAR(500),
      error_message TEXT,
      triggered_at DATETIME DEFAULT NOW(),
      INDEX idx_rule_id (rule_id),
      INDEX idx_triggered_at (triggered_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS ht_lead_lost_tickets (
      id INT AUTO_INCREMENT PRIMARY KEY,
      rule_id INT NOT NULL,
      lost_date DATE NOT NULL,
      ht_creation_id VARCHAR(64) NOT NULL,
      actual_lost_count INT NOT NULL DEFAULT 0,
      sources_summary TEXT,
      sheet_spreadsheet_id VARCHAR(255) DEFAULT '',
      sheet_name VARCHAR(255) DEFAULT '',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uk_lost_date (lost_date)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS ht_automation_meta (
      meta_key VARCHAR(100) PRIMARY KEY,
      meta_value VARCHAR(500) DEFAULT '',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `);

  // Auto-seed the Lead Lost Monitor HT rule once so it appears under Settings -> Automation -> Helpdesk Triggers
  const [seeded]: any[] = await pool.query(
    "SELECT meta_key FROM ht_automation_meta WHERE meta_key = ? LIMIT 1",
    [LEAD_LOST_SEED_KEY]
  );
  if (!seeded || seeded.length === 0) {
    const [existing]: any[] = await pool.query(
      "SELECT id FROM ht_automation_rules WHERE source_page = 'lead-lost-monitor' LIMIT 1"
    );
    if (!existing || existing.length === 0) {
      await pool.query(
        `INSERT INTO ht_automation_rules (
          rule_name, is_active, source_page, source_label, doer_name, doer_email,
          trigger_type, trigger_time, trigger_days, form_url,
          target_spreadsheet_id, target_sheet_name,
          form_creator_name, form_creator_email, form_department,
          form_issue_text, form_issue_level,
          form_solution1, form_solution2, form_solution3,
          cooldown_hours
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          "Lead Lost Monitor — Daily Actual Lost HT",
          1,
          "lead-lost-monitor",
          "Lead Lost Monitor (Actual Lost)",
          "Sunaj Sahoo",
          "sysadmin@kairali.com",
          "daily_deadline",
          "18:30:00",
          "mon,tue,wed,thu,fri,sat,sun",
          TEAM_HT_SHEET_URL,
          TEAM_HT_SPREADSHEET_ID,
          TEAM_HT_SHEET_NAME,
          "System Automation",
          "sysadmin@kairali.com",
          "IT",
          "Lead Lost Alert ({date}): Total Actual Lost = {actual_lost_count}. Sources: {lost_sources}. Check Lead Lost Monitor and fix sync.",
          "HIGH",
          "Open Lead Lost Monitor for {date}, inspect Gap 2 (Medium to Buffer) and Gap 3 (Buffer to CRM) failed leads for {lost_sources}, and fix the sync/trigger.",
          "Check Google Sheet / API / Apps Script execution logs for the affected sources on {date}.",
          "Re-push missed Lead IDs into Buffer/CRM and verify Actual Lost count drops to 0.",
          20,
        ]
      );
    }
    await pool.query(
      "INSERT IGNORE INTO ht_automation_meta (meta_key, meta_value) VALUES (?, ?)",
      [LEAD_LOST_SEED_KEY, new Date().toISOString()]
    );
  }
}

// ── Lead Lost Summarizer ──────────────────────────────────────────────────────

export function aggregateActualLostByDate(
  rows: any[],
  opts?: { minDate?: string; maxDate?: string }
): DateActualLostSummary[] {
  const byDate = new Map<string, AffectedLostSource[]>();

  for (const row of rows) {
    const date = String(row?.date || "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    if (opts?.minDate && date < opts.minDate) continue;
    if (opts?.maxDate && date > opts.maxDate) continue;

    const gap2 = Number(row?.unexplainedMediumGap) || 0;
    const gap3 = Number(row?.masterCrmLost ?? row?.bufferToCrmGap) || 0;
    const actualLost = gap2 + gap3;
    if (actualLost <= 0) continue;

    const leadSamples = Array.isArray(row?.issues)
      ? row.issues
          .slice(0, 5)
          .map((item: any) => {
            const id = String(item?.id || "").trim();
            const phone = String(item?.phone || "").trim();
            if (id && phone && phone !== "—") return `${id} (${phone})`;
            return id || phone;
          })
          .filter(Boolean)
      : [];

    const list = byDate.get(date) || [];
    list.push({
      company: String(row?.company || "Unknown"),
      source: String(row?.source || "Unknown"),
      gap2,
      gap3,
      actualLost,
      leadSamples,
    });
    byDate.set(date, list);
  }

  return Array.from(byDate.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, affectedSources]) => {
      affectedSources.sort((a, b) => b.actualLost - a.actualLost || a.company.localeCompare(b.company));
      const totalActualLost = affectedSources.reduce((sum, s) => sum + s.actualLost, 0);
      const sourcesSummary = affectedSources
        .map((s) => {
          const base = `${s.company} - ${s.source}: ${s.actualLost} (Gap2: ${s.gap2}, Gap3: ${s.gap3})`;
          return s.leadSamples && s.leadSamples.length > 0
            ? `${base} [Leads: ${s.leadSamples.join(", ")}]`
            : base;
        })
        .join("; ");
      const shortSources = affectedSources
        .map((s) => `${s.company} - ${s.source} (${s.actualLost})`)
        .join(", ");
      return {
        date,
        totalActualLost,
        affectedSources,
        sourcesSummary,
        shortSources,
      };
    });
}

export async function loadActualLostByDate(
  lookbackDays = 2,
  targetDate?: string
): Promise<DateActualLostSummary[]> {
  const today = istDateString();
  const minDate = targetDate || subtractIstDays(today, Math.max(0, lookbackDays - 1));
  const maxDate = targetDate || today;
  const queryDays = targetDate
    ? Math.min(30, Math.max(3, Math.ceil((Date.now() - new Date(`${targetDate}T00:00:00Z`).getTime()) / 86400000) + 2))
    : Math.max(3, lookbackDays + 1);

  const res = await getLeadLoss(new Request(`http://internal/api/lead-loss?days=${queryDays}`));
  const payload = await res.json();
  if (!res.ok || !payload?.live || !Array.isArray(payload?.rows)) {
    throw new Error(payload?.diagnostic || "Failed to load live lead-loss reconciliation data");
  }

  return aggregateActualLostByDate(payload.rows, { minDate, maxDate });
}

// ── Template Rendering ────────────────────────────────────────────────────────

export function renderHtTemplate(template: string, vars: Record<string, string>): string {
  let out = template || "";
  for (const [k, v] of Object.entries(vars)) {
    out = out.replace(new RegExp(`\\{${k}\\}`, "g"), v);
  }
  return out;
}

// ── Google Sheet Append & Deduplication ───────────────────────────────────────

export async function sheetHasLeadLostTicket(
  sheets: any,
  spreadsheetId: string,
  sheetName: string,
  lostDate: string,
  htCreationId: string
): Promise<boolean> {
  const resp = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: `'${sheetName}'!E:M`,
    valueRenderOption: "UNFORMATTED_VALUE",
  });
  const rows: any[][] = resp?.data?.values || [];
  for (const row of rows) {
    const issueCell = String(row?.[0] ?? "");
    const htIdCell = String(row?.[8] ?? "").trim();
    if (htIdCell === htCreationId) return true;
    if (
      issueCell.includes(htCreationId) ||
      (issueCell.includes(lostDate) && /lead\s*lost/i.test(issueCell))
    ) {
      return true;
    }
  }
  return false;
}

export async function appendTeamHelpTicketRow(
  sheets: any,
  spreadsheetId: string,
  sheetName: string,
  row: {
    timestamp: string;
    creatorName: string;
    creatorEmail: string;
    department: string;
    issueText: string;
    issueLevel: string;
    delegatedTo: string;
    delegatedEmail: string;
    solution1: string;
    solution2: string;
    solution3: string;
    attachment: string;
    htCreationId: string;
  }
) {
  await sheets.spreadsheets.values.append({
    spreadsheetId,
    range: `'${sheetName}'!A:M`,
    valueInputOption: "USER_ENTERED",
    insertDataOption: "INSERT_ROWS",
    requestBody: {
      values: [
        [
          row.timestamp,
          row.creatorName,
          row.creatorEmail,
          row.department,
          row.issueText,
          row.issueLevel,
          row.delegatedTo,
          row.delegatedEmail,
          row.solution1,
          row.solution2,
          row.solution3,
          row.attachment,
          row.htCreationId,
        ],
      ],
    },
  });
}

export async function processLeadLostHtRule(params: {
  pool: Pool;
  sheets: any;
  rule: any;
  appUrl: string;
  now?: Date;
  targetDate?: string;
  lookbackDays?: number;
  loadSummaries?: () => Promise<DateActualLostSummary[]>;
}) {
  const { pool, sheets, rule, appUrl, targetDate, lookbackDays = 2, loadSummaries } = params;
  const now = params.now || new Date();
  const spreadsheetId = (rule.target_spreadsheet_id || "").trim() || TEAM_HT_SPREADSHEET_ID;
  const sheetName = (rule.target_sheet_name || "").trim() || TEAM_HT_SHEET_NAME;

  const summaries = loadSummaries
    ? await loadSummaries()
    : await loadActualLostByDate(lookbackDays, targetDate);

  if (summaries.length === 0) {
    return {
      rule_id: rule.id,
      source_page: rule.source_page,
      status: "skipped",
      reason: targetDate
        ? `No actual lost leads found on ${targetDate}`
        : `No actual lost leads found in last ${lookbackDays} days`,
      created: 0,
      skipped: 0,
      dates: [],
    };
  }

  let created = 0;
  let skipped = 0;
  const dateResults: any[] = [];

  for (const summary of summaries) {
    const htCreationId = buildLeadLostHtCreationId(summary.date);
    const lockName = `ht_lead_lost_${summary.date}`;
    let lockAcquired = false;

    try {
      const [lockRows]: any[] = await pool.query("SELECT GET_LOCK(?, 5) AS acquired", [lockName]);
      lockAcquired = Boolean(lockRows?.[0]?.acquired);

      // 1. DB duplicate check (per date, one HT only)
      const [dbExisting]: any[] = await pool.query(
        "SELECT id, ht_creation_id FROM ht_lead_lost_tickets WHERE lost_date = ? LIMIT 1",
        [summary.date]
      );
      if (dbExisting && dbExisting.length > 0) {
        skipped++;
        dateResults.push({
          date: summary.date,
          actualLost: summary.totalActualLost,
          status: "skipped",
          reason: `Already created in DB (${dbExisting[0].ht_creation_id})`,
        });
        continue;
      }

      // 2. Google Sheet duplicate check (read before write)
      const existsInSheet = await sheetHasLeadLostTicket(
        sheets,
        spreadsheetId,
        sheetName,
        summary.date,
        htCreationId
      );
      if (existsInSheet) {
        await pool.query(
          `INSERT IGNORE INTO ht_lead_lost_tickets
           (rule_id, lost_date, ht_creation_id, actual_lost_count, sources_summary, sheet_spreadsheet_id, sheet_name)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            rule.id,
            summary.date,
            htCreationId,
            summary.totalActualLost,
            summary.sourcesSummary,
            spreadsheetId,
            sheetName,
          ]
        );
        skipped++;
        dateResults.push({
          date: summary.date,
          actualLost: summary.totalActualLost,
          status: "skipped",
          reason: `Already exists in Google Sheet (${htCreationId})`,
        });
        continue;
      }

      // 3. Render ticket text with date + affected sources
      const monitorUrl = `${appUrl.replace(/\/+$/, "")}/lead-lost-monitor?date=${summary.date}`;
      const vars: Record<string, string> = {
        date: summary.date,
        actual_lost_count: String(summary.totalActualLost),
        lost_sources: summary.sourcesSummary,
        doer_name: rule.doer_name || "",
        source_page: rule.source_label || "Lead Lost Monitor (Actual Lost)",
        trigger_time: String(rule.trigger_time || ""),
        monitor_url: monitorUrl,
      };

      const defaultIssueTemplate =
        "Lead Lost Alert ({date}): Total Actual Lost = {actual_lost_count}. Sources: {lost_sources}. Check Lead Lost Monitor and fix sync.";
      const renderedIssue = renderHtTemplate(
        (rule.form_issue_text || "").trim() || defaultIssueTemplate,
        vars
      );
      const issueText = renderedIssue.includes(monitorUrl)
        ? renderedIssue
        : `${renderedIssue} | Monitor: ${monitorUrl}`;

      const defaultSol1 =
        "Open Lead Lost Monitor for {date}, inspect Gap 2 (Medium to Buffer) and Gap 3 (Buffer to CRM) failed leads for {lost_sources}, and fix the sync/trigger.";
      const solution1 = renderHtTemplate(
        (rule.form_solution1 || "").trim() || defaultSol1,
        vars
      );
      const solution2 = renderHtTemplate(rule.form_solution2 || "", vars);
      const solution3 = renderHtTemplate(rule.form_solution3 || "", vars);

      await appendTeamHelpTicketRow(sheets, spreadsheetId, sheetName, {
        timestamp: istTimestampSql(now),
        creatorName: rule.form_creator_name || "System Automation",
        creatorEmail: rule.form_creator_email || "",
        department: rule.form_department || "IT",
        issueText,
        issueLevel: rule.form_issue_level || "HIGH",
        delegatedTo: rule.doer_name || "",
        delegatedEmail: rule.doer_email || "",
        solution1,
        solution2,
        solution3,
        attachment: "",
        htCreationId,
      });

      await pool.query(
        `INSERT IGNORE INTO ht_lead_lost_tickets
         (rule_id, lost_date, ht_creation_id, actual_lost_count, sources_summary, sheet_spreadsheet_id, sheet_name)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          rule.id,
          summary.date,
          htCreationId,
          summary.totalActualLost,
          summary.sourcesSummary,
          spreadsheetId,
          sheetName,
        ]
      );

      const logSummary = `${htCreationId} (${summary.date}): ${summary.totalActualLost} Actual Lost — ${summary.shortSources}`;
      await pool.query(
        `INSERT INTO ht_automation_log (
          rule_id, rule_name, doer_name, doer_email, source_page,
          form_status, form_response, error_message
        ) VALUES (?, ?, ?, ?, ?, 'success', ?, '')`,
        [
          rule.id,
          rule.rule_name,
          rule.doer_name,
          rule.doer_email,
          rule.source_label || rule.source_page,
          logSummary.slice(0, 500),
        ]
      );

      created++;
      dateResults.push({
        date: summary.date,
        htCreationId,
        actualLost: summary.totalActualLost,
        sources: summary.affectedSources,
        status: "success",
      });
    } catch (err: any) {
      const errMsg = err?.message || "Unknown error creating Lead Lost HT";
      await pool
        .query(
          `INSERT INTO ht_automation_log (
            rule_id, rule_name, doer_name, doer_email, source_page,
            form_status, form_response, error_message
          ) VALUES (?, ?, ?, ?, ?, 'failed', ?, ?)`,
          [
            rule.id,
            rule.rule_name,
            rule.doer_name,
            rule.doer_email,
            rule.source_label || rule.source_page,
            `Failed for ${summary.date}`,
            errMsg,
          ]
        )
        .catch(() => {});

      dateResults.push({
        date: summary.date,
        actualLost: summary.totalActualLost,
        status: "failed",
        error: errMsg,
      });
    } finally {
      if (lockAcquired) {
        await pool.query("SELECT RELEASE_LOCK(?)", [lockName]).catch(() => {});
      }
    }
  }

  return {
    rule_id: rule.id,
    source_page: rule.source_page,
    status: created > 0 ? "success" : "skipped",
    created,
    skipped,
    dates: dateResults,
  };
}
