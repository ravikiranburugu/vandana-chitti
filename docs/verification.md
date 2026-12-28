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
6. Sessions now persist in browser localStorage to support refresh without signing in again. Supabase manages session storage, renewal and removal on sign-out; the app does not persist business records. Current database permissions are checked before displaying records after restoration. Users should sign out on shared devices. Browser storage increases the impact of XSS; the existing restrictive CSP remains important.
7. Local Node 22.16 triggered dependency engine warnings. Added Node >=22.18 requirement, Node 24 selection guidance, and verified tests using temporary Node 24.24.0 without changing the system installation.

## Required release checks

### Refresh-session regression

The refresh logout was reproduced with the installed Supabase Auth client: a new client could not restore the previous login while `persistSession` was disabled. It now restores from browser storage, and the app shows a session-restoration status before deciding whether to display sign-in. Workspace access and records are fetched again after restoration.

Verification passed with Node 24: lint, TypeScript, production build, and all 56 tests across eight files. New tests exercise the real Auth client's storage across fresh client instances, removal on sign-out, waiting for initial Auth state, and clearing the workspace on sign-out. HTTP is simulated; no real credentials or hosted Auth requests are used. The first parallel full-suite attempt exhausted local memory; the complete suite passed when rerun with one worker. No production deployment or hosted refresh smoke test was performed. After frontend deployment, sign in, refresh, confirm the correct role's workspace returns, then sign out and refresh to confirm sign-in returns. No SQL migration or function deployment is required for this fix.

1. Create/configure a Supabase Free project and an approved admin; disable public registration. Verify actual password login, recovery email, and denial for anonymous and unapproved accounts.
2. Apply the initial migration only to a new database; run hosted access and cross-group checks in a test environment before entering real records.
3. Deploy to Cloudflare's free tier and verify production CSP/security headers, HTTPS, exact recovery URL, and absence of exposed secrets.
4. Establish regular encrypted database exports and test restoring them into a separate project. JSON/CSV business exports are not a full PostgreSQL/Auth backup.
5. Review free-tier quotas/inactivity and account recovery. No automatic paid fallback is authorized.

## Deferred risks / limitations

- Free infrastructure can pause or hit quotas; availability is not guaranteed.
- No MFA user flow, one-click restore, bank reconciliation API, or automatic email reminders are implemented.
- The staff/member upgrade adds separate permissions within this one-business workspace. Multiple-business isolation is not claimed. See staff-member-setup.md for required hosted checks.
- Lift selection is permanent in this release; correcting it requires a reviewed database change. Do not use unverified records to trial the workflow.
- Full snapshot loading is appropriate only for an initial small workspace. Pagination/server aggregates should precede large-scale use.

## Approval gate and next handoff

No production release or high-risk exception is approved by these local checks. Configure the free services and finish the hosted/recovery checks before actual business use. Next handoff is deployment setup and hosted verification.

## Staff/member upgrade review

Scope: additive migration `20261227082514_staff_member_access.sql`, native phone/email credential handling, current-password change, admin account-management UI, member-only UI, and the Supabase Edge Function. The backend uses live database role links, never user-editable Auth metadata. No production deployment was performed.

Verified locally at this stage: 42 tests across six files, covering the previous business rules plus preservation of existing admin/data during upgrade, staff writes, staff privilege-escalation denial, member read isolation through both direct SQL/RLS and RPC, cross-member group/seat/entry isolation, multi-seat access, immediate database denial for disabled accounts with unchanged JWTs, server-only account linking, phone normalization, credential type selection, current-password verification, account creation/reset/access toggling, restricted CORS, rollback of newly created Auth users on link failure, role-specific screens, and discarding delayed responses after an account switch. Lint, TypeScript, production build, and Deno typechecking of the actual runtime adapter passed. Browser checks covered the real email/phone login mode switch and a member-component fixture at 390px; document width remained 390px. The fixture does not claim a hosted authenticated session was tested. An observed missing favicon was fixed.

Password changes pass `current_password` to Supabase and reauthenticate first. Enable the hosted Auth setting requiring the current password if available. No passwords are included in database request/audit records, response payloads, or logs. The function is deployed with gateway JWT verification disabled because it independently verifies the user token with Auth and checks the database admin allowlist on every request.

Account creation crosses Auth and PostgreSQL APIs. Failed linking triggers cleanup of the new Auth user only. Cleanup failure and post-reset audit failure return explicit partial-failure errors; production administrators must reconcile these before retrying. This limitation is documented rather than represented as an atomic operation across services.

Remaining release blockers: actual hosted native phone/password provider setup, server function configuration/deployment, exact allowed Cloudflare origin, hosted account creation/password-change checks, and production cross-member/disabled-account tests. No hosted Supabase security advisor was run because no remote project was selected for modification; PostgreSQL permission tests verify local enforcement but do not replace a hosted advisor scan. No paid SMS provider is configured or required by the implemented admin-confirmed credential flow; provider behavior still needs verification on the hosted project.

## Email-only member login revision

This revision supersedes the phone-login setup above. All roles now use native email/password authentication. Existing phone accounts are tagged for explicit administrator conversion; no email addresses are invented. An additive migration updates registration constraints/functions, adds normalized email uniqueness and a service-only conversion RPC. It preserves role links, phone contacts and disabled status. Conversion updates the same Auth user with email only and requires that confirmed email to match before changing the registry. The original password is not sent to or changed by conversion. A failure between Auth and database updates instructs the admin to reload and retry the same email, without deleting/recreating accounts.

Verification covers the full current migration chain, existing phone/staff account preservation, new member email registration, unchanged member contacts, email uniqueness, unconfirmed/mismatched Auth email denial, conversion retries, denied browser conversion calls, unchanged member isolation, disabled-member conversion, common email login forms and admin conversion UI. The first migration test run found an ambiguous SQL variable named `email`; it was renamed to `normalized_email`, and the subsequent 52-test run passed. A final additional password-guard test checks that phone-only accounts are directed to the admin for conversion.

Remaining hosted checks: run only `20261227182127_member_email_login.sql` on the previously upgraded project, redeploy `manage-accounts`, publish the frontend, and verify one new email member and any converted member. Disable the phone provider once conversion is complete, subject to other apps' dependencies. Hosted Auth conversion, SMTP recovery and Supabase advisor scans were not run from this code task. No remote database or deployment was changed automatically.

Final email-login test run: 53 tests passed across seven files on Node 24. Lint, TypeScript and the production build passed; the actual Edge Function passed Deno typechecking. The new migration is prepared and locally exercised, not applied to the hosted project by this task.
