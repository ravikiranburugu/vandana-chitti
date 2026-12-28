# Architecture and delivery decisions

## Architecture Summary

React + TypeScript static web client, built with Vite, connected to Supabase Auth and PostgreSQL. Prepare Cloudflare Pages hosting using its free subdomain. No paid services, automated messaging, or payment gateway are required. Free-tier quotas and inactivity policies still apply; permanent zero-cost availability cannot be guaranteed by this application.

## Stack Decision

Stable package versions were resolved from npm at implementation time and pinned in package.json/package-lock.json. React handles the UI; TypeScript checks contracts; PostgreSQL enforces financial rules. Latest is not a substitute for verification: run all checks before dependency upgrades. Node >=22.18 is required by installed tooling. Initial Node 22.16 runs emitted engine warnings; final checks used temporary Node 24.24.0 without changing the system installation.

## Application Structure / Frontend Goal

- `src/App.tsx`: invite-only login, recovery, dashboard, groups, members, reports, activity, and entry dialogs.
- `src/domain.ts`: exact money parsing, contribution transitions, arrears, CSV escaping, and cash totals.
- `src/api.ts`: database commands and authenticated snapshot loading. No service-role secrets.
- `src/demo.ts`: explicitly read-only, fictional in-memory sample. It never writes to the database.
- `src/styles.css`: responsive desktop/mobile layout, focus styles, print receipts, loading/error/empty states.
- Component plan: shared labelled fields, badges, metric cards, group tables, transaction tables, and modal entry forms. Client page navigation is in-memory; no server routing is required.

## Data Model / Backend Goal

- Admin allowlist references Supabase Auth users; administrators share one business workspace.
- Members have a name and optional phone. Member contact data is private.
- A group has value, seat/month count, start month, fixed contribution rates, and draft/active/completed status.
- Seats reference a member and a group; the same person may hold multiple independent seats.
- Months reference a group, sequence number, date, and editable scheduled payout.
- Lifts bind one seat to one month; both are unique. One seat lifts once, one recipient per group month. Duration equals seat count.
- Entries are immutable collection/payout/expense/funding records with actual date, method, reference, and optional reversal link.
- Audit records include actor, action, details, and database time. Idempotency records protect identical retries.
- Amounts use integer paise bounded to ₹1 crore per transaction. Group values are ₹1/₹2/₹5 lakh; counts are 10/20/30.

## Confirmed Business Rules

- After-lifting rate applies starting in the lifting month, per seat.
- Collection window is the 5th through the 10th inclusive; unpaid instalments become overdue on the 11th.
- Payouts are scheduled on the 10th. Actual dates are recorded honestly; early/late records are permitted.
- Saved group payout amounts are admin-entered/editable and are never overwritten by a preview. The separate Chit planner uses the user-approved automatic rule documented in chit-planner.md for all nine amount/duration combinations.
- Partial payments and partial payouts accumulate toward the relevant seat/month amount.
- Selecting a recipient does not post a payout. A recorded payout may not exceed its schedule.
- Cash = collections + funding − actual payouts − expenses. This is cash balance, not an assertion of earned profit.
- A sample preset explicitly supplies the uploaded 20-month schedule.

## API Contracts / Integration Plan

- Supabase Auth: password sign-in, invite/admin-created accounts, password recovery.
- `read_state()` returns an authorized, consistent JSON snapshot of business tables.
- `admin_command(action, payload, request_id)` validates allowlisted operations atomically. Supported actions: member, group, seat, remove_seat, activate, schedule, lift, entry, reverse, complete.
- Every successful command appends an audit record and request token. Same token+actor+payload is a no-op on retry; different content is rejected.
- Errors roll back all changes. Concurrent admin commands are serialized using a transaction advisory lock to protect limits and recipient selection.
- No bank/UPI API integration: references represent manual records only.

## Auth and Permissions

- Only administrators and active staff sign in with email/password. Members are name/phone business records, without login creation or a portal. The staff-only migration retires earlier email/phone member access; preserved Auth identities have no application access. See staff-only-setup.md for the dashboard-only deployment steps.

- Public sign-up must be disabled in Supabase. An Auth account alone grants no data access. Existing admins use `public.admins`; active staff use `public.app_accounts`. Retained member account rows are inactive and cannot be re-enabled through account-management RPCs or the function. New account registration accepts only staff with no member link.
- Row-level security is enabled for every business table. Admins/staff can manage business records through transactional RPCs; only admins manage staff accounts. Members cannot read or change business data, including through old tokens and direct table APIs. Browser roles cannot directly insert/update/delete business tables, role links, or the admin allowlist.
- Privileged commands check live role permissions, use an empty search path, and validate cross-group references with composite foreign keys. `read_state()` now uses invoker security so the same row restrictions apply to snapshots and direct API reads. The original financial engine is private and cannot be called directly by browser roles.
- Supabase persists sessions in browser localStorage and automatically renews tokens. The app waits for the initial Auth event before showing sign-in, then fetches current database access and records. Sign-out clears the session and workspace; business records are not persisted by the app. Users should sign out on shared devices.
- Client forms improve usability; database constraints and commands enforce financial and permission rules independently.
- Frontend deployment uses security headers and a restrictive CSP. Only the public Supabase URL and publishable key belong in frontend variables.

## Deployment Plan

Build command `npm run build`, output `dist`, Node 22.18+ (Node 24 LTS recommended), Cloudflare Pages free subdomain. Configure the two public environment variables. Apply the migration to a new Supabase project, disable sign-ups, create the admin, configure site/recovery URL, and add the admin allowlist entry. No deployment or external database provisioning was performed during implementation.

## Technical Risks / Explicit First-Release Decisions

- Free Supabase may pause after low activity, does not include managed backups, and has resource limits. Maintain encrypted/offline database exports; test restore before real money tracking.
- Full snapshots suit a small initial business. Introduce paginated reporting and server aggregates before the data volume outgrows a small admin workspace.
- Membership/contribution rules lock on activation. Payout edits lock after a lift or any month transaction. Lifts are permanent in this release; corrections require a reviewed migration, not silent UI edits.
- Recipient selection follows month order. This avoids inserting a historical recipient without considering existing accounting.
- After-lifting contribution must be >= before-lifting contribution. This validation follows the sample; a different business model needs revised overpayment handling.
- Completion requires every seat to lift and every collection and payout to be settled; completed groups are read-only.
- Overpayments are rejected rather than held as unallocated credit. Collections may be recorded outside the collection window to preserve actual payment history.
- An explicit commission calculation rule was not provided. Commission paid can be recorded as an expense; opening funds are recorded as funding. No automatic profit distribution is inferred.
- JSON record export is for inspection/safekeeping and is not a one-click database restore. Recovery uses verified PostgreSQL backups.

## Testing Needs / Accessibility and UX Checks

Run lint, TypeScript, unit tests, PostgreSQL engine integration tests, build, browser desktop/mobile navigation, and dependency audit. Integration tests simulate Supabase Auth using PGlite PostgreSQL; hosted Auth, email delivery, deployed headers, and external database configuration still require live verification.

## Approval Gate / Next Handoff

The user's clarified requirements authorize this implementation. No new paid services are authorized. Production use requires configured accounts, verified recovery, and hosted access tests; no security exception has been accepted. Continue security-reviewer and release verification before deploying.
