# Vandana Chitti

Admin workspace for chit groups, members/seats, collections, lifting, payouts, receipts, arrears, cash reconciliation, and history.

**Chit planner:** open the sidebar's Chit planner, select ₹1/₹2/₹5 lakh and 10/20/30 months, then click **Show schedule**. No manual amount entry is needed. The approved rule calculates the monthly contribution as amount ÷ months, adds 20% from the lifting month, starts payouts at amount minus one monthly contribution, and increases each payout by the difference between the two rates. Monthly rates are rounded to paise before applying the increments. This reproduces the supplied ₹1 lakh/20-month sample exactly. The planner does not save or change business records.

Administrators create **staff email/password logins**. Members are business records with a name and optional phone contact; they do not sign in. Admins and staff manage members, chit seats, collections and payouts. **Existing installations must follow the [staff-only upgrade](docs/staff-only-setup.md): apply the new migration once in the Supabase SQL Editor, then publish the function and frontend changes.** Existing member access is disabled while member records and financial history are preserved.

## Automatic function deployment

Follow the [one-time GitHub Actions setup](docs/github-actions-setup.md): save your working Supabase deployment token as the repository Actions secret `SUPABASE_ACCESS_TOKEN`, then push to `main`. The included workflow checks the app and function code before deploying Edge Functions to the existing chit project. No repeated local Supabase deployment commands are needed. Database migrations and Supabase runtime secrets remain separate; email/password login is unchanged.

## Local development

Use Node 22.18+ (Node 24 LTS recommended) and npm.

```powershell
npm ci
Copy-Item .env.example .env
npm run dev
```

Without environment configuration, login stays disabled and the fictional, read-only sample workspace is available. No demo data is written to Supabase. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` to enable real login. Never put a service-role key or database password in a VITE variable.

```powershell
npm run lint
npm run typecheck
npm test
npm run build
npm run preview
```

## Database and admin setup

1. Create a new Supabase **Free** project. Do not apply this initial migration to an existing application database.
2. Apply `supabase/migrations/001_chitti.sql` using the Supabase SQL editor or migration tooling.
3. Disable public sign-ups in Auth settings. Create/invite an administrator in Auth and use a strong password. Configure Auth rate limits and the exact site/recovery redirect URL.
4. Add the Auth user's actual UUID to the admin allowlist using the SQL editor:

```sql
insert into public.admins(user_id) values ('YOUR-ACTUAL-AUTH-USER-UUID');
```

5. For a new installation, apply the remaining migrations in filename order, including `20261228062433_staff_only_logins.sql`, then deploy the function. See the [staff-only setup](docs/staff-only-setup.md). Existing installations apply only migrations not already run. Existing admins remain in the allowlist; staff permissions use the account registry.
6. Configure the public frontend variables and restart/rebuild. Sign in as the admin. An authenticated account without an admin allowlist entry or active linked application account cannot access business records.
7. Verify password recovery/email delivery with the configured email provider. Free/default email service limits must be checked before use.

Supabase persists sessions in browser localStorage and restores them after refresh, with automatic token renewal. The app waits for restoration before showing sign-in and reloads current permissions and business records before displaying the workspace. Sign out on shared devices. This is a single-business workspace; approved admins and active staff share business management access. Only admins manage staff accounts. Members have no application access.

## Operating workflow

1. Add members. Use **Members → Edit** to correct existing names/phone numbers while retaining their seats and payments. The same member may own multiple seats. Apply the [member edit migration](docs/member-edit-and-group-tabs.md) before publishing this update.
2. Create a draft group with 10/20/30 seats and ₹1/₹2/₹5 lakh value. Enter contribution rates and every payout explicitly, or use the labelled ₹1 lakh/20-seat sample preset.
3. Open the group. **Overview** holds its summary, **Monthly schedule** holds instalments/payouts, and **Seats & collections** holds draft membership or the selected month's seat balances. Add all seats, review the schedule, and activate. Membership and contribution rates then lock.
4. Choose recipients in month order. Each seat lifts once. Selection is permanent in this release and changes the seat contribution starting in that month.
5. Record actual collections (including partial payments), payouts, expenses/commission paid, and opening/additional funding. Actual payments may be late; the schedule remains the 5th–10th for collections and the 10th for payout. Overpayments and future-dated actual transactions are rejected.
6. Print collection receipts, inspect member ledgers/arrears, and export CSV or all records as JSON. Corrections use a reversal plus a replacement entry.
7. Complete only after all seats have lifted and every due/payout is settled. Completed groups are read-only.

Cash balance is collections + funding − payouts − expenses. It is not earned profit and does not remove future obligations.

## Zero-cost deployment target

Cloudflare Pages: connect this repository, set build command `npm run build`, output folder `dist`, and build Node version 24. Use the included free `pages.dev` subdomain. Set both VITE variables in the build environment. `public/_headers` supplies security headers in the production output. Vercel Hobby is unsuitable for this commercial application under its personal/non-commercial restriction.

Supabase Free supplies database/auth within its quotas; it may pause after low activity and does not include automatic managed backups. Keep both services on free plans and do not enable paid upgrades. Free service policies/quotas can change and zero cost cannot guarantee uninterrupted service.

No site, database, or administrator has been provisioned or deployed by this repository change.

## Backup and recovery

Use Reports → Export all records for a readable snapshot and CSV exports for reconciliation. These exports contain private data; store them securely. They are **not** a database restore format.

Before live use, set up regular PostgreSQL backups using Supabase's documented database export/CLI process and test a restore into a separate project. Keep Auth/admin recovery arrangements separately; business table JSON does not back up passwords or hosted Auth configuration. No one-click restore/import is implemented.

## Verification and limitations

Tests cover calculation boundaries and run the migration/commands in a real local PostgreSQL engine (PGlite), with Supabase Auth identities simulated. This does not verify hosted Auth, email, remote database configuration, or deployed headers. See [architecture](docs/architecture.md), [requirements](docs/requirements-plan.md), and [verification/security review](docs/verification.md) for implementation decisions and release blockers.
