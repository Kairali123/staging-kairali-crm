# Campaign history, report packs and held planning

## Behavior

- Library entries link to Reports; a historical registration uses canonical library name/subject and a checked original Gmail or Mailercloud source. It cannot queue delivery.
- Upload 1–5 PNG/JPG/WebP/PDF originals, each under 2 MB, as a single campaign/send snapshot. Files upload individually before the confirmed report index is saved. All originals remain authenticated, attachment-only downloads.
- Complementary pages merge known values. Repeated values are not summed; conflicting counts remain blank and block confirmation until corrected. Percentages with conflicting counts are not carried across. Unknown and explicit zero remain distinct.
- Additional pages create another immutable report pack at the same snapshot time. Latest snapshot per campaign and provider campaign ID enters the dashboard once. Different sends remain separate, including aborted partial sends; recipient overlap is not represented as unique reach.
- Historical Sent scheduler rows are locked against activation, regeneration, edits and deletion. Hold/Draft/Paused remain inactive even when HTML is attached. Planner activation does not approve or dispatch a campaign.
- Review supports a future planning date kept on Hold, clearing dispatch approval and actual scheduled time.

## Security boundaries verified

- Admin-only writes, same-origin enforcement and bounded request bodies across retained Email Marketing routes. Read access requires a signed authorized Email Marketing session.
- Legacy test endpoint respects the server delivery switch and rejects vendor-managed footer templates for CRM SMTP. No test/campaign email is required for these checks.
- Legacy webhook requires a dedicated configured credential. General session/measurement credentials are not accepted as event verification.
- HTML previews remain sandboxed; exports sanitize HTML, disable scripts/service workers and proxy only bounded public HTTPS assets through DNS-pinned validation on every redirect. Other renderer requests are aborted.
- Unexpected legacy SQL/provider errors are not returned to clients. Original report content never enters dashboard JSON or public source.

## Verification scope

41 focused executable tests; scoped TypeScript; targeted ESLint (zero errors, image-preview performance warnings); 27 repository security regression checks, 51 static checks and 27 guarded-route checks. Local browser exercise verified a two-file pack, conflict blocking, corrected save and both original downloads.

This is scoped application verification, not a guarantee of an issue-free third-party audit. Shared production dependency advisories require separate whole-CRM upgrade/regression review; this change does not silently update shared packages. Cloud build and authenticated staging acceptance are separate release evidence. Existing campaigns/templates are retained; no newsletter, private test or reply is sent during acceptance.

## Undo

Revert the feature commit to restore the previous UI/API. No new tables or destructive migration are introduced. Report packs and past-send documents are additive in the existing document store; planner entries are additive in the existing scheduler table. Preserve those records during any code rollback.
