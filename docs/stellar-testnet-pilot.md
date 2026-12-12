# Stellar Testnet pilot

CirclePot supports Varial and Albedo for wallet sign-in, Varial for contribution signing, and Horizon for ledger verification. GitHub is available for existing accounts and their recovery. The pilot uses test XLM and test USDC. CirclePot verifies incoming payment identity, sender, pot address, asset issuer, amount, memo, and the round window. Approved payouts transfer test USDC to the recipient’s locked Stellar wallet.

## Prepare the pilot

1. Apply the database migrations with `npm.cmd run db:migrate`, then run `npm.cmd run workspace:check -- --after-migrate`. Keep the existing runtime role and separate migration credentials.
2. Configure the [Stellar Testnet endpoints](https://developers.stellar.org/docs/networks) and choose one test USDC issuer. Give each participant enough test XLM and test USDC from that issuer. Participants need an authorized trustline for the payout asset.
3. Ask each participant to sign in with a Stellar wallet. Existing members should use GitHub first and enable wallet sign-in under Profile → Security to retain their memberships. Participants must use distinct wallet addresses within each circle. Start a fresh circle for the pilot. Forming circles from the earlier build can update their member wallets. Already-locked legacy circles need operator review.
4. After the organizer starts the circle, the pot operator attaches a dedicated custody account with `npm.cmd run testnet:attach -- <circle-id> <pot-public-address> <custody-reference>`. Use an account the operator can sign for, with fee reserve and a Testnet USDC trustline with sufficient capacity. Run the existing scheduler or `npm.cmd run testnet:tick` to open the round and reconcile incoming transfers.

## Execute an approved payout

Once the funded round meets the member approval threshold, copy its proposal ID from the circle and run:

```powershell
npm.cmd run stellar:payout -- prepare <proposal-id>
```

The command prints the unsigned Testnet envelope, its expected hash, and the expiry. Review the amount, issuer, and recipient wallet. Sign with the custody wallet and submit the exact envelope using [Stellar Lab](https://lab.stellar.org/) on Testnet. Record its successful receipt with:

```powershell
npm.cmd run stellar:payout -- record <proposal-id> <transaction-hash>
```

CirclePot compares the on-chain hash to the approved envelope before recording the payout. Repeat the record command safely if necessary. Successful settlement opens the next round or completes the circle. The receipt appears in the circle, Activity and the audit.

The pilot’s votes are enforced by CirclePot’s payout preparation step. The external custody signer controls the pot account on-chain. This pilot uses supervised custody and native Stellar settlement. Mainnet, automatic custody, mobile WalletConnect, and Gaian fiat settlement require their own release validation.

## Live verification

A two-member smoke test on public Stellar Testnet used Friendbot-funded accounts and a disposable test-token issuer. Both contributions reconciled to their locked wallets. After two approvals, the pot operator signed the payout, CirclePot verified its receipt, and round two opened. [Contribution one](https://stellar.expert/explorer/testnet/tx/1a8d963e4f0b533d9d9e83bed103159ced706e5f55326e8140d764c53a8c9723) · [Contribution two](https://stellar.expert/explorer/testnet/tx/37adbf70af447790da55fcdc1488b38d1f6f994c3ab69333b6666171e713fb5b) · [Payout](https://stellar.expert/explorer/testnet/tx/e2a98369219f4958935e7bacd2a1889a207b060c87b333c331e42c2b24d92241)
