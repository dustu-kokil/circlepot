# Test CirclePot by yourself

Use [CirclePot](https://circlepot-save.vercel.app/) and play all three members yourself. A full pass settles three payouts, gives each member one turn, and leaves a receipt for every round. Use disposable Stellar **Testnet** wallets and test tokens throughout.

The recovery steps in section 6 require the updated app build and database migration 0011. Until the hosted URL serves that build, use the [local workspace setup](../README.md#run-locally) and open the same routes on `http://127.0.0.1:3000`. Set `APP_BASE_URL` to that local origin and use a dedicated Testnet circle for the rehearsal.

## 1. Set up three members and a separate pot

| Browser profile | Role | Wallet | Payout turn |
| --- | --- | --- | --- |
| A | Organizer | Member A | Round 1 |
| B | Invited member | Member B | Round 2 |
| C | Invited member | Member C | Round 3 |
| Separate private window | Signed-out observer | None | — |

1. Create three separate browser profiles to keep the CirclePot sessions and wallet selections independent. Sign in at [CirclePot sign-in](https://circlepot-save.vercel.app/auth) with three different Stellar Testnet wallets. Varial and Albedo can sign in. Use Varial for the **Pay with Stellar wallet** test.
2. Create a fourth, separate Testnet wallet for the shared pot. Keep the private keys in your wallet tools. The setup command only needs the pot’s public address.
3. Use [Stellar Lab](https://lab.stellar.org/) in **Testnet** mode to fund all four accounts with test XLM through Friendbot. Add a **Change Trust** operation for the classic `USDC` asset to each account. For the default Circle issuer, use `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`. A trustline limit of 10 is enough. Each wallet signs its own trustline. If you configured another issuer, use that issuer for all four trustlines and source test USDC from it. [Circle’s Stellar asset addresses](https://www.circle.com/multi-chain-usdc/stellar)
4. Start with at least **1 test USDC per member**. The pot starts with test XLM for reserves and fees and an empty USDC balance. If the faucet limits requests, fund one member wallet and transfer test USDC to the other two after their trustlines are ready. Check each member’s balance under **Profile**. [Circle Testnet faucet](https://faucet.circle.com/)
5. Use Node 24 from the repo root and run `npm ci` if dependencies are missing. The commands below read the existing ignored `.env` file. Use the deployed workspace’s Supabase database and the same test USDC issuer as the wallets.

## 2. Create and start the circle

1. As A, choose **Circles → Create circle**. Name it **Solo Testnet QA**, with **3** members, **0.25** test USDC per round, **2** approvals, **Weekly** frequency, **2** grace days, and your time zone.
2. Copy the invite and open it first as B, then as C. Each should see the same terms, confirm their own wallet, and occupy the next slot. If a join response is delayed, CirclePot checks membership before offering a retry. Use **Check status** if the result is still unclear. All three should see the same payout order. In the signed-out observer window, open the private circle URL and confirm it redirects to sign-in.
3. As A, click **Start circle**. The **Testnet wallet setup** card shows the circle ID and links to the operator instructions. Share the ID with the operator. To act as the operator yourself, attach the dedicated pot by replacing both quoted placeholders.

   ```sh
   node --env-file=.env scripts/testnet.ts attach "CIRCLE_ID" "POT_PUBLIC_ADDRESS" solo-qa-pot
   ```

4. Use this supervised pot for the first pass so you can sign its payouts with the pot wallet. Check that **Round 1 contributions** opens at **0 of 3 confirmed**. If [live status](https://circlepot-save.vercel.app/api/status) shows the scheduler is unverified or stale, run the manual tick below and click **Refresh status** in CirclePot. The same fallback applies after payments. If a job ran recently, allow about a minute for its next check.

   ```sh
   node --env-file=.env scripts/testnet.ts tick
   ```

   If you attached the wrong pot and the first round is still waiting for verification, rerun the attach command with the correct account and add `--replace-unverified`. Check the old account for transfers before replacing it. If verification is in progress, let that check finish before retrying. Once a round opens, use operator review for any custody problem.

## 3. Fund, approve, and settle round one

1. As A, click **Pay with Stellar wallet** and cancel the first signature prompt. The slot should remain unpaid. Then pay **0.25** from A’s wallet and check that CirclePot counts **1 of 3** after reconciling the Stellar receipt. Repeat with B and C. For a manual payment in Stellar Lab, expand **Payment details** and use that slot’s exact address, issuer, text memo, amount, and locked source wallet. Use one payment method per contribution.
2. In **Approvals**, check that the payout is **0.75 test USDC** to A’s locked wallet. Approve as A. Confirm the count is **1 of 2** and try the command below. It should refuse to prepare the payout. Approve as B and rerun it. Use the proposal ID shown in the organizer’s circle view once the round is funded.

   ```sh
   node --env-file=.env scripts/stellar-payout.ts prepare "PROPOSAL_ID"
   ```

3. In Stellar Lab on **Testnet**, import the returned unsigned XDR. Confirm the source is the pot, the destination is A, and the amount and issuer are correct. Sign with the pot wallet and submit the same transaction before the printed expiry. Compare Stellar’s transaction hash with the hash from preparation. If the submit response is unclear, look up the original hash first. The same rule applies to a contribution that shows a timeout. Click **Pay with Stellar wallet** again to look up the prepared payment before signing anything new.
4. After Stellar confirms the payout, rerun `prepare` with the same proposal ID. It should return `SETTLED` and the same hash. The receipt should appear in CirclePot and **Round 2** should open with its own contribution count.

## 4. Finish the rotation and check privacy

1. Repeat the contribution and approval steps for round two, where B receives the payout. This time, explicitly record the confirmed payout with the command below. Repeat it and confirm there is one receipt and round three opens once.

   ```sh
   node --env-file=.env scripts/stellar-payout.ts record "PROPOSAL_ID" "CONFIRMED_TRANSACTION_HASH"
   ```

2. Settle round three to C. The circle should show **Completed** after three payouts. Each member contributes **0.75 test USDC** across the circle and receives **0.75 test USDC** once. Network fees are paid in test XLM.
3. Check **Activity** for receipts and download a CSV. Under **Circle settings**, enable the audit link and leave **List in Explore** unchecked. Open the link in the signed-out observer window and check the receipt references. Disable sharing and refresh the old URL. It should stop opening. Linked Stellar receipts can reveal public wallet addresses.
4. Sign out one member and revisit the private circle URL. It should redirect to sign-in. Resize one browser to phone width and check that payment details and vote buttons remain usable.

## 5. Test exceptions in separate circles

| Check | Expected result |
| --- | --- |
| Decline a funded round with two rejections, then open a fresh vote as organizer | The round stays funded. The new vote starts at zero approvals. It needs two fresh approvals before payout preparation. |
| Leave a weekly round underfunded through its deadline and grace period | The round goes on hold. A payment that closed on Stellar before the cutoff still counts if it appears later. The organizer can reopen the round once for 24 hours. Allow the full deadline on the hosted site. |
| Send a small wrong-amount transfer in a separate disposable round | The organizer sees an exception and the slot stays unpaid. A correctly matched transfer can still fill the slot. Keep the extra transfer’s hash for operator review. |
| Try a fresh member-multisig pot | Follow the [multisig setup](stellar-testnet-pilot.md#member-multisig) for a fresh account. Confirm Stellar rejects a payout with one signature and accepts the same payment with two. |

## 6. Test refunds and closure in a separate circle

1. Send a small wrong-amount test USDC transfer without filling a slot. Find its payment ID and follow the [recovery runbook](stellar-testnet-recovery.md) to prepare and record a refund. Verify the amount and destination on Stellar. Under **Activity**, filter by **Refund** and check that the same receipt appears in the table and the CSV export. Rerun `prepare` with the same ID and confirm it returns the original receipt.
2. In a disposable circle with one paid slot, use a missed-payment hold to test closure, or close with `CUSTODY_LOSS` while simulating an unavailable signer. Keep all real test keys during the rehearsal. Verify CirclePot stops offering contribution and payout actions. Sign an eligible refund with the remaining required keys, record it, and check the receipt in the circle.
3. On a separate multisig refund, submit the same transaction with too few signatures. Stellar should reject it. Keep the request pending until the needed signatures arrive or its unspent transaction window can be verified and released.

For each issue, record the step, browser profile, round number, message, and any public Testnet transaction hash. Leave private keys, invite links, and database credentials out of the report.
