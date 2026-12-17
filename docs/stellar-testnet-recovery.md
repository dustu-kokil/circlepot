# Recover Testnet funds

Use these commands from the CirclePot repo root with Node 24 and the ignored operator `.env` file. Apply [migration 0011](../drizzle/0011_stellar_recovery.sql) before testing the updated build. The commands prepare or verify Stellar Testnet transactions. Sign and submit them separately with the pot's authorized keys.

## Inspect a payment

```sh
node --env-file=.env scripts/stellar-recovery.ts status "CIRCLE_ID"
```

Copy the payment ID for an unmatched transfer from the organizer's **Payments to review** list or the command output. A successful classic USDC payment can be refunded to its original Stellar sending address. The operator verifies the payment on Stellar, including the original sender, pot, issuer, and amount. Other assets, muxed accounts, and path payments need a separate reconciliation procedure.

If a transfer came in after CirclePot stopped polling a completed or closed circle, find the **operation ID** in the Stellar transaction's operations and run:

```sh
node --env-file=.env scripts/stellar-recovery.ts import "CIRCLE_ID" "STELLAR_OPERATION_ID"
```

Import returns the CirclePot payment ID. An operation that is already recorded retains its existing matched or unmatched classification.

## Prepare, sign, and record a refund

1. Prepare the refund below. CirclePot reserves credited contributions while the circle runs. A pot can have one prepared outgoing refund at a time. Finish or reconcile any previously prepared payout before starting a refund on an active pot.

   ```sh
   node --env-file=.env scripts/stellar-recovery.ts prepare "PAYMENT_ID"
   ```

2. In [Stellar Lab](https://lab.stellar.org/) on **Testnet**, inspect the returned XDR. Confirm the source is the pot and the destination is the original sender. Check the amount, asset issuer, memo, and expected hash. Sign with the supervised pot key or the configured member quorum, then submit before expiry.
3. Record the exact confirmed transaction. Refresh the circle to see the refund receipt. You can safely repeat `record` with the same hash or rerun `prepare` to recover a receipt after an interrupted response.

   ```sh
   node --env-file=.env scripts/stellar-recovery.ts record "PAYMENT_ID" "CONFIRMED_TRANSACTION_HASH"
   ```

If a prepared refund expired, check its hash in Stellar before trying again. `release` makes another attempt possible only after the old transaction window closes and Testnet either shows a failed receipt or retains the entire window without a successful receipt. A history gap leaves the attempt pending for operator review.

```sh
node --env-file=.env scripts/stellar-recovery.ts release "PAYMENT_ID"
```

## Close a circle that cannot continue

Discuss the closure with the circle first. Closing is permanent in CirclePot, stops contributions, and preserves earlier completed rounds. For an underfunded held round, try the additional contribution window if the group agrees. If the round still cannot continue, use:

```sh
node --env-file=.env scripts/stellar-recovery.ts close "CIRCLE_ID" MISSED_CONTRIBUTION
```

Use `DECLINED_PAYOUT` for a declined proposal or `CUSTODY_LOSS` when a wallet loss makes it unsafe to continue. CirclePot checks any already-prepared payout before it permits closure. If it already settled on Stellar, record that payout first and review the new round. If its outcome is still uncertain, resolve that transaction before closing.

After closure, use `status` to find the payments. Refund eligible contributions from the interrupted round to their original senders, one at a time. Earlier completed payouts and their contributions stay settled. CirclePot does not collect future installments from a member who stops paying or compensate other members for earlier payouts.

## A signer key is unavailable

- Check which wallet key was lost and how many authorized signers can still sign. The status command checks the configured on-chain quorum. Ask the available signers to confirm that they still control their keys.
- If enough original signers remain, close the affected circle with `CUSTODY_LOSS` when needed and use that quorum to sign eligible refunds. Use a fresh circle and new wallets for future rounds.
- If the remaining signers fall below the Stellar threshold, or the supervised pot’s only key cannot be restored, the pot cannot authorize outgoing transactions. Preserve the ledger references and use the wallet provider’s recovery process or an existing backup. CirclePot can close the workflow while keys are investigated. For refunds, CirclePot continues to verify the original sender and relies on valid Stellar signatures.
- If the sender also loses access to their original wallet, hold that refund for custody review. There is no automatic destination substitution.
