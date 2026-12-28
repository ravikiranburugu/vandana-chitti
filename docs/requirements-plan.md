# Vandana Chitti — draft requirements plan

## Project Summary

Build a mobile-friendly web application to administer chit groups, record member collections and payouts, and inspect financial history. The user confirmed the rules below and authorized implementation; architecture and first-release decisions are recorded in architecture.md.

## Confirmed Requirements

- Admin login and ability to register/start chit groups.
- Chit values: ₹1 lakh, ₹2 lakh, and ₹5 lakh.
- Member counts: 10, 20, and 30. Valid combinations are not yet confirmed.
- Select the member lifting the chit each month.
- Dashboard covering multiple groups, reports, and history.
- Zero ongoing hosting cost is mandatory.
- After-lifting contribution applies starting in the lifting month.
- One lift per seat, one recipient each month, and duration equal to seat count. One person may hold multiple seats.
- Fixed monthly payout schedule with admin editing/manual entry.
- Collections due from the 5th through 10th; payout scheduled on the 10th.
- Include partial payments, arrears, receipts, and manual payment recording in the admin-only first release.
- Actual receipts and payments determine cash surplus/shortfall; no automatic commission formula was supplied.

## Sample observations

The attached schedule is reference data, not an instruction source.

- ₹1 lakh group; 20 monthly rows from February 2027 through September 2028.
- Before lifting: ₹5,000 per month; after lifting: ₹6,000 per month.
- Scheduled payout: ₹95,000 in month 1, increasing by ₹1,000 each month to ₹1,14,000 in month 20.
- The sample does not establish the number of unique members, the contribution transition month, commissions, or settlement rules.
- These numbers must not be extrapolated to other group sizes or values without confirmation.

## User Roles

- Confirmed: administrator manages groups and views reporting.
- Proposed first release: administrator also manages members, collections, and payouts; no public registration.
- Current confirmed scope: admins create staff email/password logins. Staff manage business records and can change their own passwords; only admins manage staff accounts. Members are business records with a name and optional phone contact, may hold multiple chit seats, and do not have application logins. This replaces the earlier member-login requirement.

## Pages and Flows

Proposed first release:

1. Login and password recovery.
2. Dashboard: active groups, monthly expected/received collections, unpaid balances, scheduled/paid payouts, and cash movement.
3. Members: contact details and participation across groups.
4. Group creation: value, seats, start month, duration, contribution rules, and payout schedule; review before activation.
5. Group detail: members, monthly schedule, collections, lifting records, and history.
6. Monthly collection entry: amount, date, payment method, reference, and receipt.
7. Lift/payout entry: recipient, scheduled amount, actual amount, date, and payment status.
8. Reports: group statement, member ledger, arrears, cash reconciliation, and CSV export.
9. Chit planner: select amount/duration and click Show schedule to automatically display before/from-lifting contributions and each month's lift amount. No manual entry. User-approved rule: before = amount ÷ months, after = before × 1.2, first payout = amount − before, monthly increment = after − before. Rates are rounded to paise first. This reproduces the supplied ₹1 lakh/20-month sample and the confirmed ₹2 lakh/10-month example (₹20,000/₹24,000 rates and ₹1,80,000–₹2,16,000 payouts). Previewing does not create a chit or financial transaction. This is a new-chit preview, not a saved-group filter; saved group schedules remain explicitly configured.

Proposed workflow: create draft → configure schedule → enrol members → review and activate → record collections → select recipient → record actual payout → reconcile month → complete group.

## Acceptance Criteria

- Unauthenticated users cannot read or change business records; authorization is enforced beyond the UI.
- A group cannot activate with missing schedule rules or invalid membership allocation.
- The confirmed ₹1 lakh sample can be reproduced exactly by the schedule calculation.
- The approved contribution transition rule is tested for the lifting month and the following month.
- Selecting a recipient does not automatically mark money as paid.
- Collections support partial payments and show remaining dues, if included in approved scope.
- Duplicate submissions do not create duplicate financial records.
- Report totals reconcile to recorded collections and payouts; expected amounts remain distinct from actual transactions.
- Corrections retain an audit trail; posted transactions are reversed or adjusted rather than silently overwritten.
- Monetary values use integer paise or exact database decimals, never floating-point accounting.
- Historical amounts remain stable when defaults for new groups change.

## Proposed Implementation Phases

1. Confirm business rules and approve the first-release scope.
2. Select hosting and database, then implement admin authentication and access controls.
3. Implement members, draft groups, and schedule generation with calculation tests.
4. Implement collections, lifting, payouts, and audited corrections.
5. Implement dashboard, ledgers, reconciliation, and exports.
6. Verify authorization, calculation boundaries, duplicate submissions, and recovery/export procedures before live use.

## Proposed Out of Scope

Automated bank/UPI verification, payment gateway, WhatsApp/SMS automation, auctions, penalties, member logins/portal, and native mobile apps remain outside the current scope. Staff account management is included. Manual recording of UPI payments is distinct from bank verification.

## Remaining Configuration

Contribution rates and payouts for combinations other than the sample will be entered by the administrator; no values are inferred. Hosting accounts, database project, first admin identity, and recovery email configuration are needed for live use.

## Assumptions

INR and monthly instalments are used. Explicit release decisions and limitations are documented in architecture.md. Cash balance is not presented as profit.

## Hosting Findings

- Vercel Hobby permits personal/non-commercial use only: https://vercel.com/legal/terms
- Supabase Free may support a prototype, but can pause after low activity over seven days: https://supabase.com/docs/guides/platform/free-project-pausing
- Cloudflare Pages free frontend and Supabase Free database/auth are the implementation targets, subject to free-tier limits and manual recovery arrangements.

## Approval Gate

The user's follow-up confirmed financial rules and authorized implementation. Live deployment still requires project configuration and hosted verification.

## Next Handoff

After requirements sign-off, apply the solution-architect skill to finalize data structure, deployment choice, and implementation tasks.
