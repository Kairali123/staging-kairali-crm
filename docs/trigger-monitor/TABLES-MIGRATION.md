# Trigger monitor: moving state from one JSON row to tables

> **Superseded direction (2026-12-03):** the agreed next step is to store this data in the existing `tm_*` tables
> (`tm_accounts`, `tm_projects`, `tm_triggers`, `tm_executions`, `tm_issues`, `tm_audit`, `tm_scan_state`,
> `tm_sheets`, `tm_sync_runs`) with no `ALTER`; `tm_functions` and the `doc` column below would then not be needed.
> The code in this branch stays switched OFF until that is decided.

## Saved scripts move to `tm_projects` (2026-12-04)

Ruling (user, 2026-12-04): saved Script IDs are stored in `tm_projects`, not in `email_trigger_state`; the
ones already there are moved. The page may update the main CRM's row for a script it uses. The page shows only
its own scripts. One script can be run by several accounts.

Where each field goes (`lib/trigger-monitor/projects-table.ts`, used by `store.ts`):

| Page field | Stored in |
|---|---|
| Script ID, name, first account, saved date | `tm_projects.script_id`, `project_name`, `owner_email`, `created_at` |
| Every account that uses the script | **new** `tm_project_accounts (project_id, account_email, added_at)`; a row here = "the page's own" |
| Function names | `tm_triggers.handler` (missing ones added as `source='inferred'`, `type='unknown'`) |
| Sheet ID / sheet name / sheet owner | `tm_projects.sheet_id`, `container_file_name`; `tm_sheets (sheet_id, owner_email, name)` |
| Connector key | `tm_projects.connector_hash`: on main-CRM rows only filled when empty, never replaced or cleared |
| Last inventory / last Google check | `last_inventory_at` / `link_verified_at` + `link_status` (`verified` / `needs_mapping`) |
| Google's error text | not stored; the page shows a fixed "could not read this script" message |

Behaviour: until `tm_project_accounts` exists, nothing changes. Once it exists, the first save moves every
project from the JSON row into the tables in the same transaction, and the JSON row keeps `projects: []`.

Dry run against the shared database (2026-12-04, read-only, writes recorded not run), 63 saved scripts:
32 `INSERT tm_projects`, 63 `INSERT tm_project_accounts`, up to 76 `INSERT tm_triggers` (skipped where the handler
exists), 13 `INSERT tm_sheets`, 23 existing main-CRM rows touched (21 get `project_name` set to the page's name, often the same value; 2 get an
empty `connector_hash` filled; 1 also gets sheet and inventory columns).

Gate 4 (approval on the linked issue before any step):
1. Recovery point: export `email_trigger_state` row 2 and `tm_projects`, `tm_triggers`, `tm_sheets`.
2. `CREATE TABLE tm_project_accounts` (SQL in `CREATE_LINK_TABLE_SQL`, `projects-table.ts`).
3. Deploy. The next save (the cron, or any page action) moves the projects.
4. Verify: `SELECT COUNT(*) FROM tm_project_accounts` = 63; `JSON_LENGTH(state_json, '$.projects')` = 0 for row 2.

Rollback: restore row 2 from the export and `DROP TABLE tm_project_accounts` (the code then uses row 2 again).
Rows this page inserted: `SELECT id, script_id FROM tm_projects WHERE link_source = 'trigger-management'`.

(Superseded: PR #32 inserted a `tm_projects` row on each Script ID save; that insert now happens in the store.)

Status: **code ready, switched OFF, not yet applied to any database.** Gate 4 approval (Abhilash, on a linked
GitHub issue/PR) is required before the SQL below is run or the backfill is executed.

## What this phase does

Today all monitor state is one JSON document in `email_trigger_state` row 2 (`lib/trigger-monitor/store.ts`).
`TRIGGER_MONITOR_STORE` now selects where it lives:

| Value | Reads | Writes |
|---|---|---|
| unset / `blob` | row 2 | row 2 (**default; identical to before**) |
| `tables` | `tm_settings` + `tm_functions` | the same tables; row 2 untouched |
| `dual` | tables | tables **and** row 2 (so switching back loses nothing) |
| anything else | treated as `blob` | |

Stored as (`lib/trigger-monitor/tables.ts`):

- `tm_functions`: one row per monitored function. Column `doc` holds the exact `FnStat` (including its issue,
  notes, snooze, alert marks). The other columns are derived from it for SQL and reporting. Reads use `doc`, so
  Google's nanosecond timestamps and every comparison in the code behave exactly as before.
- `tm_settings`: one row per remaining state field, keys `tmon.*` (`accounts`, `projects`, `triggers`,
  `executions`, `seen_runs`, `heartbeat`, `alert_emails`, `truncated_before`, `version`) plus a `tmon.lock` row
  used as the write lock (same all-or-nothing, one-writer-at-a-time behaviour as row 2).
- Nothing else is touched. In particular **not** `tm_accounts`, `tm_projects`, `tm_triggers`, `tm_executions`,
  `tm_issues`, `tm_audit`, `tm_scan_state`, `tm_sync_runs`, `tm_sheets` (see "Not in this phase").

Proof that behaviour is unchanged (`scripts/trigger-monitor-tables.test.cjs`, 14 tests): state survives
split/join unchanged; the page rows, dashboard and the alert e-mail plan computed from stored state equal those
from the original; default mode only ever runs SQL against `email_trigger_state`; an empty or half-ready database
fails loudly and never overwrites row 2.

## Already run in the shared database (record for Gate 4)

Run by the user on advice from the AI assistant, **before** this gate was checked. Needs retrospective approval or
undo, on the linked issue:

1. `CREATE TABLE tm_functions` (with `fk_tm_functions_account` -> `tm_accounts(email)`), `utf8mb4_general_ci`.
2. `CREATE TABLE tm_settings`, then `INSERT IGNORE` of three unprefixed rows: `heartbeat`, `truncated_before`,
   `alert_emails` (the last one holds three e-mail addresses).

Correction: the code **ignores those three rows** (it only reads `tmon.*`). Do not rely on them. `alert_emails`
as seeded would be wrong if used: today, with nothing saved on the page, alerts go to nobody (`s.alertEmails || []`).
They can be deleted: `DELETE FROM tm_settings WHERE setting_key IN ('heartbeat','truncated_before','alert_emails');`

Undo for 1 and 2 (nothing reads either table yet): `DROP TABLE tm_functions; DROP TABLE tm_settings;`

## SQL to approve (both statements touch only `tm_functions`, which this feature owns)

```sql
-- the FK would reject functions of any account that is not in the main CRM's tm_accounts
ALTER TABLE tm_functions DROP FOREIGN KEY fk_tm_functions_account;
-- lossless copy of the function state (JSON is an alias for LONGTEXT on MariaDB)
ALTER TABLE tm_functions ADD COLUMN doc JSON NULL AFTER alerted_for;
```

Rollback: `ALTER TABLE tm_functions DROP COLUMN doc;` (re-adding the FK is optional).

The app refuses to use the tables (it does not fall back to row 2) until `tm_functions` has every expected column
and no foreign key.

## Rollout (each step needs the previous one)

1. Open a sanitized GitHub issue naming the environment and the two tables; get Abhilash's approval.
2. Recovery point: export row 2 of `email_trigger_state` (it is the rollback copy).
3. Run the two `ALTER` statements.
4. `npx tsx scripts/trigger-monitor-tables.ts status` then `... backfill` (dry run, writes nothing, prints counts only).
5. `npx tsx scripts/trigger-monitor-tables.ts backfill --execute --approval <issue URL>`
   (one transaction, read back and compared before commit, refuses to overwrite initialised tables).
6. Set `TRIGGER_MONITOR_STORE=dual` on staging and redeploy. Check the page, run the cron once, then
   `... verify` (tables equal row 2).
7. After a soak period, `TRIGGER_MONITOR_STORE=tables`.
8. Rollback at any step: set the variable back to `blob` (or unset it). Under `dual`, row 2 is current.

## Not in this phase, and why

The main CRM's tables hold live data in a database this repo shares. Writing the staging page's data into them
would change what the main CRM shows and sends:

- `tm_projects`: `script_id` is unique and the main CRM's dashboards read every row; staging projects found only by
  name have no script ID. A staging row could collide with, or appear on, the main CRM's screens.
- `tm_accounts`: holds the main CRM's mailbox tokens (`refresh_token_enc`). Staging uses its own OAuth client, so
  overwriting a token would break the main CRM's sync.
- `tm_issues` / `tm_audit`: the main CRM's alert rules read them; a staging issue could page people.
- `tm_executions`: run storage (below).
- `tm_notifications`, `tm_alert_rules`: different meaning (inbound mail, main CRM rules).

Moving into those needs its own review. Parked in `OPEN_REGISTER.md`.

### Retention rule agreed for per-run storage (not built yet)

Keep every run 10 days; then delete successful runs; keep a failed run until the same function has 20 successful
runs after it. Delete only staging rows (`source = 'api'` and `run_id LIKE 'staging:%'`), in batches, after a
`SELECT COUNT(*)` preview. Needs Gate 4 approval, a recovery point and a dry run before it is ever executed.
It applies once runs are stored in `tm_executions`; this phase does not store individual runs (only the
aggregates the page already uses).
