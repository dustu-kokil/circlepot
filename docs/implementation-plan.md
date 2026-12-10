# Implementation plan

Updated 10 December 2026. Target submission 18 December. The public event lists 20 December as the submission deadline and 21–29 December for judging. The team’s registration and account-level submission access still need verification. [Rise In event schedule and eligibility](https://www.risein.com/programs/build-your-bridge-hackathon)

## Prototype phases

| Phase | Status | Deliverable | Exit check |
| --- | --- | --- | --- |
| 1. Local walkthrough | Implemented | Next.js dashboard with a seeded circle, three demo identities, simulated funding and voting, payout tracker, and public audit. The state survives reloads in local SQLite. | Cover a full round in the app. A second approval unlocks one simulated payout and only completion opens the next round. |
| 2. Accounts and circle formation | Planned | Supabase Auth, Postgres migrations, GitHub sign-in, invites, membership, destination confirmation, and per-circle permission checks. | Three separately authenticated people join distinct slots. Starting freezes terms. A second browser can read activity but cannot act as another member. |
| 3. Testnet contributions | Credential-gated | Verify Horizon, Fystack wallet provisioning, test USDC issuer, reserve and trustline. Add cursor-based ingestion and exception handling. | Disposable wallets contribute on Stellar Testnet. A duplicate or unmatched operation is classified once. |
| 4. Sandbox payouts | Credential-gated | Verify Gaian chain 148 and Fystack Stellar signing. Add durable jobs, quote bounds, envelope checks, replay protection, and debit reconciliation. | An approved round produces one independently verified Stellar debit and one correctly labeled Gaian sandbox receipt. |
| 5. Release and evidence | Planned | Deploy with the selected mode, configure Supabase Cron, run recovery and mobile checks, and capture the demo. | The deployed flow and independent public audit agree with integration status. |

Phase 1 uses a disposable SQLite adapter and a local demo session for each browser. It gives the domain rules and UI a working end-to-end path before replacing the storage and identity adapters in Phase 2. The dates below remain the hackathon schedule.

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
