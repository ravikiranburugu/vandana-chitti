# Member editing and group sections

Members now have an **Edit** action in the member directory. Administrators and active staff can correct a name or phone number, including clearing the optional phone field. This updates the existing member ID; seat assignments and financial transactions are retained. The database records the old and new contact details in the audit log. Members still have no application login.

Each chit group has three tabs:

- **Overview:** chit value, duration, lifecycle actions, contribution rates, cash balance and seat count. Transaction history is collapsed below the summary; expand it when needed. Export ledger includes all transactions for that group.
- **Monthly schedule:** select a month to see its instalment, scheduled payout and recipient. Edit eligible payouts, select recipients and record transactions here. Expand the full monthly schedule for a table of every instalment.
- **Seats & collections:** draft groups show seat membership with add/remove actions and activation review. Active/completed groups show one month's seat contributions, receipts and pending amounts. The selected month is shared with Monthly schedule. Completed groups remain read-only.

## One-time Supabase setup, using the dashboard

For an existing project that already applied `20261228062433_staff_only_logins.sql`:

1. Open your [Supabase project](https://supabase.com/dashboard/project/gkpubvbahshtqpjarmcw) and choose **SQL Editor → New query**.
2. Open [the member edit migration](../supabase/migrations/20261230174758_edit_member.sql) in your editor. Copy the entire file into the SQL query.
3. Click **Run** and wait for success. This adds the edit command without changing existing financial records. If it fails, retain the exact error for diagnosis before proceeding.
4. Commit and push the application changes using your Git UI. In Cloudflare, confirm the production deployment succeeds for that commit.

Apply only this new migration to an up-to-date project. Do not rerun the initial migration or paste a combined historical SQL file. A new database must apply all migration files in filename order. The GitHub function deployment workflow does not apply SQL migrations. This change requires no new Supabase Auth settings, Edge Function code, secrets or environment variables.

## Test in the application

1. Sign in as an administrator or active staff member. Open **Members → Edit**, correct a test member's name/phone, save and refresh. Verify the updated information remains.
2. Open a chit containing that member and verify their existing seats, collections and pending amounts remain attached. Confirm no new Auth user was created.
3. Open **Overview**. Review its four figures and expand transaction history. Check the group CSV export if needed.
4. Open **Monthly schedule**, select another month, then open **Seats & collections**. Confirm the same month remains selected. Use test records to verify a partial collection, receipt and payout flow.
5. In a draft group, verify seat add/remove and activation review. In a completed group, confirm record/change actions are disabled.

The local automated tests simulate Auth identities and run migrations in PostgreSQL via PGlite. They do not verify your hosted project's migration status or a deployed staff session. Apply the SQL and run these UI checks before using the release with live records.
