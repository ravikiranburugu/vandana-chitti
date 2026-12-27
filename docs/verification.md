# Verification and security review

## Review scope

Initial application, Supabase migration, command authorization, exact-money calculations, admin forms, static build, and sample desktop/mobile UI. No hosted database or deployed website was configured.

## Risk summary

The application is prepared for configuration and review, not approved for live financial records yet. Release blockers are hosted authentication/authorization verification, email recovery verification, and a tested database backup/restore process. No unresolved high-risk exception has been accepted.

## Verification results

- Unit tests: all sample payouts, calendar boundaries, lifting-month contribution, independent seats for one person, partial collections, reversals, arrears after the 10th, exact decimal parsing, and CSV formula escaping.
- PostgreSQL integration tests: initial migration, anonymous/non-admin denial, admin allowlist protection, draft activation checks, multiple seats, draft membership correction, ordered unique lifts, payout edits/locks, partial collections, higher lifting-month due, duplicate request tokens, overpayment limits, future-date rejection, recipient-only payouts, one-time reversal, direct-write denial, snapshot authorization, cross-group references, and full group completion.
- UI form tests with mocked API: explicit sample schedule submission, integer-paise payloads, retry-token reuse after network failure, recipient filtering, and invalid-decimal rejection. These tests do not claim hosted login works.
- Nineteen automated tests passed on Node 24.24.0, including receipt dialog rendering and invocation of the browser print API (mocked in the component environment).
- Browser: login setup state, desktop dashboard at 1440×1000, group schedule and seat collections, mobile group/reports at 390×844. Fixed observed mobile sidebar/schedule overflow; measured document width equals 390px after the fix. Browser console had zero warnings/errors during the sample checks.
- npm advisory audit: zero known vulnerabilities reported. This is not a security guarantee.
- Final lint, TypeScript, and production build passed on Node 24.24.0. The production JavaScript bundle is about 266 kB (81.55 kB gzip). Security headers are present in the built output; enforcement on the host still needs verification.
- Earlier failed attempts were corrected: the installed Vitest API does not expose `describe.sequential`; a React effect lint issue was revised; the DOM test environment needed an explicit `window.print` mock. A SQL formatting attempt had no configured parser, so SQL was left unchanged and verified through PostgreSQL tests. Initial sandbox registry/localhost access failures were resolved with approved network access.

## Findings and fixes

1. Financial writes must not rely on client validation. Fixed: direct table writes revoked, RLS enabled, and allowlisted admin-only transactional RPCs enforce rules.
2. Competing or retried entries could overcollect or double-pay. Fixed: serialized database commands, amount caps, unique lift/reversal constraints, request-token deduplication, and form submission locks. Identical failed requests retain their token for retry.
3. A valid Auth account must not automatically grant admin access. Fixed: separate admin allowlist, self-only allowlist reads, and checks inside both RPCs.
4. Historical edits could destroy evidence. Fixed: no direct client edits, append-only reversal records, audit logging, and locking after activation/completion.
5. Spreadsheet exports could execute formulas from user-entered text. Fixed: formula prefixes escaped and quotes doubled in CSV.
6. Browser-stored credentials would increase persistence of an unattended session. Mitigation: sessions kept in memory; no real records stored in demo/localStorage. Browser refresh requires signing in again.
7. Local Node 22.16 triggered dependency engine warnings. Added Node >=22.18 requirement, Node 24 selection guidance, and verified tests using temporary Node 24.24.0 without changing the system installation.

## Required release checks

1. Create/configure a Supabase Free project and an approved admin; disable public registration. Verify actual password login, recovery email, and denial for anonymous and unapproved accounts.
2. Apply the initial migration only to a new database; run hosted access and cross-group checks in a test environment before entering real records.
3. Deploy to Cloudflare's free tier and verify production CSP/security headers, HTTPS, exact recovery URL, and absence of exposed secrets.
4. Establish regular encrypted database exports and test restoring them into a separate project. JSON/CSV business exports are not a full PostgreSQL/Auth backup.
5. Review free-tier quotas/inactivity and account recovery. No automatic paid fallback is authorized.

## Deferred risks / limitations

- Free infrastructure can pause or hit quotas; availability is not guaranteed.
- No MFA user flow, one-click restore, bank reconciliation API, or automatic email reminders are implemented.
- All approved administrators share one workspace. No separate staff/member permissions or multiple-business isolation is claimed.
- Lift selection is permanent in this release; correcting it requires a reviewed database change. Do not use unverified records to trial the workflow.
- Full snapshot loading is appropriate only for an initial small workspace. Pagination/server aggregates should precede large-scale use.

## Approval gate and next handoff

No production release or high-risk exception is approved by these local checks. Configure the free services and finish the hosted/recovery checks before actual business use. Next handoff is deployment setup and hosted verification.
