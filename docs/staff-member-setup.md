# Staff and member logins — upgrade and deployment

## What changed

| Role   | Login ID                  | Access                                                                                                          |
| ------ | ------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Admin  | Existing email + password | Business management, create/reset/enable/disable staff and member accounts                                      |
| Staff  | Email + password          | Same business operations as the existing admin workspace; cannot manage accounts or grant roles                 |
| Member | Phone + password          | Read-only view of their own active/completed groups, seats, contributions, payouts, pending and overdue amounts |

Existing `public.admins` entries continue to work. Administrators are still bootstrapped through Supabase; the app creates staff and member logins, not new administrators. One member account links to one existing member record and can view all seats held by that member. Draft groups are not exposed to members. Shared group schedules are visible, but other members' contact details, seats, transactions, lifting records and the business audit trail are not.

## 1. Apply the upgrade SQL in Supabase

Back up the database first. In SQL Editor, run the complete contents of `supabase/migrations/20261227082514_staff_member_access.sql` **once**, after the existing `001_chitti.sql` migration. The upgrade is wrapped in a transaction; if it fails, report the error rather than applying individual fragments. Do not rerun the initial migration on an existing database.

The upgrade creates the account registry and row policies, relocates the original financial engine into the non-exposed `private` schema, and changes the public RPC into a role-checked wrapper. Existing business records remain intact. The original function body is checked before replacing its admin guard; an unexpected original definition aborts the upgrade.

Verify in SQL Editor:

```sql
select tablename, rowsecurity
from pg_tables
where schemaname = 'public'
order by tablename;
```

All business tables, including `app_accounts`, must have RLS enabled. Keep only `public` exposed in Data API settings; never add `private` to exposed schemas. The existing publishable frontend key and the two `VITE_SUPABASE_*` variables stay the same.

## 2. Enable native phone/password authentication

In Supabase Auth providers/settings:

- Keep email/password login enabled for admins and staff.
- Enable phone authentication for member phone/password login.
- Keep public sign-ups and anonymous sign-in disabled.
- This application does not call sign-up, send SMS, or use phone OTP. Its server creates each phone account with `phone_confirm: true` after the admin verifies the identity offline. Do not enable paid SMS services for this flow. If the dashboard requires additional provider configuration, stop and verify the hosted provider behavior before enabling any paid service.
- Enable the Auth option requiring the current password when updating passwords, if offered. The app passes `current_password` and also reauthenticates before changing it. It never asks users to change their phone/email themselves.
- Existing email recovery URL settings should point to the actual Cloudflare production URL. Members without email use admin-assisted password reset; there is no phone-based automated recovery.

Official references: [phone/password authentication](https://supabase.com/docs/guides/auth/passwords), [server-side account creation](https://supabase.com/docs/reference/javascript/auth-admin-createuser), [password update](https://supabase.com/docs/reference/javascript/auth-updateuser).

## 3. Deploy the account-management Edge Function

The new account creation/reset endpoint executes on Supabase, **not in the static Cloudflare frontend**. Publishing GitHub changes to Cloudflare does not deploy it.

Function sources:

- `supabase/functions/manage-accounts/index.ts`: Supabase Auth and database adapter.
- `supabase/functions/manage-accounts/handler.ts`: authenticated admin-only request validation and orchestration.
- `supabase/functions/_shared/identity.ts`: shared phone/password validation.

Use the Supabase CLI from this repository (the commands/flags below were checked against the installed CLI help):

```powershell
npx supabase login
npx supabase functions deploy manage-accounts --remote=YOUR_PROJECT_REF --no-verify-jwt --use-api
```

`YOUR_PROJECT_REF` is the reference for the existing project, not a database password. This deploys only the function; it does not apply the SQL migration. Authentication/authorization are explicitly enforced inside the function using `auth.getUser(token)` followed by a live admin-allowlist check. `--no-verify-jwt` bypasses only the gateway's legacy JWT check, not the handler's verification. Do not remove that verification.

In Supabase **Edge Functions → Secrets**, set:

```text
ALLOWED_ORIGINS=https://YOUR-ACTUAL-CLOUDFLARE-HOSTNAME
```

Use the exact origin with no trailing slash or path. Multiple explicit origins can be comma-separated. Only add preview domains if intentionally authorized. With no matching origin, browser account-management calls return 403.

Hosted Supabase functions provide `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`; the runtime adapter uses them server-side. Verify their presence in the hosted environment. **Never put the service-role key in a `VITE_` variable, the browser, a committed file, or a Cloudflare build variable.** There is no new frontend secret.

## 4. Build/deploy the frontend on Cloudflare

Push the frontend code to the connected production branch after the SQL/function upgrade is ready. Keep build command `npm run build`, Node 24, and existing Supabase URL/publishable build variables. Review the build logs and open the production URL.

## 5. Use User management

1. Sign in using the existing administrator email and password.
2. Open **User management** in the sidebar.
3. To create staff: choose Staff, enter name, email, and an initial password of 12–128 characters.
4. To create a member login: first add the business member under Members; then choose Member in User management, select that record, and enter their phone and initial password.
5. Share the initial credentials privately. They are not sent automatically or retained in business tables. Members choose the Member login tab; staff/admin use Admin / staff.
6. Users change their own password under **Change password**, providing the current password and confirming the new one.
7. For a forgotten member password, verify their identity offline and use **Reset password** in User management. **Disable** immediately blocks further business reads/writes, including existing JWTs; it does not erase information already downloaded or revoke every Auth session.

Phone handling: ten-digit Indian mobile numbers beginning with 6–9 normalize to `+91`; international numbers must include a country code. Numbers must be unique for Auth accounts. A shared family number cannot identify two separate member logins. Member record selection is explicit; the app never guesses identity based on matching names or phone contact fields.

## Failure/recovery behavior

- User creation and database linking use separate hosted APIs. If linking fails, the function attempts to delete only the newly created Auth user. It does not delete an existing account or change an existing account's password on a duplicate creation attempt.
- If the response is lost, reload User management before retrying. An unlinked Auth user has no application role/data access. The database enforces unique member and login links.
- If cleanup cannot be confirmed, the error explicitly requires project-admin reconciliation. No automatic destructive retry is attempted.
- A reset that succeeds in Auth but fails to write its audit event returns an explicit partial-failure message. Verify the target account; do not assume the old password still works.
- Errors never include passwords or raw privileged provider responses. Audit events include user IDs/actions, not passwords.

## Verification required on the hosted project

The upgrade was tested locally using PostgreSQL (PGlite), mocked Auth/provider adapters, component tests, and Deno typechecking. These do not prove a particular hosted Auth configuration works.

Before releasing to members, use test accounts to verify: staff creation/email login; native phone member creation/login; current-password change and subsequent login with the new password; member A denied member B's records via direct API and RPC; member writes denied; staff user administration denied; disabled accounts denied; production origin accepted and unrelated origin rejected. Check Auth rate limits and provider settings. Delete test business data only through a reviewed process; do not use real accounts for trial-and-error configuration.

No live migration, function deployment, or production account creation was performed as part of this code change. No paid SMS, email, or hosting service was added.
