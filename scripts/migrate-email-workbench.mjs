import { readFile } from "node:fs/promises";
import mysql from "mysql2/promise";
const mode = process.argv[2] || "--plan";
const sql = await readFile(
  new URL("./migrate-email-workbench.sql", import.meta.url),
  "utf8",
);
const names = [
  "em_documents",
  "em_contacts",
  "em_suppressions",
  "em_jobs",
  "em_events",
  "em_attempts",
];
if (mode === "--plan") {
  console.log(sql);
  process.exit(0);
}
if (!["--status", "--up"].includes(mode))
  throw Error("Use --plan, --status or --up");
if (
  mode === "--up" &&
  process.env.EMAIL_WORKBENCH_MIGRATION_APPROVED !== "staging"
)
  throw Error(
    "Review the migration first, then explicitly set EMAIL_WORKBENCH_MIGRATION_APPROVED=staging for the approved staging database.",
  );
for (const key of ["DB_HOST", "DB_NAME", "DB_USER", "DB_PASSWORD"])
  if (!process.env[key]) throw Error(key + " is required");
const c = await mysql.createConnection({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 3306),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  multipleStatements: false,
});
try {
  if (mode === "--up") {
    for (const statement of sql
      .replace(/^--.*$/gm, "")
      .split(";")
      .map((x) => x.trim())
      .filter(Boolean))
      await c.query(statement);
  }
  const [rows] = await c.query(
    "SELECT table_name FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name IN (?)",
    [names],
  );
  const found = new Set(rows.map((r) => r.TABLE_NAME || r.table_name));
  console.log(
    JSON.stringify(
      {
        ready: names.every((n) => found.has(n)),
        tables: names.map((name) => ({ name, present: found.has(name) })),
      },
      null,
      2,
    ),
  );
} finally {
  await c.end();
}
