# Automatic Supabase function deployments

## What is ready

`.github/workflows/deploy-supabase-functions.yml` deploys local Edge Functions to the existing project **gkpubvbahshtqpjarmcw** on every push to `main`. It can also be started manually from GitHub's Actions page on `main`. Other branches do not deploy to production.

One-time setup needs **one repository secret**. The project reference is already set in the workflow; no project ID variable, database password, service-role key, SMTP service or new hosting service is required.

Administrator/staff email/password login remains unchanged. Staff login creation and password resets use User management. Members are simple name/phone business records, added under Members without login credentials. Apply the [staff-only migration](staff-only-setup.md) before publishing this change; routine member creation needs no deployment commands.

## 1. Add your working token in GitHub

1. Open the [vandana-chitti GitHub repository](https://github.com/ravikiranburugu/vandana-chitti).
2. Go to **Settings → Secrets and variables → Actions**.
3. Select **New repository secret**.
4. Name it exactly `SUPABASE_ACCESS_TOKEN`.
5. Paste the Supabase personal access token that successfully deployed `manage-accounts` to the chit project, then click **Add secret**. Do not use a publishable key, service-role key or database password.

Use a project-scoped token for **gkpubvbahshtqpjarmcw** with Edge Functions read/write access. Depending on the CLI's project/branch inspection calls, it may also need Projects/account-wide read and Production branches read. These scopes are separate from the underlying account's access: a scoped token cannot grant permissions its owner does not have. If reusing the previously successful token, do not replace it with the older token limited to the Virtual Labs project. The workflow injects this token directly on the ephemeral runner, avoiding the saved-login mismatch seen in local PowerShell.

Keep the secret only in GitHub Actions. It does not belong in Cloudflare's `VITE_` variables, committed files, chat messages, or command output. Update the same GitHub secret when rotating/renewing the token. GitHub conceals the value after saving.

## 2. Enable Actions if necessary

In **Settings → Actions → General**, confirm workflows are enabled. If the repository has an action allowlist, permit `actions/checkout`, `actions/setup-node`, `supabase/setup-cli`, and its dependency `oven-sh/setup-bun`. The workflow actions are pinned to verified full commit IDs, and Node comes from the existing `.nvmrc` (24). Do not grant workflow write permissions; this workflow needs only repository contents read access.

The workflow uses GitHub-hosted Linux runners. Public standard-runner usage and private repository allowances follow GitHub's plan rules. For the zero-cost requirement, review **GitHub account Settings → Billing and licensing → Budgets and alerts** and keep paid Actions overages disabled or blocked by an appropriate zero-spend budget. No paid Supabase branching is needed by this workflow.

## 3. Push the workflow and run it once

Commit and push the workflow, `supabase/config.toml`, and this documentation to `main` using your normal GitHub workflow. The push triggers the first run. These files were prepared locally; no commit or push was performed automatically.

Open **Actions → Deploy Supabase functions**, select the newest run, and watch:
1. **Check application and function code**: install locked dependencies, lint, TypeScript, tests, Deno-check all local function entrypoints, and production frontend build.
2. **Deploy functions to production**: validate the secret is present, install pinned Supabase CLI 3.8.0, and deploy local functions using API bundling. Docker is not needed on the runner.

Both jobs must finish successfully. A failed check prevents the deployment job. A missing secret produces a clear instruction rather than attempting an unauthenticated deployment. The token is scoped only to the deployment steps; it is not passed to npm scripts/tests.

For a manual retry, open **Actions → Deploy Supabase functions → Run workflow**, select `main`, and run it. After changing a repository secret, start a fresh run (or rerun the failed job). No PowerShell token prompt is needed.

## What still happens separately

- **Cloudflare** builds/deploys the frontend through its existing Git integration. This workflow does not control that deployment, so the two providers are not an atomic release. Cloudflare could publish frontend changes while the function job is still running or has failed. For incompatible frontend/backend changes, deploy a backward-compatible backend first or pause the frontend integration until the backend upgrade is verified.
- **Database migrations remain manual**. SQL files are exercised by local test databases during the test job; the workflow never runs `db push`, applies hosted migrations, seeds data, or deletes functions. Apply a required new migration once before pushing code that depends on it. Routine login/member creation requires no SQL migration.
- **Function runtime secrets** such as `ALLOWED_ORIGINS` stay in Supabase. The workflow neither recreates nor overwrites them.
- `supabase/config.toml` preserves `manage-accounts`' `verify_jwt = false`. Its handler still verifies the caller with Supabase Auth and checks the database admin allowlist. Future functions should use the secure default JWT setting unless their own authentication is deliberately implemented and reviewed.
- Local functions are deployed without `--prune`; remote functions absent from the repository are not automatically deleted.

## Troubleshooting and rollback

- **403**: confirm the GitHub secret contains the working chit-project token, the target project is included in its scope, and the token permits Edge Function deployment. Inspect the failed step and provider message; never print the token to debug it. Changing SQL admin/member rows does not fix platform token access.
- **Verification failure**: fix the reported lint, test, TypeScript, Deno or build issue, then push. Production function deployment is skipped.
- **Function deployed but account creation fails**: check the Supabase migration version, Auth provider configuration, allowed origin and function logs. A green deployment does not verify live staff login or business member creation.
- **Runtime regression**: revert the offending function/config commit and push the revert to `main`; wait for checks and deployment, then smoke-test. This does not revert database migrations or Cloudflare separately.
- **Token expired/revoked**: update `SUPABASE_ACCESS_TOKEN` under repository Actions secrets and run the workflow again.

## Release verification

Local checks passed: workflow validation with actionlint, Supabase configuration validation, lint, TypeScript, all 53 tests, the Deno function typecheck, and the production frontend build. These checks used Node 24 where required. They do not establish that GitHub can access the deployment token or that the hosted application works after deployment.

After a green deployment, confirm `manage-accounts` in Supabase has the new deployment and use dedicated test accounts in the hosted app to check administrator-created staff logins, password changes, name/phone member creation and old-member access denial. See [staff-only setup](staff-only-setup.md). Preparing these files does not publish them; a GitHub-hosted run and live Supabase deployment require your secret configuration and push.

Official references: [Supabase GitHub Actions deployment](https://supabase.com/docs/guides/functions/examples/github-actions), [GitHub repository secrets](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-secrets), [Supabase function configuration](https://supabase.com/docs/guides/functions/function-configuration).
