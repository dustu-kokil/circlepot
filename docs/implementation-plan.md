# Implementation plan

## Website and production-readiness plan

| Phase | Deliverables | Exit checks |
| --- | --- | --- |
| 1. Contributor checks | Split web quality, web tests and build, and Soroban validation into independent GitHub workflows. | All three checks appear on a review branch. Fork pull requests can run with read-only access and no provider credentials. |
| 2. Brand and public website | Use the supplied logo and font reference to design a public landing page, workspace dashboard, and security page. Use pixel-inspired illustration and limited motion on the landing page. Put the GitHub sign-in action and product walkthrough where a first-time user can find them. | Review desktop and narrow mobile layouts, keyboard navigation, touch targets, text contrast, and reduced-motion behavior before implementation. |
| 3. Dashboard and walkthrough | Make `/` the public landing page and `/circles` the authenticated workspace. Guide an organizer through creating a circle, sharing an invite, and funding a first round. Guide members through joining, connecting a wallet, and contributing. Read checklist progress from actual workspace and ledger state. Show the audit and contract proof as separate public routes. | Three separate GitHub accounts can complete the walkthrough. Reloads and mobile sessions reflect durable progress. A first-time user can tell which action is available and why a step is waiting. |
| 4. Wallet and Testnet activity | Evaluate Stellar Wallets Kit. Add a wallet selector and verify each supported wallet's ability to sign on Testnet. Validate WalletConnect on a phone and add it once the project is configured and a compatible signing flow is verified. Keep GitHub as the workspace identity. Bind each verified public wallet to its member slot. Reuse Horizon reconciliation for contributions and wire votes to the matching on-chain proposal. | Verify a desktop wallet and a mobile wallet. Cover disconnect, network mismatch, user rejection, duplicate payment tracking, and two distinct wallet votes. Confirm contribution and approval receipts in the public audit. [Stellar Wallets Kit](https://stellarwalletskit.dev/) |
| 5. Settlement | Test Gaian quoting with an approved sandbox user and validate Fystack signing for the exact Stellar envelope. Connect settlement to the funded round and its on-chain quorum. Retire the sample payout controls from the normal workspace. | Produce one completed sandbox order with a linked Testnet debit. Replaying a worker run leaves both unique. An ambiguous response stops the flow for reconciliation. |
| 6. Hosted release | Confirm the target environment, configure build and deployment checks for that host, and publish the security page with the actual signing, custody, and data handling model. Verify the hosted app before enabling additional money movement. | The hosted walkthrough, proof and audit work from a fresh desktop and mobile session. Deployment credentials are scoped to the release environment and remain outside pull-request workflows. |

The current Gaian check reaches the sandbox and decodes the sample VietQR. Vietnam market approval is still `NOT_STARTED` for the configured user. Fystack Stellar signing and a connected sandbox payout remain to be verified. These checks gate settlement. The public website, GitHub workspace walkthrough and Testnet contribution work can proceed independently.

The first website pass ships the public landing, walkthrough, and security pages, plus a responsive workspace backed by the existing Supabase membership data. The dashboard shows the testnet round and settlement status. The wallet connection and hosted three-account walkthrough remain separate release checks.

Updated 11 December 2026. Internal submission target 18 December. The public event lists 20 December as the submission deadline and 21–29 December for judging. The builder confirmed registration. Check the track-specific submission form and exact cutoff in Stellar Passport. [Rise In event schedule and eligibility](https://www.risein.com/programs/build-your-bridge-hackathon)

## Hackathon submission plan

The target is one independently verifiable round. Three members contribute test USDC, two Stellar wallets approve the same proposal on Soroban, and one sandbox payout completes with linked evidence in the public audit.

| Date | Work | Pass check |
| --- | --- | --- |
| 11–12 Dec | Verify access and the highest-risk provider paths. Check the Stellar Passport fields. Test Supabase connectivity, GitHub OAuth, and Gaian’s Stellar quote against a disposable Testnet payer. Confirm Fystack sandbox access and probe whether it can sign the required Stellar transaction. | Database and sign-in work. Record exactly which partner operations the actual sandbox supports, with sanitized results. |
| 12–14 Dec | Build and deploy `contracts/circle-registry/`. Register three member wallets, bind a round proposal to fixed payout terms, and require two independently signed votes. Add the contract result to the public audit. | Testnet contract ID and two vote transaction hashes are available. Outsider votes, duplicate votes, and a single approval cannot reach quorum. The deployed WASM matches a build from the public source commit. |
| 14–16 Dec | Prove one connected payout when the partner probes pass. Match three genuine Testnet contributions, read quorum for the exact proposal, validate the order envelope, and drive the approved sandbox payout. | One Stellar debit and one completed sandbox order can be matched to the proposal. Retries preserve a single debit, and an ambiguous result is held for reconciliation. |
| 17–18 Dec | Freeze features. Deploy the candidate, verify the audit in an independent browser, and record one short walkthrough of the strongest supported path. Publish the verified source and submit. | An independent reviewer can open the app and repo, reproduce the contract build, and follow every claimed result to its evidence. |

Verify the highest-risk partner calls first. Gaian documents Stellar XDR for its order flow. Fystack’s public Web3 Sign reference covers EVM and Solana, so confirm raw Stellar signing in the actual sandbox or prove the equivalent operation in a private Fystack reference setup. If the full route remains blocked on 12 December, agree on the strongest qualifying fallback with the organizers and prioritize the proven flows. Label rehearsal results separately in the submission. [Gaian Stellar orders](https://developer.gaian.network/v2/api-reference/payments/place-order) · [Fystack Web3 Sign](https://docs.fystack.io/web3-sign)

Publish the contract ID, deployment and vote transaction hashes, source commit, WASM SHA-256, and rebuild instructions. Add the matched contribution operations, payout transaction hash, and sandbox order evidence for steps actually completed. Keep the demo focused on one three-member circle and one payout rail. [Stellar Testnet deployment guide](https://developers.stellar.org/docs/build/smart-contracts/getting-started/deploy-to-testnet)

### Implementation and verification order

| Phase | Change | Tests before advancing the affected flow |
| --- | --- | --- |
| 1. Configured workspace | Connect Next.js and the migration runner to the Supabase project in `.env.local`. Check GitHub OAuth configuration. | Probe both DB URLs, apply migrations against the configured migration connection, then query the latest migration table using the runtime pooler. Check the GitHub OAuth provider and local sign-in route. |
| 2. Soroban contract | Implement immutable circle membership and proposal terms, wallet-authenticated voting, and quorum. | Run Rust tests for missing authorization, nonmembers, changed proposal terms, duplicate votes, one vote below quorum, two votes at quorum, and rejections that close voting. Build the locked WASM. |
| 3. Testnet proof | Deploy the exact WASM, register a three-wallet demonstration circle, and capture signed vote transactions. | Fetch and hash the deployed bytes. Query the round before and after each vote. Check that a duplicate or unauthorized vote leaves the state unchanged. |
| 4. App evidence | Expose the real Soroban result and immutable terms through the demo and audit UI. Keep the existing payout rehearsal separate. | Test network, proposal, and contract mismatches. Run the full Node suite, lint, production build, and an independent browser check. |
| 5. Partner settlement | Validate Gaian and Fystack on the available tenant. Execute one connected payout only after confirming a compatible route, the verified signer, and a funded round. | Confirm one matched Stellar debit and one terminal sandbox order. Re-run the worker and verify the order and debit stay unique. Track unresolved provider checks explicitly. |

The phases can progress independently where appropriate. Provider access is required for settlement. The contract and its Testnet proof can proceed in parallel.

### Verification results on 11 December 2026

| Phase | Result | Remaining exit check |
| --- | --- | --- |
| 1. Configured workspace | `.env.local` reached the configured Supabase migration and runtime connections. Migrations `0000` through `0003` are applied. The production app reached Postgres and redirected the unsigned browser to the GitHub sign-in page. | Enable GitHub in Supabase Auth, then sign in and exercise all three accounts. |
| 2. Soroban contract | All five Rust tests passed. A clean, locked `wasm32v1-none` release build matched the deployed WASM digest. The source at `c1a859f` matches the hashes in the proof manifest. | Include the exact source revision in the submission. |
| 3. Testnet proof | Deployed `CircleRegistry`. The round stayed open after one approval, the duplicate vote simulation failed, and a second registered wallet reached quorum. Testnet RPC confirmed all four transaction receipts and both wallet votes on the recorded terms. | Include the contract address and receipt hashes in the submission. |
| 4. App evidence | `/proof` confirmed live Testnet state from the production build in a fresh mobile-sized browser session. All 19 Node tests, lint, type check, and production build passed. | Verify the same route from the hosted submission URL. |
| 5. Partner settlement | Horizon Testnet answered. Gaian decoded the sandbox QR, returned `NOT_FOUND` for the configured user, and returned `FORBIDDEN` for a disposable sandbox user whose Vietnam market status was `NOT_STARTED`. Fystack signer access has yet to be verified. | Obtain an approved Gaian sandbox user and verify Fystack signing. Then prove a single payout and replay the reconciliation check. |

The deployed proof is for the demonstration circle. The workspace still needs a signed-in three-member contribution round and a completed sandbox payout before it meets the connected-round submission target.

## Prototype phases

| Phase | Status | Deliverable | Exit check |
| --- | --- | --- | --- |
| 1. Local walkthrough | Implemented | Next.js dashboard with a seeded circle, three demo identities, simulated funding and voting, payout tracker, and public audit. The state survives reloads in local SQLite. | Cover a full round in the app. A second approval unlocks one simulated payout and only completion opens the next round. |
| 2. Accounts and circle formation | In progress | Supabase Auth and GitHub sign-in, Postgres migrations, circle creation, expiring invites, membership, demo destination confirmation, and organizer-only start. | Three separately authenticated people join distinct slots on the configured Supabase project. Starting locks terms and queues one wallet setup job. |
| 3. Testnet contributions | Core implemented | Horizon-verified wallet setup, operator custody binding, round activation, resumable contribution polling, and payment exceptions. | Run the funded-wallet walkthrough in the configured workspace. Confirm Fystack custody and three genuine testnet contributions. |
| 4. Sandbox payouts | Rehearsal implemented | Funded rounds get immutable sample proposals and member voting. Quorum queues a durable readiness check. Quote and XDR diagnostics are available for the provider probes. | Verify Gaian and Fystack with sandbox credentials, then prove one approved testnet debit and one matching sandbox receipt. |
| 5. Release and evidence | Release candidate | Public Testnet audit, observed integration status, hosted demo storage, CI checks, and a Supabase Cron setup command. | Deploy the candidate, enable the scheduler, and verify the demo and audit from a separate browser. |

Phase 1 uses a disposable SQLite adapter and a local demo session for each browser. Phase 2 adds a separate workspace with Supabase accounts and Postgres-backed circles. The dates below remain the hackathon schedule.

## Foundation checklist

| ID | Work | Done when |
| --- | --- | --- |
| M0.1 | Confirm repository and toolchain. | The repo has the revised documentation. This workspace has Node 24.19.0, npm 11.17.0, and Git. |
| M0.2 | Bootstrap the foundation. | Create one Next.js 16 app with TypeScript, App Router, Tailwind, and npm. Preserve the root documentation and Git history. Commit the lockfile, add a blank environment example and configuration validation, and verify lint, type checking, and build locally. |
| M0.3 | Create the probe harness and check credentials. | Add a single command per probe, with dry execution through fixtures. Run the public Horizon check from an environment with network access. Confirm Fystack and Gaian sandbox access and Stellar Passport registration in parallel where credentials are available. |
| M0.4 | Prepare provider-independent work. | Scaffold domain modules and draft the first schema migration with the [data and API contracts](data-and-api.md). Set up local-only fixture adapters. Keep provider-backed wallet and payout actions gated behind the [runbook](integrations.md). |

The scaffold is in the repo root. Use Node 24 and the [README](../README.md) to run it. The first hosted milestone adds a separate Supabase project for development.

## Milestones

| Date | ID | Work in dependency order | Exit evidence |
| --- | --- | --- | --- |
| Thu 10 Dec | M0 | Docs, local preflight, scaffold, accounts and probe setup | Build succeeds and probe checklist is ready |
| Fri 11 Dec | M1 | Run U0–U5 where accessible. Select custody, payout, and approval modes. Test deployed scheduler dispatch. | Mode decision documented, redacted evidence or explicit blockers, one authenticated tick on the host |
| Sat 12 Dec | M2 | Apply migrations, establish auth, create and join a circle, lock payout destinations | Three distinct authenticated members can claim slots and see the same terms |
| Sun 13 Dec | M3 | Wallet provisioning, reserve and trustline checks, contribution detection and exceptions | Three contributions reconcile once each and a wrong memo appears for organizer review |
| Mon 14 Dec | M4 | Payout proposal, voting, quorum, job queue and retry handling | One approved revision and one job under concurrent votes |
| Tue 15 Dec | M5 | Payment orchestration through the selected adapters | One tracked end-to-end payout in the selected mode with consistent labels and receipts |
| Wed 16 Dec | M6 | Payout tracker, public audit, status, authorization and recovery drills | Public audit excludes private fields, and staged failures recover or hold correctly |
| Thu 17 Dec | M7 | Mobile checks, repeat demo, release hardening and video capture | Demo succeeds from clean data and every enabled path passes the release checks |
| Fri 18 Dec | M8 | Deploy, document evidence, record pitch, submit if eligible | Working URL, public repo, demo video, and submission confirmation if available |
| 19–20 Dec | M9 | Buffer and submission recheck | Fix demo or documentation issues, verify event deadline timezone on the submission page |
| 21–29 Dec | M10 | Judging availability | Periodically confirm deployment, testnet evidence, and sandbox access |

## Work packages

| ID | Requirements | Depends on | Minimum proof |
| --- | --- | --- | --- |
| W01 | Probes and scheduler | M0 | Redacted ledger, custody, payout, and dispatch evidence or selected fallback |
| W02 | P01, P02 | Toolchain and schema | OAuth callback, create form, invite, destination lock |
| W03 | P03, P04 | W01, W02 | Verifiable wallet and three qualifying payments, or fixture equivalents with labels |
| W04 | P05 | W02, W03 | Immutable proposal with one accepted vote per member and a single threshold transition |
| W05 | P06 | W01, W04 | One spend per approved round, persistent tracking, safe ambiguous-outcome handling |
| W06 | P07 | W03, W05 | Public evidence links, status freshness, data redaction |
| W07 | Release | W01–W06 | Passing verification checklist and recorded narrative |

The original estimate is ambitious for one builder at six focused hours per day. For the first submission, use one Vietnam QR flow, one guided three-member demo, a simple create form, and polling. Drop notifications, contract work, passkeys, extra rails, and refund automation before cutting verification of financial operations. If a provider gate remains blocked, switch the public demo to the proven fallback by the end of M1 and keep a path open to re-run the partner probe.

## Read order for the first implementation session

1. Read [stack decisions](stack-decisions.md) and [architecture](architecture.md) before scaffolding.
2. Use the [integration runbook](integrations.md) to prepare probes and record a deployment mode.
3. Implement one vertical slice from the [product requirements](product.md) and [data and API](data-and-api.md).
4. Verify feature-specific cases in [verification and demo](verification-and-demo.md) before closing each milestone.
