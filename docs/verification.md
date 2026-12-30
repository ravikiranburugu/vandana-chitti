# Verification and security review

## Current change: member editing and group tabs

Existing member names and optional phone numbers can now be edited through the same guarded command gateway used by business operations. The additive `20261230174758_edit_member.sql` migration checks current administrator/active staff access, validates contact lengths, locks updates, reuses request identifiers for identical retries and records before/after contact details in the audit log. Existing financial commands remain delegated to the unchanged private command engine. Direct browser table writes remain denied. Seat assignments, payments and Auth identities are preserved.

The group workspace is split into Overview, Monthly schedule and Seats & collections. Overview shows summary figures and collapsed group history. Schedule shows one instalment with an expandable full schedule; the collection tab shares the selected month. Draft membership has its own view in the third tab, while completed groups retain disabled write actions. Tab selection supports arrow keys, Home and End, with labelled panels.

Verification: all 78 tests across 11 files passed using one worker. Regression coverage includes member edit prefills, safe retries, blank create forms after editing, current migration permissions and history preservation, tab separation, shared instalment selection, partial-payment/payout forms and draft seat removal. TypeScript and production build passed. Initial lint found an unused import and an unexpected multiline indexed access; both were corrected and lint then passed. Checks used cached Node 24 because the installed system Node is below this project's supported version.

Chrome checks used a local production build with Supabase disabled. Overview, schedule switching, the full 20-instalment schedule and collections were inspected. A month selected in Schedule remained selected in Collections. At a 390px phone viewport, all three panels had page content/scroll widths of 375px; the collections table scrolled internally (289px viewport, 450px content). There were no captured console errors. The temporary viewport was reset, the temporary tab closed and the preview server stopped. Authenticated editing was checked in automated UI/PostgreSQL tests, not against hosted Auth.

Release blocker: apply only the new migration in the hosted Supabase SQL Editor before publishing the frontend. No hosted SQL, deployment, commit/push or live write was performed. Follow the [UI-only setup and smoke checklist](member-edit-and-group-tabs.md). No new dependency, environment variable or Edge Function change is required.

## Current UI update: larger, more readable text

The frontend typography now uses a shared rem-based scale with an 18px base at the normal browser default. Form inputs/selectors render at 18px, navigation/table text at approximately 16px, and secondary labels at approximately 15px instead of the previous 8–12px styles. Headings and financial figures are enlarged too. Secondary text and empty-state text use darker colours. Mobile breakpoints use the same readable scale rather than restoring tiny text.

The screen map and data/API contracts are unchanged. Existing shared fields, panels, tables and navigation use the updated stylesheet. Dashboard cards use two columns on ordinary desktops, four on wide screens and one on phones. Headers can wrap; the sidebar is wider and scrollable when necessary. On shorter screens the supplementary help box is omitted so account actions stay within reach. Table overflow stays inside the table region. These changes require no backend, SQL migration, new dependency or security exception.

Verification passed: lint, TypeScript, production build, and all 17 existing form/planner UI tests across two files. No new tests were added for this CSS-only change. Unchanged database/business suites were not rerun. Chrome checks used the locally built app with Supabase disabled: login control size, desktop overview/planner, and phone overview/planner were inspected. At 1280×800 the sidebar fit its 800px height and its exit action was visible without scrolling. At a 390px phone viewport, page content/scroll widths were both 375px (scrollbar excluded), while the planner table scrolled internally at a readable 15.75px. No captured console errors were present. Temporary viewport overrides were reset and the preview server stopped.

No hosted deployment or authenticated hosted UI check was performed. Publish the frontend through the existing Git UI/Cloudflare integration and review the larger text in the live staff workflow. This is a readability update, not a claim of formal accessibility conformance.

## Current change: staff-only logins

Review scope: current frontend sign-in/role guards, staff account forms, the deployed-function source adapter/handler, and the additive migration `20261228062433_staff_only_logins.sql`. Members now require only business name/phone contact; there is no member portal or account creation/conversion UI. Existing administrator and staff access remains supported.

Confirmed finding and fix: hiding member options alone would leave older clients and existing tokens able to read records. The migration disables retained member account links, removes member read policies, denies member registration/conversion/reactivation, and keeps all Auth identities, business members, chit seats, lifts and financial entries. The frontend independently rejects legacy member roles and signs out newly authenticated identities without application permission. The Edge Function only accepts staff account operations and still checks the live admin allowlist.

Verification: all 60 tests across nine files passed with one worker, including PostgreSQL migration preservation and direct-API/RPC access denial, staff business operations and account boundaries, UI forms, password changes, and session persistence. TypeScript, production build and Deno function typecheck passed. Initial typecheck found unsupported test options and lint found a `prefer-const` declaration; both were corrected and their reruns passed. The final endpoint fixture was also checked with all eight endpoint tests passing. Earlier migration tests intentionally exercise historical versions; `tests/staff-only.test.ts` applies the complete current migration chain and verifies the final access model.

Release blocker: the new migration must be applied in the hosted SQL Editor before publication; code preparation does not change the hosted database. No hosted migration, Auth deletion, deployment or live smoke test was performed for this change. Follow [staff-only setup](staff-only-setup.md) for UI-only publication and smoke checks. No unresolved high-risk exception is accepted by this change. Supabase Auth identities are retained rather than banned; current application permissions deny retired member identities. Previously downloaded information is outside the scope of revocation.

The sections below record earlier delivery stages and should not be read as the current member-login requirement.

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
