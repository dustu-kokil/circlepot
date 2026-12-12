# Deploy CirclePot on Vercel

The production deployment is the public CirclePot website and authenticated workspace. Payments use Stellar Testnet USDC. Gaian and Fystack settlement remain gated until the provider checks pass.

## 1. Prepare the repository and project

Review the website branch and wait for the three GitHub checks before merging to `main`. Import `dustu-kokil/circlepot` in Vercel and set its production branch to `main`. Use the repository root, Next.js, and Node.js 24.x. `vercel.json` runs `npm ci` and `npm run build`. Choose the stable production domain in the Vercel project settings. Use that exact hostname for sign-in and the scheduled job webhook. [Vercel project configuration](https://vercel.com/docs/project-configuration) · [Git deployments](https://vercel.com/docs/git)

## 2. Set Vercel Production environment variables

In **Project Settings → Environment Variables**, assign these values to the **Production** environment. Redeploy after changing a value so the new deployment receives it. Use a separate Supabase project for previews that need a functional workspace. [Vercel environment variables](https://vercel.com/docs/environment-variables)

| Variable | Production value |
| --- | --- |
| `APP_BASE_URL` | The exact stable HTTPS origin, such as `https://your-project.vercel.app`. Use the same hostname visitors and Cron will use. |
| `NEXT_PUBLIC_SUPABASE_URL` | The URL of the Supabase project used by this deployment. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | The publishable key from that same Supabase project. |
| `DATABASE_URL` | The project's Postgres **Transaction pooler** URL on port `6543`, using the dedicated `circlepot_runtime` login. Mark it as sensitive in Vercel. |
| `JOB_TICK_SECRET` | A random secret of at least 32 characters. Use the same value in the operator environment for scheduler setup. |
| `STELLAR_HORIZON_URL` | `https://horizon-testnet.stellar.org` |
| `STELLAR_AUTH_SIGNING_SEED` | A dedicated, unfunded Ed25519 Stellar secret seed for login challenges. Store it as a sensitive server-only variable. Use a different seed for each environment. |
| `SOROBAN_RPC_URL` | `https://soroban-testnet.stellar.org` |
| `USDC_ISSUER` | The Circle Testnet issuer listed in `.env.example`. |

Keep `DATABASE_MIGRATION_URL` in the operator environment for migrations and scheduler setup. Use the direct or Session pooler connection with a migration account. CirclePot verifies the Supabase certificate and hostname for both connections. The legacy simulation endpoint is disabled in hosted builds. The Gaian keys and user ID are used by local sandbox diagnostics. [Supabase database connections](https://supabase.com/docs/guides/database/connecting-to-postgres) · [Supabase TLS](https://supabase.com/docs/guides/platform/ssl-enforcement)

## 3. Configure OAuth and apply migrations

1. In **Supabase → Authentication → URL Configuration**, set the production **Site URL** to `APP_BASE_URL` and add `APP_BASE_URL` followed by `/auth/callback` to **Redirect URLs**. Keep the local callback in the allowlist for development. [Supabase redirect configuration](https://supabase.com/docs/guides/auth/redirect-urls)
2. In **Supabase → Authentication → Sign In / Providers → GitHub**, use the GitHub OAuth client ID and secret. The GitHub OAuth app's **Authorization callback URL** is the provider callback shown in Supabase, typically `https://<project-ref>.supabase.co/auth/v1/callback`. After GitHub authorization, Supabase sends a code to the app callback configured in step 1. CirclePot exchanges that code for a session. [Supabase GitHub configuration](https://supabase.com/docs/guides/auth/social-sign-in/auth-github)
3. Create an ignored `.env.release.local` file for the operator. Fill it with the Vercel Production values and `DATABASE_MIGRATION_URL`. Check the target project and apply the migrations before opening the deployed workspace.

```powershell
node --env-file=.env.release.local scripts/workspace-check.ts
node --env-file=.env.release.local scripts/migrate.ts
node --env-file=.env.release.local scripts/workspace-check.ts --after-migrate
```

Apply `0005_workspace_preferences` before deploying the expanded dashboard. Existing circles stay off Explore by default. The migration also adds saved email preferences and optional passport sharing. The migration check confirms both connections can reach the release schema and that GitHub is enabled. In Supabase Table Editor, select `circlepot` to inspect the tables.

Apply `0006_stellar_wallets` before deploying the Stellar wallet and payout flow. Follow the [Testnet pilot runbook](./stellar-testnet-pilot.md) to verify the complete path with test funds.

Apply `0007_wallet_auth` before enabling wallet sign-in. The login seed signs off-chain [Stellar SEP-10 challenges](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0010.md). Keep GitHub enabled while existing members link wallets. Wallet-only accounts depend on access to the same signing key.

Create the application login with a migration account after applying the migrations. In `psql`, set the password interactively using `\password circlepot_runtime`.

```sql
CREATE ROLE circlepot_runtime LOGIN NOINHERIT;
GRANT USAGE ON SCHEMA circlepot TO circlepot_runtime;
GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA circlepot TO circlepot_runtime;
GRANT DELETE ON circlepot.runtime_check_hours, circlepot.demo_sessions TO circlepot_runtime;
```

Use `circlepot_runtime.<project-ref>` as the Transaction pooler username and URL-encode its password in `DATABASE_URL`. Keep `circlepot` out of the Supabase Data API exposed schemas. When a migration adds a table, grant the runtime role the operations that the app needs on that table. [Supabase pooler role format](https://supabase.com/docs/guides/database/connecting-to-postgres)

Run the production configuration check before deploying. It checks the HTTPS callback origin, confirms the runtime role has no administrator privileges, and verifies that the Data API's `anon` and `authenticated` roles have no access to the workspace schema.

```powershell
node --env-file=.env.release.local scripts/workspace-check.ts --production
```

## 4. Deploy and verify

Deploy the reviewed `main` revision through the Vercel dashboard. Use the stable production domain to run the smoke check. It verifies the connected workspace, sign-in and callback behavior, anonymous access restrictions, and the live Soroban result.

```powershell
$circlepotOrigin = 'https://your-project.vercel.app'
npm.cmd run release:smoke -- $circlepotOrigin
```

Open `$circlepotOrigin/circles` in a browser and complete GitHub sign-in. Follow `/guide` with three test accounts to create a circle, safely test one Testnet contribution round, and open its public audit separately. The `/proof` page verifies the deployed three-wallet approval example. A linked workspace payout requires its own funded round, verified custody, and an approved Gaian sandbox route.

## 5. Start scheduled Testnet checks

Enable Supabase Cron and `pg_net`, with Vault available to the migration connection. Once the production URL passes the smoke check, run the scheduler setup with `.env.release.local`. The script stores the origin and tick secret in Supabase Vault and schedules the authenticated `POST /api/internal/jobs/tick` every minute. The production alias must let Supabase reach that route over HTTPS. The route's bearer secret authenticates the job. [Supabase Cron](https://supabase.com/docs/guides/cron/quickstart) · [Supabase Vault](https://supabase.com/docs/guides/database/vault) · [Vercel deployment protection](https://vercel.com/docs/deployment-protection)

```powershell
node --env-file=.env.release.local scripts/scheduler.ts
```

After the first tick, confirm **Scheduled jobs** reports a passed check on `/status` and rerun the smoke check in scheduler mode:

```powershell
npm.cmd run release:smoke -- $circlepotOrigin --scheduler
```
