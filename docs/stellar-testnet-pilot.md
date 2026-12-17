# Stellar Testnet pilot

CirclePot supports Varial and Albedo for wallet sign-in, Varial for contribution signing, and Horizon for ledger verification. GitHub is available for existing accounts and their recovery. The pilot uses test XLM and test USDC. CirclePot verifies incoming payment identity, sender, pot address, asset issuer, amount, memo, and the round window. Approved payouts transfer test USDC to the recipient’s locked Stellar wallet.

## Prepare the pilot

1. Apply the database migrations with `npm.cmd run db:migrate`, then run `npm.cmd run workspace:check -- --after-migrate`. Keep the existing runtime role and separate migration credentials.
2. Configure the [Stellar Testnet endpoints](https://developers.stellar.org/docs/networks) and choose one test USDC issuer. Give each participant enough test XLM and test USDC from that issuer. Participants need an authorized trustline for the payout asset.
3. Ask each participant to sign in with a Stellar wallet. Existing members should use GitHub first and enable wallet sign-in under Profile → Security to retain their memberships. Participants must use distinct wallet addresses within each circle. Start a fresh circle for the pilot. Forming circles from the earlier build can update their member wallets. Already-locked legacy circles need operator review.
4. After the organizer starts the circle, the pot operator attaches a dedicated account with `npm run testnet:attach -- <circle-id> <pot-public-address> <custody-reference>`. Use a fresh Testnet account with enough XLM reserve, fee headroom, and an authorized trustline for the selected issuer. Run the scheduler or `npm run testnet:tick` to open the round and reconcile incoming transfers.

### Member multisig

For a fresh multisig pot, fund the account and establish its trustline before disabling the master key. Use the locked member wallet addresses as the signers, each with weight 1. Set the low, medium, and high thresholds to the circle's approval threshold and set the pot master key’s weight to 0. This setup should use disposable Testnet accounts and independently controlled member keys. Pass `--member-multisig` to `testnet:attach`. CirclePot verifies the signer set and thresholds before opening contributions and again before handing out a payout envelope. Existing pots retain their attached custody mode.

The signing threshold protects the pot account independently of the app. A majority of the member keys can authorize other transactions on that account. CirclePot records a scheduled payout only when the confirmed transaction matches its prepared envelope exactly. Members should verify the recipient, amount, issuer, and transaction hash before signing.

## Execute an approved payout

Once the funded round meets the member approval threshold, copy its proposal ID from the circle and run:

```powershell
npm.cmd run stellar:payout -- prepare <proposal-id>
```

The command prints the unsigned Testnet envelope, its expected hash, and the expiry. Use [Stellar Lab](https://lab.stellar.org/) on Testnet to sign and submit the same envelope. For a supervised pot, the operator signs. For member multisig, the member signers each verify the expected hash and add a signature to the same envelope before submission. Record the successful receipt with:

```powershell
npm.cmd run stellar:payout -- record <proposal-id> <transaction-hash>
```

CirclePot compares the on-chain hash to the approved envelope before recording the payout. If submission succeeded and recording was interrupted, rerun `prepare` with the same proposal ID. It can find the confirmed transaction and return `SETTLED` with the receipt hash. If the previous window is still open, reuse the current envelope. If the provider lacks history for an expired window, review the prior transaction before preparing a replacement.

### Exceptions and audit sharing

- After a missed contribution, the organizer can reopen the held round once for 24 hours. Earlier confirmed contributions stay credited. Transfers posted between the original cutoff and reopening go to review.
- After a declined payout, the organizer can open one new vote on the same terms. Prior votes stay in the activity record. Use the [recovery runbook](stellar-testnet-recovery.md) for unmatched transfers, missed contributions, or signer loss. Refunds use the pot’s existing signing policy and settle only after Stellar confirms the exact transaction.
- New circles start with audit sharing off. Enabling sharing creates a link that can be listed in Explore. Turning sharing off revokes the link. Existing listed audits keep their links during the migration. Previously unlisted audit URLs are retired. Public Stellar transactions stay visible on the ledger.
- Before inviting testers, apply migrations through `0011_stellar_recovery`, verify the deployed auth and scheduler, confirm the selected issuer and each wallet’s trustline, and rehearse an entire round on that deployment with the intended custody mode. Use Testnet funds only.

## Live verification

A two-member smoke test on public Stellar Testnet used Friendbot-funded accounts and a disposable test-token issuer. Both contributions reconciled to their locked wallets. After two approvals, the pot operator signed the payout, CirclePot verified its receipt, and round two opened. [Contribution one](https://stellar.expert/explorer/testnet/tx/1a8d963e4f0b533d9d9e83bed103159ced706e5f55326e8140d764c53a8c9723) · [Contribution two](https://stellar.expert/explorer/testnet/tx/37adbf70af447790da55fcdc1488b38d1f6f994c3ab69333b6666171e713fb5b) · [Payout](https://stellar.expert/explorer/testnet/tx/e2a98369219f4958935e7bacd2a1889a207b060c87b333c331e42c2b24d92241)

A three-member check on 16 December 2026 used a fresh 2-of-3 pot, a disposable test-token issuer, and an isolated local application database. CirclePot matched three contributions of 0.25 test USDC. One app vote left payout preparation locked. After the second vote, Stellar rejected a single signature, then accepted the same payment with two member signatures. Rerunning payout preparation recovered the confirmed 0.75 test USDC receipt and opened round two. [Signer setup](https://stellar.expert/explorer/testnet/tx/4abd00b908b4e5a5649ca52ad7a58a223f7ad0113e6f0ca6507455fbf8266e31) · [Multisig payout](https://stellar.expert/explorer/testnet/tx/dc091f20306160cd0f5ac0f20e730d68c1e5acff9cd796cd69ff5bd1f0880dc3)
