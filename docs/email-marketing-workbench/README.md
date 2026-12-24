# Email Marketing Workbench — EM-001

The user requested a complete Email Marketing workflow in staging: email/HTML/image/link intake, corrections, private tests, verification, approval, twice-monthly planning, direct/provider sending and management reports.

The report sheet supplied in chat is a **visual reference only**. Per the latest user correction it is not connected, synchronized, stored in code, or used as live campaign data. Clearly labelled fictional demo graphs illustrate the report layout; actual reports come from this system's recipient jobs and authenticated delivery/tracking events. No private report rows or recipient lists are in Git.

## Pages and workflow

All six pages are in the existing Email Marketing menu. `/email-marketing` opens Overview. Existing templates, generator, legacy scheduler, campaign studio and provider configuration remain available.

- `/email-marketing/overview`: live summary, upcoming edition, workflow counts and monthly performance. If no live activity exists, a conspicuously labelled fictional demo chart is shown separately from real KPI totals.
- `/email-marketing/intake`: HTML paste/upload, public HTTPS template URL, image, `.eml`, labelled Gmail and existing library imports.
- `/email-marketing/review?id=…`: desktop/phone preview, HTML/plain-text editors, optional AI corrections, library save/attach, live URL/image checks, sender/audience, received private-test confirmation, current-version review/approval and exact IST schedule.
- `/email-marketing/automation`: two configurable monthly IST planning days, future unapproved draft slots and campaign calendar. Missing content never causes a recycled or unapproved send.
- `/email-marketing/connections`: default sender, SMTP/Brevo/SendGrid health checks and read-only Google Gmail intake configuration.
- `/email-marketing/reports`: live delivery/list-health metrics, unique clickers per destination, fictional demo comparison graphs, campaign drilldown and aggregate CSV export.

## Import and review

HTML is sanitized before storage. Scripts, embeds, forms, event handlers, unsafe schemes and unsafe CSS are removed; safe fonts, inline styles and media queries remain. Size-bounded public HTTPS retrieval pins validated public DNS addresses on the TLS connection, checks every redirect and rejects private/reserved targets.

Gmail intake requires an allowed connected company account, a configured label and an approved sender. It does not mark/read/archive/send mail and deduplicates source message IDs. An attached HTML template takes priority over covering instructions; matching `.txt` and `envelope.txt` provide the newsletter's plain text, subject and preview. Multiple HTML attachments are held for selection rather than guessing a revision.

Image upload creates an inline-image edition with an editable text/footer area. Placeholder copy must be replaced before approval. SMTP and SendGrid support attached inline images; Brevo editions use public HTTPS images. Image permission, content/medical claims and sender authentication are not auto-approved.

Editing content, sender or audience creates a new version, clearing old approval, attestations and schedule. A provider-accepted private test must be manually confirmed received and checked. Five human reviews cover phone, desktop, content/links, image rights and sender DNS authentication. Actual test, approval and scheduling actions display the complete content and resolved recipients for review first.

## Audience, delivery and reporting

Consent CSV headers are `email,consent,consentAt,source`. Only explicit true/yes/1/confirmed consent with valid date/source is eligible. Uploads use bounded batches; incomplete imports block approval. Invalid addresses, duplicates, unconsented records and global unsubscribe/bounce/complaint suppressions are excluded. Maximum 250,000 input rows per edition. No arbitrary CRM client automatically becomes a subscriber.

Signed recipient-specific preference/unsubscribe URLs replace the template merge fields. Audience emails include RFC 8058 one-click headers. GET shows confirmation; POST unsubscribes. Private tests do not change a real subscriber's preference. Suppressions survive campaign re-imports and are rechecked immediately before send.

Provider acceptance is never called delivered. Confirmed delivery requires authenticated provider events. Unique opens/clickers and URL drilldowns are aggregated across actual recipient jobs; test events are separate. Privacy proxies/scanners may generate engagement events. Large reports aggregate in MySQL rather than truncate a client-side event list.

The worker atomically claims queued jobs and reserves verified account capacity. Ambiguous provider/network failures become uncertain and are never automatically retried. Processing jobs left after a crash become uncertain after ten minutes. Failed/uncertain sends require reconciliation before another attempt. Pausing stops remaining work, not already accepted mail.

## Runtime setup and rollout

1. Review the implementation, focused regressions, type checks and desktop/phone preview. Keep delivery disabled.
2. Review `scripts/migrate-email-workbench.sql`, which adds six `em_*` tables without modifying existing tables. Runtime GET handlers never run DDL. Run `node scripts/migrate-email-workbench.mjs --plan`, then `--status`; `--up` additionally requires `EMAIL_WORKBENCH_MIGRATION_APPROVED=staging` against the approved staging environment. Values stay in the approved secret store.
3. Deploy the reviewed feature; verify actual MySQL CRUD, worker contention/crash behavior and role/origin boundaries.
4. Configure a real sending method, verified sender, account limits and authenticated delivery callbacks. Complete Google consent if automatic Gmail intake is wanted.
5. Show the exact private test email and obtain send approval. Enable delivery, send only to the allowlisted private mailbox and verify receipt, links, phone/desktop rendering, preference and unsubscribe behavior.
6. Import the proven-consent audience, finish the current-version review, approve the edition and choose its exact IST time before audience activation.

### Configuration names (no secret values)

- Existing SQL: `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`. Node 24 matches the staging deployment.
- Direct SMTP: existing `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` or supported aliases from `marketingMailConfig`.
- Provider API: `EMAIL_MARKETING_BREVO_API_KEY` or `EMAIL_MARKETING_SENDGRID_API_KEY`.
- `NEXT_PUBLIC_APP_URL`: canonical HTTPS origin for recipient links.
- `EMAIL_MARKETING_SIGNING_KEY`: 32+ characters; existing `NEXTAUTH_SECRET` is the fallback. Server-only.
- `EMAIL_MARKETING_SEND_ENABLED`: only exact `true` permits sends; default off.
- `EMAIL_MARKETING_TEST_RECIPIENTS`: defaults to `sysadmin@kairali.com`.
- `EMAIL_MARKETING_DAILY_LIMIT` and `EMAIL_MARKETING_HOURLY_LIMIT`: verified account limits; audience dispatch holds while unset. Rolling windows count reserved attempts, including uncertain outcomes.
- `EMAIL_MARKETING_BATCH_SIZE`: default 500, maximum 5,000 per tick. `EMAIL_MARKETING_CONCURRENCY`: default 4, maximum 8. Worker wall time is bounded.
- `CRON_SECRET`: authenticates `/api/cron/email-workbench`, running every 15 minutes. A scheduled edition dispatches on the first worker tick at/after its approved time.
- `EMAIL_MARKETING_WEBHOOK_SECRET`: dedicated bearer credential for `/api/email/workbench/webhook`. Configure it in the ESP or an authenticated signature-validating gateway; public unsigned events and the general measurement token are rejected. SMTP acceptance alone cannot establish delivery.
- Google: `EMAIL_MARKETING_GOOGLE_CLIENT_ID` / `EMAIL_MARKETING_GOOGLE_CLIENT_SECRET`, falling back to the existing Google OAuth client. Callback `/api/email/workbench/google/callback`; identity and Gmail read-only scopes only. Allowed accounts default to `sysadmin@kairali.com`, configurable through `EMAIL_MARKETING_GOOGLE_ACCOUNTS`. Refresh tokens use the existing encrypted token primitives. **No Sheets connection or scope.**
- Optional AI correction: existing `OPENAI_API_KEY`; optional `EMAIL_MARKETING_AI_MODEL`. Output is always a new unapproved draft.

## Verification and rollback

Run `npm run test:email-workbench`, focused TypeScript through `tsconfig.email-workbench.json`, targeted ESLint, `git diff --check` and browser checks. The local preview has an isolated synthetic identity/local storage, original supplied newsletter content, labelled fictional report figures and all company credentials removed. It is not live delivery or real MySQL/provider acceptance evidence. Its harness remains outside the repository.

Rollback: disable the workbench cron/delivery flag and revert the feature commit. Keep additive tables for suppression/job reconciliation; do not auto-drop marketing evidence. No actual email, live audience activation, production migration or secret change is part of repository verification.

Provider references: [Brevo](https://developers.brevo.com/docs/send-a-transactional-email), [SendGrid Mail Send](https://www.twilio.com/docs/sendgrid/api-reference/mail-send/mail-send), [SendGrid Events](https://www.twilio.com/docs/sendgrid/for-developers/tracking-events/event), [Gmail API](https://developers.google.com/workspace/gmail/api/reference/rest).
