# CirclePot

CirclePot is a testnet prototype for rotating savings circles. Members contribute test USDC on Stellar, approve the scheduled payout, and follow its progress through a public audit trail. The project targets the Build Your Bridge 2026 Stellar Payments track.

## Start here

| Document | What it owns |
| --- | --- |
| [Implementation plan](docs/implementation-plan.md) | The 10–20 December build schedule, first tasks, milestones, and release gates |
| [Product requirements](docs/product.md) | MVP scope, member journeys, screens, and acceptance criteria |
| [Stack decisions and research](docs/stack-decisions.md) | Selected stack, free-tier limits, alternatives, and primary sources |
| [System architecture](docs/architecture.md) | Runtime, module boundaries, payout sequencing, recovery, and security |
| [Data model and API](docs/data-and-api.md) | Data ownership, state transitions, routes, and implementation contracts |
| [Integration runbook](docs/integrations.md) | Stellar, Fystack, and Gaian setup, probes, and fallbacks |
| [Verification and demo](docs/verification-and-demo.md) | Test cases, demo walkthrough, and submission checklist |

## Run the local prototype

With Node.js 24 installed, run these commands from the repository root.

```powershell
npm.cmd ci
npm.cmd run dev
```

Open [localhost on port 3000](http://127.0.0.1:3000). The demo starts with An’s contribution already recorded. Record Linh’s contribution, switch to Minh and contribute, then approve from two different member profiles. Switch to An to run the simulated payout. Open the public audit or go to the next round from the payout tracker.

The demo saves each browser session to local SQLite under `.circlepot/`. All payments, signing, and provider results are simulated. The member selector represents demo identities. Set up the separate Phase 2 workspace for Supabase sign-in and circle creation.

## Run the Phase 2 workspace

1. Create a Supabase development project and follow the [GitHub sign-in setup](docs/integrations.md#enable-github-sign-in-in-supabase). GitHub redirects to the Supabase provider callback. Supabase redirects back to the app callback, which must be in the project's redirect allowlist.
2. Copy `.env.example` to `.env.local`. Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and both database URLs from the same project. Use transaction pooling for `DATABASE_URL` and a direct or session-mode connection for `DATABASE_MIGRATION_URL`. Set `APP_BASE_URL` to the exact origin you will open. [Supabase database connections](https://supabase.com/docs/guides/database/connecting-to-postgres)
3. Run `npm.cmd run db:migrate`, then `npm.cmd run workspace:check -- --after-migrate`. Once database and OAuth checks pass, run `npm.cmd run dev`, open [My circles](http://127.0.0.1:3000/circles), and sign in. Create a circle, copy the invite, and join with other GitHub accounts in separate browser sessions.
4. As the organizer, start once all slots are filled. The terms and confirmed demo destinations lock, and Postgres queues a wallet setup job for Phase 3.

The organizer takes the first payout slot and invitees take the remaining slots in join order. The workspace uses a fictional Vietnam destination while provider validation is pending.

## Verify the Soroban contract

The smart contract lives in [contracts/circle-registry/src/lib.rs](contracts/circle-registry/src/lib.rs). It records circle membership, immutable round hashes, and wallet-authorized votes. The `/proof` page reads the deployed contract from Stellar Testnet and links to the recorded deployment, proposal, and vote transactions. The proof uses a dedicated demonstration circle with three disposable wallets.

Install Stellar CLI and Rust 1.94.0. From the repository root, run the following commands. The proof manifest contains the public contract address, source hashes, and expected SHA-256 of the deployed WASM. The same npm scripts work with `npm` on macOS or Linux. [Exact source revision](https://github.com/dustu-kokil/circlepot/tree/c1a859fc5b7638cf7bb96e6c937e456c7439bff6/contracts/circle-registry) · [Proof manifest](contracts/circle-registry/testnet-proof.json) · [Stellar contract verification commands](https://developers.stellar.org/docs/build/guides/testing/differential-tests)

```powershell
rustup toolchain install 1.94.0 --profile minimal --target wasm32v1-none
$env:RUSTUP_TOOLCHAIN = '1.94.0'
npm.cmd run soroban:test
npm.cmd run soroban:build
npm.cmd run soroban:verify
```

Verification compares the fetched WASM to the manifest and the local build if present, then reads the current membership, threshold, and approved terms directly from Testnet RPC. `SOROBAN_RPC_URL` can point to another Stellar Testnet RPC. No wallet secret is needed for verification.

## Verify Phase 3 testnet contributions

1. Configure the Phase 2 workspace and run `npm.cmd run db:migrate` to apply the wallet, round, and ledger migration.
2. Run `npm.cmd run testnet:probe` to check Stellar Testnet Horizon. Create a circle, fill its member slots, and have the organizer start it.
3. An operator prepares a dedicated Stellar Testnet custody wallet, adds test XLM and an authorized USDC trustline, and registers its public address. Use a Fystack sandbox or private reference wallet once verified. [Testnet wallet runbook](docs/integrations.md#phase-3-wallet-and-contribution-setup)
4. Run `npm.cmd run testnet:tick`. Once the wallet passes Horizon verification, members can see the address, exact test USDC amount, and their individual text memo. Run another tick when the contribution polling job is due. The regular scheduler calls the same runner.

The operator command accepts a public address and an external wallet reference. Hosted Fystack wallet creation and signing require a separate sandbox probe.

## Rehearse Phase 4 payout approvals

Apply the migrations and fund a Phase 3 testnet round. Run `npm.cmd run testnet:tick` to prepare the proposal, then approve or reject it from separate member accounts on the circle page. The next tick after quorum records that sandbox settlement is unavailable. The round stays funded and the displayed VND values use a sample quote.

Run `npm.cmd run payout:check` to verify Gaian's sample sandbox QR and the configured user's Vietnam approval. After both checks pass, use the [Phase 4 diagnostics](docs/integrations.md#phase-4-payout-rehearsal-and-diagnostics) to test a sandbox quote and validate Stellar XDR before a future signing integration.

## Deploy the release candidate

1. Run `npm.cmd run db:migrate` against a Supabase development project using its direct or session-mode migration connection. The hosted simulation uses Postgres and its public audit links expire after seven days.
2. Deploy the application as a Next.js project on Vercel with Node.js 24. Set `CIRCLEPOT_DEMO_STORAGE=postgres` and the pooled `DATABASE_URL` on the host. Add the Phase 2 Auth variables and the exact HTTPS `APP_BASE_URL` to enable the separate circle workspace. [Next.js on Vercel](https://vercel.com/docs/frameworks/full-stack/nextjs)
3. Set the same `JOB_TICK_SECRET` on the host and in the local environment alongside `DATABASE_MIGRATION_URL` and `APP_BASE_URL`. With Supabase Cron, Vault and `pg_net` enabled, run `npm.cmd run scheduler:configure`. It places the origin and secret in Vault and schedules the authenticated tick every minute. [Supabase Cron](https://supabase.com/docs/guides/cron/quickstart) · [Supabase Vault](https://supabase.com/docs/guides/database/vault)
4. Open `/status` after the first scheduled tick. Walk through the simulation, then open its audit in a separate browser session. In the workspace, open the circle’s **Public audit** link to check matched Stellar Testnet receipts and rehearsal milestones.

Run `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd test`, and `npm.cmd run build` to verify changes.

GitHub runs three independent checks on pull requests, merge groups, and `main`. In a fresh local checkout, run `npx --no-install next typegen` before type checking.

| Check | What it verifies |
| --- | --- |
| Web lint and type check | ESLint and TypeScript with generated Next.js route types |
| Web tests and production build | The Node test suite and a production Next.js build |
| Soroban tests and WASM build | The locked Rust test suite and the release WASM build |

Use these job names when configuring required checks in GitHub. If a ruleset still requires the previous `verify` job, replace it after the three checks appear. Deployments follow the host configuration in the [release runbook](#deploy-the-release-candidate). [GitHub required status checks](https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/troubleshooting-required-status-checks)
