# Shared dependency security refresh

Scope: a separate review branch based on staging main after PR #40. No database migration, record cleanup, delivery activation or shared-staging release is part of this branch.

## Changes

- Next.js and matching lint configuration 16.4.6; MySQL2 3.27.0; Sharp 0.35.6; Nodemailer 11.1.0; Zod 4.6.7.
- SheetJS 0.20.3 from its official distribution: https://docs.sheetjs.com/docs/getting-started/installation/nodejs/ . The npm registry's old release is not the current patched distribution; the lockfile pins the official archive and integrity.
- Updated vulnerable transitive packages without downgrading ExcelJS, mailparser or HTML-to-text. Preserve ExcelJS workbook behavior and the existing NextAuth provider API; its optional mail peer resolves to the reviewed Nodemailer version.
- Bundle mailparser so its updated ESM DOM dependencies do not depend on native CommonJS `require(ESM)` support in the deployment runtime. Browser rendering packages remain external.
- Use the supported Webpack build path for the existing FFmpeg worker loader; the patched default compiler rejected its dynamic worker URL. Keep unzipper external on the server so its unused optional AWS S3 peer does not prevent workbook compilation; workbook ZIP read/write remains covered by the compatibility test.
- Preserve optional report-preview date behavior under Zod 4. Await promised route parameters before binding help-ticket rule identifiers under the patched Next.js API.

## Evidence

- `npm audit --json`: zero alerts across production and development packages. `npm audit --omit=dev --json`: zero production alerts. These are registry dependency checks, not a guarantee of application security or proof of exploitability of the previous versions.
- 51 focused executable tests pass: existing Email Marketing behavior, no-send gate, report privacy, workbook read/write with dates/formulas/identifiers, MIME generation/parsing in memory, optional mail-provider loading, SQL value formatting, image/PDF generation, telemetry/consent validation and route-parameter binding. No SMTP/network email send occurs.
- Scoped dependency/Email Marketing TypeScript and targeted lint pass. Repository security checks pass: 27 regression checks, 51 static checks and 27 guarded routes.
- Full-app TypeScript still has 19 existing diagnostics; comparing file/error-code counts with the recorded baseline adds none (two old export annotation diagnostics were already resolved by PR #40).
- Broader CRM checks retain baseline failures: two legacy CRR stage assertions; three failing CRR query subtests (four reported including the parent suite); one host-browser-dependent WhatsApp worker health check. They reproduce on the unchanged dependency baseline. Other exercised email-trigger, telemetry, consent, calling and order-form checks pass. Do not describe the entire legacy suite as green.

Repeatable focused checks: `npm run test:security-dependencies`, `npm run typecheck:security-dependencies`. Cloud preview build and deployment-specific acceptance must be recorded separately before release approval.

## Preservation and undo

No features, templates, reports, campaigns, scheduler rows or unrelated modules are removed. The changes are package manifests/lockfile, two compatibility adaptations and one bundling setting. Undo by reverting this branch's commit; no data rollback is required. Keep newsletter/private-test/reply delivery paused during review.
