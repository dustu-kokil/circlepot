# Integration runbook

Updated 10 December 2026. This runbook covers testnet and sandbox only. Record each probe result as `PASS`, `FAIL`, or `BLOCKED` with the date, adapter version, environment, observed result, and redacted evidence.

## Current evidence and probe gates

| ID | Public evidence | What must be run | Status |
| --- | --- | --- | --- |
| U0 | Stellar Testnet Horizon, Friendbot, and Circle test USDC are documented. | Read Horizon network metadata, fund a disposable account, establish a trustline and confirm one test USDC payment. | Public endpoint check from the workspace could not connect. Ledger smoke pending. [Stellar networks](https://developers.stellar.org/docs/networks) · [Circle USDC addresses](https://developers.circle.com/stablecoins/usdc-contract-addresses) |
| U1 | Gaian lists Stellar chain ID `148`, USDC and `fromAddress`. Its order docs describe unsigned Stellar XDR, memo and expiry. | With sandbox credentials, parse the sample QR, quote with the actual pot account, place an order, decode XDR, confirm its expected network and issuer, submit a verified test payment, then verify and obtain terminal status in Gaian. | Documented. Credentialed sandbox flow pending. [Quote](https://developer.gaian.network/v2/api-reference/payments/quote) · [Place order](https://developer.gaian.network/v2/api-reference/payments/place-order) |
| U2 | Fystack documents SDK/API web3 signing, with published examples for EVM and Solana. The open-source reference shows Stellar MPC workflows. | List available networks in the actual hosted workspace. Provision a disposable Stellar Testnet wallet, fund reserve, add the test USDC trustline, and sign a known Stellar envelope. Confirm returned signature, submission ownership, and parameter shape. | Hosted raw Stellar XDR path unverified. [Fystack networks](https://docs.fystack.io/networks) · [Web3 Sign API](https://docs.fystack.io/web3-sign) · [Stellar reference wallet](https://github.com/fystack/stellar-wallet) |
| U3 | Fystack documents wallet targeting for policies. | Confirm applicable Stellar action and approval roles. Try signing below quorum, then after quorum. Record whether CirclePot members can be real provider approvers and who else can authorize signing. | Provider enforcement unverified. [Fystack policies](https://docs.fystack.io/policies) |
| U4 | Rise In lists registration through 7 December, build 8–20 December, and a GitHub-linked Stellar Passport profile for each team member. | Confirm the account’s entry and track on Stellar Passport and any exception directly with organizers if needed. | Account eligibility unverified. [Rise In event](https://www.risein.com/programs/build-your-bridge-hackathon) · [Stellar Passport entry](https://demo.stellarpassport.xyz/hackathons/build-your-bridge-hackathon) |
| U5 | The docs expose Gaian prefunded orders and QR parsing. | Confirm sandbox tenant onboarding, credentials, fee model, request amount units, beneficiary data, and any prefund entitlement or test credit. Confirm Fystack sandbox API access and limits in the same pass. | Tenant settings and pricing unverified. [Gaian documentation](https://developer.gaian.network/v2/introduction) · [Gaian SDK](https://github.com/Gaian-Network/gaian-nodejs) · [Fystack quickstart](https://docs.fystack.io/quickstart) |

U0 proves ledger access. U2 can run in parallel with Gaian QR parsing and quote setup. A full U1 result depends on a valid testnet payer and signing path. Capture an order’s shape with an isolated diagnostic payer if needed. Hosted CirclePot payout mode requires evidence using the actual custody wallet.

## Stellar adapter

- Use `https://horizon-testnet.stellar.org` and the Stellar SDK testnet network passphrase. Read the root metadata before using it and reject an unexpected network. Configure the issuer after confirming provider compatibility. Circle lists `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5` for its test USDC. [Stellar network endpoints](https://developers.stellar.org/docs/networks) · [Circle issuer list](https://developers.circle.com/stablecoins/usdc-contract-addresses)
- Use Friendbot for test XLM and the Circle faucet or an approved sandbox issuer faucet for test stablecoins. Establish the trustline using the pot wallet signing flow and verify it is usable before opening a live testnet round. Testnet resets may invalidate wallets, cursors, and Explorer evidence. Re-seed demo data after a verified reset. [Circle testnet faucet](https://faucet.circle.com/) · [Stellar testnet resets](https://developers.stellar.org/docs/networks)
- Fetch account payments in bounded pages. Persist the operation ID, network, transaction hash, and cursor. A transaction can contain multiple operations. Get the transaction memo separately if required. Test detecting the same operations across overlapping poll windows and webhook notifications. [Horizon payment resources](https://developers.stellar.org/docs/data/apis/horizon/api-reference/resources/payments)

## Fystack adapter

Define `createPotWallet`, `getPotWallet`, `requestSignature`, and `getSigningResult` using the observed API. Probe wallet creation recovery and trustline submission in addition to raw payment signing. Keep the SDK and provider-specific statuses out of domain code. Verify callback signatures using provider documentation when webhooks are enabled. Use polling initially if webhook authentication or delivery is unavailable.

The reference wallet is a private local testnet option. Its Go backend and mpcium cluster have their own workflow. Prove that they can perform the exact CirclePot operation safely before using that adapter for Gaian settlement. Use the supported reference flows for a custody-only demo when raw external XDR signing is unavailable. Keep the reference development authentication behind a private boundary. [Fystack reference implementation and limitations](https://fystack.io/blog/mpc-wallet-on-stellar)

## Gaian adapter

1. Use the v2 sandbox base URL `https://sandbox.gaian.network` and the signed SDK calls. Confirm onboarding and any payer binding using the tenant’s approved sandbox user. Use the provider’s VietQR sample. Call `parseQr` to build a masked destination summary. Confirm what beneficiary information the sandbox returns and label partial previews. [Gaian introduction](https://developer.gaian.network/v2/introduction) · [Parse QR](https://developer.gaian.network/v2/api-reference/payments/parse-qr)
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
