<p align="center">
  <img src="assets/circlepot-pixel-mark.png" alt="CirclePot logo showing three members around a shared pot" width="120">
</p>

<h1 align="center">CirclePot</h1>

<p align="center"><strong>Save together. Take your turn.</strong></p>

<p align="center">
  <img src="https://img.shields.io/badge/Next.js-111827?style=flat-square&logo=nextdotjs&logoColor=white" alt="Next.js">
  <img src="https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript">
  <img src="https://img.shields.io/badge/Supabase-176747?style=flat-square&logo=supabase&logoColor=white" alt="Supabase">
  <img src="https://img.shields.io/badge/PostgreSQL-315A80?style=flat-square&logo=postgresql&logoColor=white" alt="PostgreSQL">
  <img src="https://img.shields.io/badge/Stellar-Testnet-243B24?style=flat-square&logo=stellar&logoColor=white" alt="Stellar Testnet">
  <img src="https://img.shields.io/badge/Soroban-Rust-8C481F?style=flat-square&logo=rust&logoColor=white" alt="Soroban and Rust">
</p>

<p align="center">
  <a href="https://youtu.be/3A_gH-eWbOI"><strong>Watch the 58-second demo on YouTube</strong></a> ·
  <a href="https://circlepot-save.vercel.app/">Try CirclePot</a> ·
  <a href="#verify-the-demo-payout">Verify the payout</a>
</p>

<p align="center">
  <a href="#how-it-works">How it works</a> ·
  <a href="#how-stellar-gaian-and-fystack-are-used">Stellar, Gaian & Fystack</a> ·
  <a href="#impact">Impact</a> ·
  <a href="#product-screenshots">See the product</a> ·
  <a href="#verify-the-soroban-contract">Verify on Stellar</a> ·
  <a href="#run-locally">Run locally</a>
</p>

CirclePot helps a group save together and take turns receiving the pot. Everyone contributes the same amount each round. Members can see who paid, review the next recipient, and verify the payout on Stellar Testnet.

## Verify the demo payout

In the [YouTube walkthrough](https://youtu.be/3A_gH-eWbOI), three wallets each sent **1 test USDC** to Sunday Circle. After two members approved the payout in CirclePot, the pot operator signed the transfer. Stellar confirmed **3 test USDC** to the first member in ledger `6334796`, and CirclePot opened round two.

| Round one · December 19, 2026 | Test USDC | Transaction on Stellar Expert |
| --- | ---: | --- |
| Member 1 → pot | 1.00 | [`92435e03e46a935fcda1d13cf9672844177ef0213b01198f1c9afb85782ad934`](https://stellar.expert/explorer/testnet/tx/92435e03e46a935fcda1d13cf9672844177ef0213b01198f1c9afb85782ad934) |
| Member 2 → pot | 1.00 | [`28c1bb6e533556031d9a382eb6f027d305115ae47320502d335b69d9117566e3`](https://stellar.expert/explorer/testnet/tx/28c1bb6e533556031d9a382eb6f027d305115ae47320502d335b69d9117566e3) |
| Member 3 → pot | 1.00 | [`c751a301f44bcda58f4eca28a2ca63e67cad10091cbb9353c85d09cfb7200466`](https://stellar.expert/explorer/testnet/tx/c751a301f44bcda58f4eca28a2ca63e67cad10091cbb9353c85d09cfb7200466) |
| **Pot → member 1** | **3.00** | [`de26e4ef0ad0f364d91d02ac8b6cf1ad59e4a4b41da53bc534b22b3cebb6a7e9`](https://stellar.expert/explorer/testnet/tx/de26e4ef0ad0f364d91d02ac8b6cf1ad59e4a4b41da53bc534b22b3cebb6a7e9) |

Compare the three incoming destinations with the payout source. All four point to the same pot. The payout recipient matches the first contributor.

One operator ran all three member sessions in a local workspace using disposable Testnet wallets. The [Soroban proof](#verify-the-soroban-contract) at the end of the video demonstrates wallet-authorized voting in a separate contract round.

## The problem CirclePot solves

When a group tracks its rules, transfers, and approvals across chats and spreadsheets, members have to piece together who paid and which payout they agreed to. CirclePot brings the agreed terms, member votes, and confirmed receipts into one shared record.

To test all three member roles yourself, follow the [solo Testnet checklist](docs/solo-testnet-checklist.md). The [recovery runbook](docs/stellar-testnet-recovery.md) covers closing an interrupted circle and signing or recording an eligible refund.

## What sets CirclePot apart

Digital savings circles are an established category. Money Fellows, for example, offers online circles with selectable payout slots and payment methods. CirclePot focuses on verifiable contributions and approval evidence for groups that organize their own circles. [Money Fellows product walkthrough](https://moneyfellows.com/en-us/how-it-works)

- **Payments matched to member slots.** CirclePot checks the confirmed asset, issuer, destination, amount, and round memo before crediting a contribution.
- **Shared payout decisions.** Members see the locked recipient wallet and payout amount before voting. A multisig pot requires a configured member majority to sign its transactions on Stellar.
- **Revocable audit links.** Circles start with private activity. Organizers can enable a share link and optionally list it in Explore. Linked ledger transactions expose wallet addresses.

## How it works

Sign in with Varial or Albedo by signing a Stellar wallet challenge, or use GitHub through Supabase Auth. The wallet banner shows the connected address and Testnet balances. [Open the sign-in page](https://circlepot-save.vercel.app/auth)

1. **Form and lock the circle.** An organizer signs in, sets the contribution, cadence, grace period, and approval threshold, and invites 1–11 others. The organizer is paid first, followed by members in join order. Starting freezes the terms and wallet addresses and queues wallet verification.
2. **Attach and verify the pot wallet.** An operator attaches a dedicated Stellar Testnet account and custody reference (`npm run testnet:attach`). Before opening round 1, CirclePot checks Horizon for the Testnet network passphrase, sufficient XLM reserve and fee headroom, and an authorized Circle test USDC trustline with capacity for the full pot.
3. **Collect and reconcile Testnet contributions.** Each member can sign an exact contribution with Varial. A worker polls Horizon using saved ledger checkpoints. It credits the member’s slot after matching the sender, asset, issuer, destination, amount, round window, and memo.
4. **Approve and send the payout.** After every slot is funded, members vote on the payout. The operator or the configured member quorum signs the approved envelope, depending on custody mode. A confirmed receipt opens the next round or completes the circle. Rerun payout preparation to recover a confirmed receipt after interruption.
5. **Share receipts.** Organizers can enable a public audit link and list the circle in Explore. Visitors can follow transaction links from the audit to Stellar Expert.

### Using the dashboard

- **My circles** shows active rounds and actions due. If creation or joining takes longer than expected, choose **Check status** before retrying.
- **Approvals** shows the amount, locked recipient wallet, and votes required. Members can approve or reject the proposal.
- **Activity** lets members filter transactions and votes, open Stellar receipts, and export CSV records.
- **Explore** shows circles that organizers have chosen to list publicly.
- **Profile** lets members edit private contact details, manage wallets and sessions, save reminder preferences, and share or revoke a savings passport.

The [Testnet pilot runbook](docs/stellar-testnet-pilot.md) covers supervised and member multisig pots. The [system status page](https://circlepot-save.vercel.app/proof?tab=status) shows the latest ledger and scheduled job checks.

## How Stellar, Gaian, and Fystack are used

| Platform | Role in CirclePot | Implementation & current status |
| --- | --- | --- |
| **Stellar (Horizon Testnet, Stellar SDK, Soroban)** | Payment rail, ledger reconciliation, envelope verification, and on-chain quorum proof | **Active on Testnet.** [`HorizonTestnet`](src/server/integrations/stellar/horizon.ts) verifies network passphrase, XLM reserves, authorized Circle test USDC (`GBBD47...LLFLA5`) trustlines, and polls confirmed payments with ledger-hash checkpoints. [`inspectPayoutEnvelope`](src/server/integrations/stellar/payout-envelope.ts) validates canonical XDR envelopes, fee caps, time bounds, memos, and Ed25519 signatures. [`CircleRegistry`](contracts/circle-registry/src/lib.rs) enforces registered-wallet voting and terms-hash quorum on Soroban Testnet. |
| **Gaian (`@gaian-network/sdk`)** | Cross-border USDC-to-VietQR fiat payout quoting and order verification on Stellar chain `148` | Sandbox diagnostics are available through `npm run payout:check` and `npm run payout:quote`. Workspace payouts in the Testnet pilot go directly to the recipient's Stellar wallet. |
| **Fystack** | MPC custody layer so pot wallet keys stay outside the Next.js app and require custody-level signing | **Verification pending (`CUSTODY_VERIFICATION_PENDING`).** Circles persist a `custodyReference` alongside their Stellar address (`npm run testnet:attach` in [`scripts/testnet.ts`](scripts/testnet.ts)) while Horizon verifies ledger readiness. Hosted raw Stellar XDR signing and Fystack policy enforcement (`U2`/`U3` in [the integration runbook](docs/integrations.md)) remain gated before enabling automated payouts. |

## Impact

- **Helps resolve payment disputes.** Members can trace a contribution to its confirmed Stellar operation and see which round it funded.
- **Makes approval and custody responsibilities visible.** Workspace votes authorize payout preparation. Supervised pots use an operator signature. Member multisig pots enforce their signature threshold on Stellar. Soroban `CircleRegistry` separately demonstrates wallet-authorized voting.
- **Lets groups control sharing.** The organizer can revoke a circle’s audit link. Transactions already recorded on Stellar remain public.

## Product screenshots

**Landing page**

![CirclePot landing page with the rotating savings circle illustration and workspace entry point](assets/screenshots/circlepot-landing.png)

**Workspace activity**

![CirclePot Activity showing Testnet contributions, approvals, payout receipts, and CSV export](assets/screenshots/circlepot-activity.png)

**Mobile sign-in**

<img src="assets/screenshots/circlepot-mobile-sign-in.png" alt="CirclePot mobile sign-in with Varial, Albedo, and GitHub options" width="280">

**On-chain approval proof**

![CirclePot contract proof showing two approvals, the transaction trail, and contract details](assets/screenshots/circlepot-contract-proof.png)

**Testnet system status**

![CirclePot system status with hourly Stellar Horizon and scheduler checks](assets/screenshots/circlepot-system-status.png)

## Verify the Soroban contract

`CircleRegistry` records registered wallets, a fixed terms hash per round, and wallet-authorized votes. On **Stellar Testnet**, two of the three wallets registered for demonstration round 1 approved the same terms.

| Evidence | Stellar Testnet explorer |
| --- | --- |
| Contract address | [`CBEE5O5ECAMTFYRRBRPFFRT5ISYY63W4ZZT6DAYXIU47TNO6HLZDWBDH`][contract] |
| Contract deployment | [`4cc48711bf0b2c738454c2edcfd8eb77e01ce69fae8472e68cd201d4337ffc1f`][deployment] |
| Round 1 proposal | [`585066eb3671bea62aa3721ac4265462ed522b35f963c9fd0bd63c547dfc5830`][proposal] |
| First wallet approval | [`89d2c76f6cc5160b0dbba7584da70dd3c1fa72f0d5f0fb0301cc88e7a796d26e`][first-vote] |
| Second wallet approval, reaching quorum | [`3726c0a3ebb7fc48b0225978be4d059d14276f2d2bf185d61031c185ab0ad084`][second-vote] |

| Verification input | Full value |
| --- | --- |
| Demonstration circle ID | `a2a2cd6df8aeee331a0cea00c12799645c88eac5b9e0196c923db72e90f0d30d` |
| Terms SHA-256 | `c0f28f78852ddd1b877b118e62a4eb5563574bae6db5bd33150428b313502b89` |
| Deployed WASM SHA-256 | `27a9daa603cf6fd2ca0b52ecf9a0df03e513e5e7ca087f95daa7390cfccc40b4` |
| Deployed source commit | [`c1a859fc5b7638cf7bb96e6c937e456c7439bff6`][deployed-source] |

Open `/proof` in the app to read the latest contract state. Review the [contract source](contracts/circle-registry/src/lib.rs) and [proof manifest](contracts/circle-registry/testnet-proof.json) for the registered wallets and source hashes.

With Stellar CLI and Rust 1.94.0 installed, run the commands below from the repository root. The verifier checks the archived source hashes, the fetched WASM, and the quorum on Testnet. To rebuild the deployed WASM byte for byte, run the build from a separate checkout of the recorded source commit.

```bash
rustup toolchain install 1.94.0 --profile minimal --target wasm32v1-none
cargo +1.94.0 test --locked --manifest-path contracts/circle-registry/Cargo.toml
cargo +1.94.0 build --locked --release --target wasm32v1-none --manifest-path contracts/circle-registry/Cargo.toml
npm run soroban:verify
```

[contract]: https://stellar.expert/explorer/testnet/contract/CBEE5O5ECAMTFYRRBRPFFRT5ISYY63W4ZZT6DAYXIU47TNO6HLZDWBDH
[deployment]: https://stellar.expert/explorer/testnet/tx/4cc48711bf0b2c738454c2edcfd8eb77e01ce69fae8472e68cd201d4337ffc1f
[proposal]: https://stellar.expert/explorer/testnet/tx/585066eb3671bea62aa3721ac4265462ed522b35f963c9fd0bd63c547dfc5830
[first-vote]: https://stellar.expert/explorer/testnet/tx/89d2c76f6cc5160b0dbba7584da70dd3c1fa72f0d5f0fb0301cc88e7a796d26e
[second-vote]: https://stellar.expert/explorer/testnet/tx/3726c0a3ebb7fc48b0225978be4d059d14276f2d2bf185d61031c185ab0ad084
[deployed-source]: https://github.com/dustu-kokil/circlepot/tree/c1a859fc5b7638cf7bb96e6c937e456c7439bff6/contracts/circle-registry

## System architecture

```mermaid
flowchart TB
    Member["Organizer or member"] --> Workspace["Private workspace and API"]
    Visitor["Public visitor"] --> Pages["Audit, status, and proof pages"]

    subgraph App["CirclePot on Next.js"]
        Workspace
        Pages
        Worker["Testnet reconciliation worker"]
    end

    Workspace --> WalletAuth["Stellar wallet challenge and signature verification"]
    WalletAuth -->|Check account signers| Horizon
    Workspace --> Auth["GitHub OAuth via Supabase Auth"]
    Workspace -->|Submit signed contributions| Horizon
    Workspace --> DB[("Supabase Postgres<br/>Circles, votes, ledger, and jobs")]
    Pages -->|Audit and status reads| DB
    Cron["Supabase Cron"] -->|Authenticated job tick| Worker
    Worker -->|Read confirmed transfers| Horizon["Stellar Testnet Horizon"]
    Worker -->|Reconcile payments and record status| DB

    Pages -->|Read approval proof| RPC["Stellar Testnet RPC"]
    RPC --> Registry["Soroban CircleRegistry"]
    Wallets["Demonstration wallets"] -->|Sign votes| Registry
```

[Architecture details](docs/architecture.md) · [Data model and API](docs/data-and-api.md)

## User workflow

```mermaid
flowchart TD
    SignIn["Sign in with a Stellar wallet or GitHub"] --> Create["Organizer creates a circle and shares an invite"]
    Create --> Join["Members review the terms and join"]
    Join --> Start["Organizer starts the full circle and locks the terms"]
    Start --> Wallet["Operator attaches a Testnet wallet and a check opens the round"]
    Wallet --> Pay["Members send test USDC with their round memos"]
    Pay --> Check{"Transfer matches the round and member slot?"}
    Check -->|Yes| Credit["Credit the contribution and record the receipt"]
    Check -->|No| Review["Organizer reviews the unmatched payment"]
    Credit --> Funded{"Every slot funded?"}
    Funded -->|No| Pay
    Funded -->|Yes| Vote["Members vote on the payout proposal"]
    Vote --> Sign["The operator or member quorum signs the approved payment"]
    Sign --> Result["CirclePot verifies the payout and records its Testnet receipt"]
    Result --> Next{"Has everyone received the pot?"}
    Next -->|No| Pay
    Next -->|Yes| Complete["Circle complete"]
```

The app walkthrough is available at `/guide`. The Testnet proof at `/proof` shows the separate wallet-signed demonstration. [Product requirements](docs/product.md) · [Verification and demo](docs/verification-and-demo.md) · [Hosted Testnet QA report](docs/hosted-testnet-qa.md)

## Project file architecture

```text
circlepot/
├── src/
│   ├── app/                              # Next.js App Router pages, layouts, and API route handlers
│   │   ├── (app)/                        # Authenticated workspace (circles, approvals, activity, explore, profile)
│   │   ├── api/                          # Route handlers (auth/stellar, wallet, circles, intents, activity/export, status, internal/jobs/tick, demo)
│   │   ├── audit/                        # Public audit pages (/audit/testnet/[slug], /audit/[id])
│   │   ├── auth/                         # Sign-in page (/auth) and GitHub OAuth callback (/auth/callback)
│   │   ├── guide/ & walkthrough/         # CirclePot walkthrough pages
│   │   ├── passport/[token]/             # Shareable member savings passport page
│   │   ├── proof/ & status/              # Live Soroban Testnet proof and system status pages
│   │   ├── public/circles/[id]/          # Organizer-listed public circle audits
│   │   ├── security/ & sign-in/          # Security overview and sign-in redirect
│   │   └── page.tsx                      # Public landing page
│   ├── components/                       # Shared UI, circle forms, Varial/Albedo wallet flows, and proof/audit views
│   ├── lib/                              # Stellar amount formatting, Explorer links, theme/feedback helpers
│   ├── server/
│   │   ├── auth/                         # Supabase SSR session, SEP-10 Stellar wallet auth, and cookie helpers
│   │   ├── db/                           # Drizzle schema, Postgres TLS/Supabase CA connection, and demo store
│   │   ├── domain/                       # Domain rules & services (circles, contributions, payouts, audit, release, workspace)
│   │   └── integrations/                 # Stellar Horizon, XDR envelope, Soroban RPC, and Gaian sandbox adapters
│   └── proxy.ts                          # Request-boundary session refresh and protected route guard
├── contracts/circle-registry/            # Rust Soroban smart contract (CircleRegistry), unit tests, and Testnet proof manifest
├── drizzle/                              # PostgreSQL migrations for circles, wallets, profiles, request limits, and recovery
├── scripts/                              # Operator CLIs (migrate, workspace-check, release-smoke, testnet, payout, soroban-proof, scheduler)
├── tests/                                # Node unit/integration tests (*.test.ts) and Playwright E2E suite (tests/e2e/)
├── docs/                                 # Architecture, data/API, integration runbook, pilot, and deployment guides
├── assets/                               # Brand marks and documentation screenshots
├── .devcontainer/                        # VS Code Dev Container configuration
├── .github/workflows/                    # CI workflows (web-quality, web-tests, stellar-contracts)
├── Dockerfile & compose.yaml             # Multi-stage Docker development and standalone runner setup
├── next.config.ts & vercel.json          # Security headers, conditional standalone output, and Vercel build config
└── LICENSE, SECURITY.md, CODE_OF_CONDUCT.md
```

## Tech stack and why we chose it

| Technology | Role in CirclePot |
| --- | --- |
| **Next.js, React, and TypeScript** | Keep the public site, member screens, and server API in one app. Types help keep request and response shapes consistent. |
| **Tailwind CSS** | Supports responsive layouts across the landing page, private workspace, and mobile walkthrough. |
| **Stellar wallet authentication and Supabase Auth** | Members can prove wallet ownership with a signed SEP-10 challenge or sign in through GitHub OAuth. |
| **PostgreSQL and Drizzle ORM** | Keep circles, contributions, votes, and jobs durable. Relational constraints and transactions protect member slots and state transitions. |
| **Supabase Cron** | Runs the worker on a schedule so contribution checks can resume independently of browser sessions. |
| **Stellar Testnet, Horizon, and the Stellar SDK** | Support test USDC transfers, confirmed transaction reconciliation, and inspection of transaction envelopes. |
| **Soroban and Rust** | Enforce registered-wallet voting, fixed proposal terms, and quorum in the deployed approval demonstration. |
| **Vercel and GitHub Actions** | Provide preview builds and automated checks for the app, Rust tests, and release WASM. |
| **Gaian and Fystack** | Gaian supports sandbox VietQR diagnostics. Fystack is being evaluated for Stellar custody signing. |

[Stack decisions](docs/stack-decisions.md) · [Integration runbook](docs/integrations.md)

### Run locally

Install Node.js 24, then install dependencies and start the public site.

```bash
npm ci
npm run dev
```

Open [CirclePot on port 3000](http://127.0.0.1:3000). For the member workspace, copy [`.env.example`](.env.example) to `.env.local`, configure Supabase and GitHub OAuth, and set `STELLAR_AUTH_SIGNING_SEED` to a dedicated server-side Testnet signing key for wallet challenges. Apply the migrations, check the connection, and restart the development server.

```bash
npm run db:migrate
npm run workspace:check -- --after-migrate
```

[GitHub sign-in setup](docs/integrations.md#enable-github-sign-in-in-supabase) · [Testnet wallet setup](docs/integrations.md#phase-3-wallet-and-contribution-setup)

### Run with Docker

To develop without installing Node.js 24 on your host, start the development container and open [CirclePot on port 3000](http://127.0.0.1:3000). The container binds port `3000` to `127.0.0.1` only, reads `.env.local` if present, and stores the local SQLite demo database in a Docker volume.

```bash
docker compose up --build
```

Run checks or database migrations inside the running container:

```bash
docker compose exec app npm test
docker compose exec app npm run lint
docker compose exec app npm run db:migrate
```

Editors that support Dev Containers (such as VS Code) can also open the repository directly using [the Dev Container configuration](.devcontainer/devcontainer.json). To preview the production container build locally:

```bash
docker compose --profile prod up --build app-prod
```

### Deploy the release candidate

The deployment guide covers Vercel environment variables, the restricted application database login, OAuth callbacks, scheduled jobs, and the release smoke check. GitHub Actions runs web lint and type checks, web tests and a production build, and Soroban tests and a WASM build. [Vercel deployment guide](docs/vercel-deployment.md) · [Implementation plan](docs/implementation-plan.md)

## Security

- **Workspace access.** Stellar wallet sign-in and GitHub OAuth establish member identity. Server-side role and membership checks protect circle actions. Invites expire, and the database stores token hashes.
- **Request limits.** PostgreSQL enforces shared limits on wallet authentication, wallet verification, invite generation, joining, and payout votes. Throttled requests return HTTP `429` with a `Retry-After` header.
- **Database and sessions.** The hosted setup uses a dedicated runtime role in a private Postgres schema. Remote database connections verify the TLS certificate and hostname. Authentication routes use private, non-cacheable responses and HTTP-only session cookies.
- **Payment and approval integrity.** Reconciliation credits matching confirmed Testnet transfers once. The Soroban demo checks voter authorization and membership and rejects duplicate votes and votes for changed terms.
- **Public evidence and settlement.** An audit link exposes confirmed transaction references and selected milestones. Approved wallet payouts can be signed and verified on Stellar Testnet. Automated custody signing and Gaian bank settlement are pending provider verification.

[Security policy](SECURITY.md) · [Security architecture](docs/architecture.md) · [Release verification](docs/verification-and-demo.md)

## License and community

CirclePot is released under the [MIT License](LICENSE). Participation in this project is governed by the [Code of Conduct](CODE_OF_CONDUCT.md).

## Thank you

Thanks to the builders, testers, and reviewers who help make a savings circle easier to run and its records easier to verify. To review CirclePot, start with the walkthrough and follow the Testnet receipts from deployment through the second wallet approval.
