# Staff-only login and simple members

Only administrators and active staff can use the application. Administrators create staff email/password logins under **User management**. Both administrators and staff add business members under **Members → Add member** using a full name and optional phone number. No member email, password, invitation or Auth account is needed. A member can still hold multiple chit seats.

## One-time Supabase change using the UI

For an existing installation that already applied the initial, staff/member and member-email migrations:

1. Open the [existing Supabase project](https://supabase.com/dashboard/project/gkpubvbahshtqpjarmcw).
2. Open **SQL Editor → New query**.
3. Open `supabase/migrations/20261228062433_staff_only_logins.sql` from this repository. Copy the entire file into the query editor.
4. Run the query once. Wait for success before publishing code that depends on it. If it fails, stop and report the exact error; do not rerun earlier migrations or apply fragments.
5. Open **Table Editor → public → app_accounts**. Any retained rows with `role = member` must have `active = false`. Existing staff rows keep their previous enabled/disabled state. Administrators stay in `public.admins`.

For a brand-new database, run all migration files once in filename order. The staff-only migration depends on `001_chitti.sql`, `20261227082514_staff_member_access.sql` and `20261227182127_member_email_login.sql`. The later [member editing update](member-edit-and-group-tabs.md) requires its own migration after this one. Do not rerun migrations already applied to an existing project.

The new migration disables old member access, removes member read policies, restricts registration and account-management operations to staff, and rejects the old member-email conversion operation. It does not delete Auth identities, business members, seats, collections, payouts, or historical audit entries. Existing member sessions lose business access immediately when the migration commits. Previously downloaded information cannot be removed from another device. Supabase Auth identities are retained; application permission checks deny their use in this app rather than deleting their credentials.

## Publish using GitHub and Cloudflare UI

1. Commit/push the prepared changes using your usual Git UI.
2. In GitHub, open **Actions → Deploy Supabase functions**. Verify both jobs succeed. This deploys the updated `manage-accounts` function; no local Supabase command is needed.
3. In **Cloudflare → Workers & Pages → vandana-chitti**, confirm the production build/deployment uses the new commit and succeeds. Cloudflare and Supabase deployments run separately.
4. Keep the existing frontend URL/key, Auth settings and `ALLOWED_ORIGINS`. This feature requires no new environment variable or secret. `ALLOWED_ORIGINS` must remain the exact application origin without a trailing slash.

The GitHub workflow does not apply hosted SQL migrations. Publishing only the frontend does not remove old database member permissions. Apply the migration first, then publish. The updated backend continues to accept staff operations from the older frontend during the transition.

## Test through the application UI

1. Sign in as an administrator. Open **User management**: the form is **Create a staff login** with staff name, email and initial password. There is no member account-type selector or member-email conversion action.
2. Create a dedicated test staff account, sign in separately, and refresh. Confirm its workspace restores and User management is not available to staff.
3. Open **Members → Add member**, enter name/phone and save. Confirm it appears in the member directory. No Auth user should be created by this operation.
4. Open a draft chit and add the member as a seat. Multiple seats for the same member remain supported.
5. Verify staff password change, administrator-assisted password reset, disable and enable using test staff accounts.
6. If old member credentials exist, try signing in with them in a separate browser session. They must not open a workspace. Do not delete/recreate the business member to test this.

## Security review and release boundary

The migration is required to enforce staff-only access against older clients and direct Data API requests. UI removal alone is insufficient. Tests cover preservation of existing business records, old-member token denial, staff account creation and business operations, disabled staff, member reactivation/registration denial, and the prohibition on staff granting roles. The server continues to verify caller tokens and the current administrator allowlist; no permissions come from user-editable metadata.

No production SQL, account deletion, token revocation or deployment is performed by preparing these files. A hosted smoke test remains required after publication. Do not roll back only the SQL to restore member access; reverting the access policy is a separate product/security decision. Coordinate any frontend/function rollback through the existing Git UI and rerun the staff/admin checks.
