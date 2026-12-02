# Trigger Management rollout (TRG-001)

Entry: `/settings/automation/trigger-management`, Super Admin only. This module monitors Google Apps Script installable triggers; it does not delete, recreate, pause or execute business triggers.

## How triggers are found (v2 — no code in the scripts)

Each account owner adds their email and clicks **Connect Google**. The CRM then reads that account's trigger runs from the Apps Script API (`processes.list`, scope `script.processes`) every 15 minutes via `/api/cron/trigger-monitor`, and keeps per-function aggregates (`lib/trigger-monitor/fns.ts`) in row 2: last runs, 24h passed/failed, consecutive failures. A trigger = (account, project name, function). It is **Failed** while its latest finished run failed or timed out, until a later success.

- `processes.list` returns no script ID. Standalone scripts are matched from the Drive scan; for sheet-bound scripts paste the Script ID once ("Link a sheet's script") — `projects.get` (scope `script.projects.readonly`) gives the title and `parentId` (the sheet). Unmatched triggers still show, with a link to the account's Executions page.
- OAuth client: set `TRIGGER_MONITOR_GOOGLE_CLIENT_ID` / `TRIGGER_MONITOR_GOOGLE_CLIENT_SECRET` (falls back to the shared `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`, which NextAuth login and Calendar also use — don't repoint those). Redirect URI: `<origin>/api/trigger-monitor/callback`.
- Google Cloud: enable **Google Apps Script API** (plus Drive API). If an account's sync says so, its owner turns ON "Google Apps Script API" at https://script.google.com/home/usersettings.
- OAuth app in Testing mode: refresh tokens expire after 7 days. Publish the app for permanent access.
- Accounts connected before v2 must **Reconnect** to grant the new scopes.
- Google does not return error messages or trigger schedules; the Execution logs link shows the exact error.

### Alerts, missed runs, slow runs, snooze, notes
- The 15-minute cron emails (same SMTP as email triggers): a trigger **starts failing** (once per failure streak), a trigger **stops running** (Missed: no run for 3x its usual gap, min 30 min, for triggers that run at least every 6 h; measured at the account's last good sync), an account's **sync breaks**, or its **connection expires within a day**. Recipient: the trigger's assigned developer, else the "Alert emails" list; account alerts also go to the account owner.
- `TRIGGER_MONITOR_TOKEN_DAYS` (default 7) = refresh-token lifetime while the OAuth app is in Testing mode; set `0` after publishing the app to stop expiry warnings.
- **Slow**: one of the last 3 runs timed out or used 80%+ of the run limit (6 min Gmail, 30 min Workspace).
- **Snooze** (1 h–7 days) keeps a known problem below active ones and out of alerts. **Fix notes** keep up to 30 notes per trigger.

### Issues and bulk linking (adapted from the main CRM, stored in the same state row)
- `lib/trigger-monitor/issues.ts`: one issue per trigger. The cron opens a New issue when a trigger turns Failed or Stopped running (suggested priority), and reopens "Fix Applied / Monitoring" to In Progress when it fails again. People move issues New → Acknowledged → In Progress → Fix Applied / Monitoring → Resolved / Ignored; every change is kept in the issue history (max 50) with the signed-in name. Never closed automatically. Ignored triggers send no alerts.
- `lib/trigger-monitor/csv-import.ts`: CSV `account, script, project_name` (flexible headers; Script ID or URL). Preview shows per-row results; import links new scripts and asks Google for title/sheet/functions for ~40 s, the cron maps the rest (10 per run).

The connector below (v1) still accepts telemetry so scripts that already have it keep working; it is no longer needed.

## Setup (v1 connector — legacy)

1. Existing `email_trigger_state` table must be provisioned (see `scripts/migrate-email-triggers.mjs`). Monitoring uses **row 2**, independently of email scheduling row 1. No request creates schema. No production schema migration was executed for this feature.
2. Staging OAuth: configure `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `NEXT_PUBLIC_APP_URL` (or the Vercel-provided `VERCEL_PROJECT_PRODUCTION_URL`). The registered Google callback is `<origin>/api/trigger-monitor/callback`. Enable Drive API. Consent requests only identity/email and read-only Drive metadata.
3. `TRIGGER_MONITOR_ENCRYPTION_KEY` (32+ characters), or existing `NEXTAUTH_SECRET`, encrypts Google refresh tokens with AES-256-GCM. Keep the key stable; rotation requires reconnecting accounts. Tokens never enter dashboard JSON or logs.
4. Connect each account through Google consent. Drive discovery lists accessible **standalone script projects**, not all sheet-bound scripts or all triggers. Register bound script IDs in the page. Partial pagination and failed scans stay visible.
5. Generate a **project/account-scoped** connector token; download `connector.gs` and add it to that script. As the trigger creator run `crmMonitorConfigure`. For standalone projects, use a temporary setup function calling `crmMonitorSetup(origin, token)`, remove that setup function afterward. UserProperties isolate credentials per Google user; do not commit tokens. Rotate from the dashboard if exposed.
6. Preserve existing trigger handlers and schedules. Wrap each handler:
   ```js
   function existingHandler(e) {
     return crmMonitorRun(e, function () {
       // Existing synchronous business logic goes here.
     });
   }
   ```
   Preserve return values. Existing thrown exceptions are rethrown. Manual executions (without `triggerUid`) are not attributed to a trigger. Hard process termination cannot send completion and becomes Unknown after 10 minutes. Partial errors swallowed by business code are not visible to the wrapper. The connector reports metadata and reason codes only, never sheet cell contents or raw exceptions.
7. Setup adds one hourly inventory heartbeat in that project for that creator. It excludes its own triggers from inventory. Up to 100 delayed execution outcomes are queued in UserProperties and 20 retried per heartbeat. Monitor stale status and Google execution logs if delivery fails. Google account authorization and per-project installation are required; entering an email alone cannot grant access.
8. Open Settings → Automation → Email Triggers (Email Configuration). The Daily Trigger Health & Failure Alert entry is seeded as a Draft at 09:00 IST with no recipients. Use the same editor as other reports to set recipients, preview, schedule and activate once SMTP and scheduler readiness are confirmed. Existing entries are preserved; deleting the default suppresses automatic re-creation. The `trigger-health-digest` renderer is registered there. Existing `/api/cron/email-triggers` handles reservations and delivery history; `/api/cron/trigger-monitor` performs bounded discovery every 15 minutes and requires `CRON_SECRET`.

## Data truth and limits

- Trigger creator is the configured connector account (the connector uses the effective Google user). Sheet owner is separate and may be unavailable for shared drives. A connector credential is trusted only for its registered project/account.
- Google Trigger objects expose neither historical creation timestamps nor existing schedule details. Those fields are shown as unavailable, separately from first discovery; use the linked Apps Script Triggers page to inspect schedules.
- Success/failure percentages use completed retained executions started in the rolling last 24 hours. Running/unknown are excluded, and zero completed runs yields no percentage.
- Failure stays open until a newer successful execution. Acknowledging does not change outcome. Removed trigger inventory is retained. History retention is 30 days and 50,000 execution records; truncation is disclosed.
- Accounts and project connections are not proof of complete inventory. Stale inventory (>2 hours), unwrapped functions and missing completion telemetry remain Unknown.
- Apps Script property storage and service quotas limit throughput. This collector suits modest scheduled automation; high-volume workloads require an external telemetry queue before expanding.

## Verification

`node --test scripts/trigger-monitor.test.cjs scripts/email-triggers.test.cjs`

`node --max-old-space-size=4096 node_modules/typescript/bin/tsc -p tsconfig.trigger-monitor.json`

`node node_modules/eslint/bin/eslint.js lib/trigger-monitor app/api/trigger-monitor app/api/cron/trigger-monitor app/settings/automation/trigger-management`

Full-repository typecheck exhausted the default Node heap; the scoped strict check is the feature validation. Builds inherit the repository's existing `ignoreBuildErrors` setting, so a successful build alone is not type evidence.

## Rollback

Redeploy the previously verified staging deployment. Disable the new daily digest in Email Configuration, revoke connector tokens, and remove only each creator's `crmMonitorHeartbeat` collector trigger if abandoning monitoring. Do not remove business triggers. Keep row 2 for recovery; no destructive rollback SQL is needed. Remove wrappers by restoring the original handler bodies. DB-012's previous control checkpoint remains preserved.

## References

- https://developers.google.com/apps-script/reference/script/script-app#getProjectTriggers()
- https://developers.google.com/apps-script/reference/script/trigger
- https://developers.google.com/apps-script/guides/bound
