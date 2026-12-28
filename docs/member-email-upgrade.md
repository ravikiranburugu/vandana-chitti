# Member email login upgrade

> Historical guide. Member logins have been removed from the current scope. Follow [staff-only setup](staff-only-setup.md). This migration remains a prerequisite when installing the schema from scratch; do not follow the old member conversion flow for current deployments.

All roles now use a single email/password sign-in form. The account role selects the workspace automatically. Phone numbers remain contact details. Member privacy, seats, payments and password changes retain their existing rules.

## Existing project: run only the new migration

You have already applied the initial and staff/member migrations. **Do not rerun those files.**

1. Back up the database.
2. Open the existing Supabase project's SQL Editor and create a new query.
3. Copy the entire contents of `supabase/migrations/20261227182127_member_email_login.sql` and run it once.
4. If it fails, stop and share the error rather than executing individual fragments. The file runs in a transaction.

The migration permits member email identifiers, adds case-insensitive email uniqueness, requires a confirmed Auth email for new registrations, and adds a server-only conversion function. Existing phone accounts are preserved as `legacy_phone`; no email is invented and no account is deleted.

Verify account modes:

```sql
select role, login_type, count(*)
from public.app_accounts
group by role, login_type
order by role, login_type;
```

Brand-new projects must apply all three migrations in order: `001_chitti.sql`, `20261227082514_staff_member_access.sql`, then `20261227182127_member_email_login.sql`.

## Redeploy the backend and frontend

Preferred ongoing workflow: complete the [one-time GitHub Actions setup](github-actions-setup.md). Subsequent pushes to `main` deploy functions automatically after checks, using the stored repository secret. The PowerShell procedure below remains a manual fallback. Apply the required database migration first; Actions does not apply hosted SQL migrations.

Use the deployment token that successfully accessed the chit project explicitly for each deployment. The earlier secure deployment flow removes its temporary token afterward; a plain deploy command can otherwise reuse a saved CLI login scoped to a different project. The following prompt hides the token and avoids writing it into command history:

```powershell
Set-Location D:\Ideas\vandana-chitti
$chittiDeployToken = Read-Host "Paste the access token for the chit project" -AsSecureString
try {
    $env:SUPABASE_ACCESS_TOKEN = [System.Net.NetworkCredential]::new('', $chittiDeployToken).Password
    npx supabase functions deploy manage-accounts --remote=gkpubvbahshtqpjarmcw --no-verify-jwt --use-api
}
finally {
    Remove-Item Env:SUPABASE_ACCESS_TOKEN -ErrorAction SilentlyContinue
}
```

Keep `ALLOWED_ORIGINS` unchanged. The function still verifies every user JWT and checks the current admin allowlist independently of the legacy gateway JWT check. Never put a service-role key or deployment token in Cloudflare frontend variables.

Then push the frontend changes to the Cloudflare-connected production branch. No new build variables are required. The shared login form accepts email and password for every role.

The function creates staff and member Auth accounts using `email` and `email_confirm: true`. Verify each email with the account holder before saving. No invitation is sent automatically. Initial passwords remain private and 12–128 characters.

## Convert any existing phone-based members

1. Sign in as admin and open **User management**.
2. Find accounts marked **Needs login email** and click **Set login email**.
3. Enter the member's actual email and save.
4. Tell the member their email login ID. Their existing password, user ID, linked member record, seats, payments and enabled/disabled status are preserved.
5. Test email login and password change in a separate private browser window. Do not delete or recreate the old account.

If no phone accounts were created, nothing needs conversion; create new Member accounts with email normally.

Auth and PostgreSQL are separate calls. If the Auth email update succeeds but the registry update fails or its response is lost, reload accounts and retry the **same email**. The conversion is idempotent for the same target and email. A confirmed matching Auth email is required before the database accepts the conversion. The operation never resets passwords or deletes an existing user. Arbitrary changes to already-converted email IDs are outside this conversion action.

## Auth configuration and testing

Keep email/password enabled and public sign-ups disabled. All roles can use email recovery subject to SMTP delivery and rate limits; admin-assisted password reset remains available.

After every `legacy_phone` member has been converted, disable the Phone provider in Supabase Auth. The new frontend already rejects phone login; disabling the provider also prevents native phone authentication through retained old Auth phone identities. Do not delete Auth users or phone contacts. If another app shares the project and needs phone authentication, review that dependency first.

Local tests cover migration preservation, contact preservation, normalized/unique emails, confirmed Auth identity checks, conversion, role/read isolation, disabled accounts, password changes and partial failures. Hosted Auth conversion, email recovery and production deployment still need verification. No hosted migration, function redeployment or GitHub push was performed automatically for this change.
