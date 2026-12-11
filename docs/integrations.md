# Integration runbook

Updated 11 December 2026. This runbook covers testnet and sandbox only. Record each probe result as `PASS`, `FAIL`, or `BLOCKED` with the date, adapter version, environment, observed result, and redacted evidence.

## Current evidence and probe gates

| ID | Public evidence | What must be run | Status |
| --- | --- | --- | --- |
| U0 | Stellar Testnet Horizon, Friendbot, and Circle test USDC are documented. | Read Horizon network metadata, fund a disposable account, establish a trustline and confirm one test USDC payment. | Public Horizon probe passed. Funded-account and live contribution checks remain pending. [Stellar networks](https://developers.stellar.org/docs/networks) · [Circle USDC addresses](https://developers.circle.com/stablecoins/usdc-contract-addresses) |
| U1 | Gaian lists Stellar chain ID `148`, USDC and `fromAddress`. Its order docs describe unsigned Stellar XDR, memo and expiry. | With sandbox credentials, parse the sample QR, quote with the actual pot account, place an order, decode XDR, confirm its expected network and issuer, submit a verified test payment, then verify and obtain terminal status in Gaian. | Documented. Credentialed sandbox flow pending. [Quote](https://developer.gaian.network/v2/api-reference/payments/quote) · [Place order](https://developer.gaian.network/v2/api-reference/payments/place-order) |
| U2 | Fystack documents SDK/API web3 signing, with published examples for EVM and Solana. The open-source reference shows Stellar MPC workflows. | List available networks in the actual hosted workspace. Provision a disposable Stellar Testnet wallet, fund reserve, add the test USDC trustline, and sign a known Stellar envelope. Confirm returned signature, submission ownership, and parameter shape. | Hosted raw Stellar XDR path unverified. [Fystack networks](https://docs.fystack.io/networks) · [Web3 Sign API](https://docs.fystack.io/web3-sign) · [Stellar reference wallet](https://github.com/fystack/stellar-wallet) |
| U3 | Fystack documents wallet targeting for policies. | Confirm applicable Stellar action and approval roles. Try signing below quorum, then after quorum. Record whether CirclePot members can be real provider approvers and who else can authorize signing. | Provider enforcement unverified. [Fystack policies](https://docs.fystack.io/policies) |
| U4 | Rise In lists registration through 7 December, build 8–20 December, and a GitHub-linked Stellar Passport profile for each team member. | Confirm the account’s entry and track on Stellar Passport and any exception directly with organizers if needed. | Account eligibility unverified. [Rise In event](https://www.risein.com/programs/build-your-bridge-hackathon) · [Stellar Passport entry](https://demo.stellarpassport.xyz/hackathons/build-your-bridge-hackathon) |
| U5 | The docs expose Gaian prefunded orders and QR parsing. | Confirm sandbox tenant onboarding, credentials, fee model, request amount units, beneficiary data, and any prefund entitlement or test credit. Confirm Fystack sandbox API access and limits in the same pass. | Tenant settings and pricing unverified. [Gaian documentation](https://developer.gaian.network/v2/introduction) · [Gaian SDK](https://github.com/Gaian-Network/gaian-nodejs) · [Fystack quickstart](https://docs.fystack.io/quickstart) |

U0 proves ledger access. U2 can run in parallel with Gaian QR parsing and quote setup. A full U1 result depends on a valid testnet payer and signing path. Capture an order’s shape with an isolated diagnostic payer if needed. Hosted CirclePot payout mode requires evidence using the actual custody wallet.

## Enable GitHub sign-in in Supabase

1. In the Supabase project, open **Authentication → Sign In / Providers → GitHub**. Copy the provider callback. It normally ends in `.supabase.co/auth/v1/callback`.
2. Create a GitHub **OAuth App** named `CirclePot`. Use the exact `APP_BASE_URL` for the homepage. Paste the Supabase provider callback in **Authorization callback URL**. Generate a client secret. [Create a GitHub OAuth App](https://github.com/settings/applications/new)
3. In Supabase's GitHub provider settings, enable GitHub and paste the GitHub client ID and secret. Save the provider settings. Keep the GitHub secret in Supabase Auth. [Supabase GitHub provider setup](https://supabase.com/docs/guides/auth/social-sign-in/auth-github)
4. In Supabase **Authentication → URL Configuration**, add `http://127.0.0.1:3000/auth/callback` to **Redirect URLs** for the default local `APP_BASE_URL`. If the origin changes or the app is hosted, add the exact app origin followed by `/auth/callback`. Keep the GitHub OAuth app callback pointed at Supabase. [Supabase redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls)
5. Run `npm.cmd run workspace:check -- --after-migrate`, then open `/circles` on the configured origin and sign in. A successful preflight confirms that the provider is enabled and reports the expected app callback. The browser walkthrough verifies the OAuth redirect and session.

## Phase 3 wallet and contribution setup

1. Apply the migrations and start the circle after all members join. Its job waits in wallet setup.
2. Create a dedicated testnet account in a verified custody environment. Record the custody wallet ID. Fund its reserve with test XLM and add an authorized trustline for the configured test USDC issuer through the custodian. [Stellar Testnet funding](https://developers.stellar.org/docs/networks) · [Fystack reference wallet](https://github.com/fystack/stellar-wallet)
3. From a trusted operator environment, run `npm.cmd run testnet:attach -- $circleId $stellarAddress $custodyReference` with the circle UUID, wallet public address, and provider wallet ID. This records the operator’s binding. Horizon verifies ledger readiness.
4. Run `npm.cmd run testnet:tick` to verify the account, XLM reserve, and trustline capacity, then open round one. Member views show payment instructions while the round accepts contributions.
5. Send the exact test USDC amount with each member’s text memo. A later tick reads confirmed Horizon operations and updates the round. Receipts link to Testnet transactions. The organizer can review extra or unmatched payments.

For scheduled polling, use the [release setup](../README.md#deploy-the-release-candidate) to configure the authenticated `POST /api/internal/jobs/tick` every minute. The local CLI uses the same runner and records a manual observation. Cursor and ledger hash checkpoints are saved with the corresponding writes. A testnet reset or missing checkpoint history pauses ingestion for reconciliation.

Phase 3 uses an operator-attached wallet. Its public address and asset are verified against Horizon. Automatic hosted Fystack key generation, trustline signing, and custody evidence are pending the provider probe.

## Phase 4 payout rehearsal and diagnostics

Every funded round queues a payout rehearsal under a stable round key. The migration also queues preparation for rounds already funded. Members vote on an immutable sample proposal. The quorum queues a readiness check that records `SETTLEMENT_DISABLED` and leaves the round funded. Rehearsal votes authorize the rehearsal only. Future provider-backed settlement requires its own proposal and approvals.

- **Gaian sandbox readiness.** Run `npm.cmd run payout:check`. The first check decodes Gaian's official sample VietQR using the sandbox key and secret. The second checks that `GAIAN_USER_ID` exists under those keys and reports identity KYC separately from Vietnam market access. Quoting requires Vietnam to be `APPROVED`. [Gaian sample QR](https://developer.gaian.network/v2/introduction#sandbox-test-data) · [Gaian market access](https://developer.gaian.network/guides/kyc-status)
- **If identity KYC is `NOT_STARTED`.** Ask Gaian for a `VN`-approved test user in this sandbox tenant or for its sanctioned test data and hosted verification steps. Gaian's SDK can request a time-limited link via `generateKycLink({ userId })`. If identity has been approved and the Vietnam market is still `NOT_STARTED`, ask Gaian to check the Vietnam market provisioning. [Gaian hosted KYC](https://github.com/Gaian-Network/gaian-nodejs#hosted-kyc-link) · [Gaian market access](https://developer.gaian.network/guides/kyc-status)
- **Gaian quote.** After readiness passes, run `npm.cmd run payout:quote -- $payer 250000 20`. The inputs are the Stellar Testnet payer’s public address, the requested whole VND amount, and the maximum USDC debit. The diagnostic uses Gaian’s sample VietQR and verifies chain 148, currencies, exact amount, debit ceiling, and expiry. Its output excludes beneficiary details and the quote ID. [Gaian quote contract](https://developer.gaian.network/v2/api-reference/payments/quote)
- **Stellar envelope.** Run `npm.cmd run payout:inspect -- $privateFixturePath` with a private JSON file. Include `unsignedXdr`, `payer`, `destination`, `issuer`, `orderAmount` and `approvedCap` as decimal USDC strings, `memo`, `nextSequence` as a decimal string, `maxFeeStroops` as a positive integer, and `orderExpiresAt` as an ISO timestamp. Supply expected fields from trusted order and wallet records. Optionally include a `signedXdr` returned by the custodian. The diagnostic prints the testnet transaction hash and whether it verified the payer’s signature. [Gaian order and Stellar envelope contract](https://developer.gaian.network/v2/api-reference/payments/place-order)

The Phase 4 diagnostic accepts a single direct USDC payment with the order memo and a finite time window. Hosted Fystack signing, submission, and Gaian settlement reconciliation remain pending credentialed verification.

## Stellar adapter

- Use `https://horizon-testnet.stellar.org` and the Stellar SDK testnet network passphrase. Read the root metadata before using it and reject an unexpected network. Configure the issuer after confirming provider compatibility. Circle lists `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5` for its test USDC. [Stellar network endpoints](https://developers.stellar.org/docs/networks) · [Circle issuer list](https://developers.circle.com/stablecoins/usdc-contract-addresses)
- Use Friendbot for test XLM and the Circle faucet or an approved sandbox issuer faucet for test stablecoins. Establish the trustline using the pot wallet signing flow and verify it is usable before opening a live testnet round. Testnet resets may invalidate wallets, cursors, and Explorer evidence. Re-seed demo data after a verified reset. [Circle testnet faucet](https://faucet.circle.com/) · [Stellar testnet resets](https://developers.stellar.org/docs/networks)
- Fetch account payments in bounded pages. Persist the operation ID, network, transaction hash, and cursor. A transaction can contain multiple operations. Get the transaction memo separately if required. Test detecting the same operations across overlapping poll windows and webhook notifications. [Horizon payment resources](https://developers.stellar.org/docs/data/apis/horizon/api-reference/resources/payments)

## Fystack adapter

Define `createPotWallet`, `getPotWallet`, `requestSignature`, and `getSigningResult` using the observed API. Probe wallet creation recovery and trustline submission in addition to raw payment signing. Keep the SDK and provider-specific statuses out of domain code. Verify callback signatures using provider documentation when webhooks are enabled. Use polling initially if webhook authentication or delivery is unavailable.

The reference wallet is a private local testnet option. Its Go backend and mpcium cluster have their own workflow. Prove that they can perform the exact CirclePot operation safely before using that adapter for Gaian settlement. Use the supported reference flows for a custody-only demo when raw external XDR signing is unavailable. Keep the reference development authentication behind a private boundary. [Fystack reference implementation and limitations](https://fystack.io/blog/mpc-wallet-on-stellar)

## Gaian adapter

1. Use the v2 sandbox base URL `https://sandbox.gaian.network` and the signed SDK calls. Use the provider's VietQR sample. `parseQr` works without an end-user ID. Quotes require a user under the same sandbox tenant with Vietnam market access. If that user is missing or unapproved, ask Gaian for an approved Vietnam sandbox test user or its designated test verification flow. If an approved user still gets `FORBIDDEN`, ask Gaian to confirm that the tenant can quote VietQR payouts on Stellar chain `148`. [Gaian introduction](https://developer.gaian.network/v2/introduction) · [Country and verification requirements](https://developer.gaian.network/v2/supported-countries)
2. Request a quote with `chainId: 148`, settlement currency `USDC`, and `fromAddress` equal to the pot’s Stellar account. Record request amount semantics and the returned settlement fields before building the pot-to-quote calculation. Use exact amounts for validation and require gross settlement debit at or below the pot. If a compatible quote cannot be obtained within that budget, hold for review. The documented quote lifetime is 120 seconds. [Gaian quote](https://developer.gaian.network/v2/api-reference/payments/quote)
3. Place the order, keep its independent `expiresAt`, and retain its memo exactly. Validate the unsigned XDR against the locked terms, the decoded order, and the configured test asset. Probe how the order is queried after a timed-out create call. Use an explicit supported idempotency mechanism only if the probe confirms it. [Gaian place order](https://developer.gaian.network/v2/api-reference/payments/place-order)
4. Sign with the verified custody adapter. Submit through Horizon where CirclePot owns broadcast, confirm by the expected hash, call Gaian verify with that hash, then obtain order status. Record provider response codes and final outcome without storing private payout details in logs. [Gaian Node SDK](https://github.com/Gaian-Network/gaian-nodejs)

## Modes and decision log

| Decision ID | Condition | Chosen path when the evidence is available |
| --- | --- | --- |
| I01 | U0, U1 and U2 pass together | Hosted custody and Gaian on-chain sandbox settlement. Display confirmed testnet transaction and actual sandbox order status. |
| I02 | Hosted raw signing fails, but private Fystack reference proves equivalent behavior | Use private, testnet-only Fystack reference custody. Label self-hosting and the exact exercises that passed. |
| I03 | U1 fails and Gaian confirms funded sandbox prefund | Demonstrate a separate Gaian prefund sandbox order with its actual funding source visible. Keep circle funds unreleased unless a tested reconciliation design connects the two legs. |
| I04 | One or both end-to-end provider gates are unavailable | Preserve verified ledger or custody features where possible. Use a simulated payout adapter with synthetic receipts and persistent simulation labels. With no compatible signer, use a fully simulated public demo and show separately verified local clips if available. |
| I05 | U3 fails or remains open | Enforce votes at the CirclePot application layer and describe the scope of that control. |

Write the chosen mode for each provider, evidence references, spend mode, and the verified country here once probes run. Lock each circle to one spend mode. A failure never switches an in-flight attempt from a provider-backed order to simulation.

## Environment contract

This is the configuration inventory for the first application commit. Keep values in local ignored environment files, host secrets, or Vault as appropriate.

| Variable group | Names and use |
| --- | --- |
| Browser Auth configuration | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Configure the GitHub OAuth client secret in Supabase Auth. |
| Database | `DATABASE_URL` for the runtime transaction pool and `DATABASE_MIGRATION_URL` for the direct/session connection. |
| Job and app settings | `APP_BASE_URL`, `JOB_TICK_SECRET`, `PAYOUT_DATA_KEY`, `STELLAR_MODE`, `CUSTODY_MODE`, `PAYOUT_MODE`. Validate the allowed combinations at startup. |
| Stellar | `STELLAR_HORIZON_URL`, `USDC_ISSUER`. Use the SDK’s fixed testnet passphrase. Add `PLATFORM_FUNDER_SECRET` only if the proven testnet provisioning path requires it. |
| Fystack | `FYSTACK_API_KEY`, `FYSTACK_API_SECRET`, `FYSTACK_WORKSPACE_ID`, `FYSTACK_WEBHOOK_SECRET` when applicable. |
| Gaian | `GAIAN_API_KEY`, `GAIAN_API_SECRET`, `GAIAN_USER_ID`, `GAIAN_BASE_URL`, `GAIAN_WEBHOOK_SECRET` when applicable. |

For local runs, invoke the same tick handler from a CLI or script and use fixture credentials and a dedicated database. Use separate disposable provider accounts for authenticated probes. Keep raw API responses containing QR, address binding, credentials, or identity data out of the repository.
