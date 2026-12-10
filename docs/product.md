# Product requirements

Updated 10 December 2026. Build order is in the [implementation plan](implementation-plan.md).

## Product goal

A rotating savings circle collects a fixed contribution from every member each round. One member receives the pot per round in an order agreed at the start. CirclePot gives members verifiable payment receipts and makes a payout in the app require multiple member approvals.

**Demo pitch.** Start a small savings circle, pay into a shared testnet wallet, approve the scheduled payout together, and follow every step in a public receipt.

## Roles

| Role | Permissions |
| --- | --- |
| Organizer | Create the circle, share invitations, assign the agreed payout order, and start the circle once all slots and destinations are ready. An organizer who is also a member has one vote. |
| Member | Accept the rules, join one slot, set a payout destination before start, contribute, and vote on a payout. Every member can view private circle activity. |
| Observer | Open a shared audit URL and inspect public receipts and integration labels. |

## MVP requirements

IDs are stable references for implementation and tests.

| ID | Requirement | Acceptance criteria |
| --- | --- | --- |
| P01 | Sign in | A member can sign in on desktop or mobile and return to a saved invitation. GitHub OAuth is the first hosted demo sign-in option. |
| P02 | Form a circle | An organizer enters the member count, contribution, duration, approval threshold, and payout order. Every member joins a distinct slot. Each member confirms a sandbox payout destination before start. Starting freezes the terms and destinations. |
| P03 | Provision the pot wallet | Start displays progress while the wallet is created. In the testnet path, round one opens only after the wallet address, XLM reserve, and required USDC trustline are verified. |
| P04 | Contribute and reconcile | A member sees a copyable Stellar address, round-specific memo, exact amount, and network. A qualifying payment marks their slot paid. Authorized members can see an exception count and the organizer can review unmatched payments. |
| P05 | Approve the scheduled payout | A fully funded round shows the recipient, locked destination summary, expected local amount, fees, approval count, and minimum amount. Each member can vote once per proposed revision. The signing job starts after the threshold is met. |
| P06 | Track the payout | The tracker shows approval, signing, Stellar confirmation, Gaian verification, and sandbox completion when observed. Failures show the current state and whether reconciliation or another vote is required. A subsequent round opens only after completion in the circle’s configured mode. |
| P07 | Inspect evidence | The public audit shows rounds, amounts, timestamps, operation or transaction references, and shareable sandbox order IDs where allowed. System status shows the configured and observed modes for Stellar, custody, and payouts. |

## Rules

- The initial demo uses three members, 20 test USDC each, two approvals, and one Vietnam sandbox QR rail. The full circle has one round per member. The creation form supports weekly or monthly rounds and a grace period.
- Require at least two approvals and a strict majority, with `M <= N`. Count votes from joined members of that circle, including the designated recipient if they choose to vote. Each revision has a fixed recipient, destination, pot debit ceiling, and minimum local payout. Changing economic terms requires a new revision.
- A full contribution is one qualifying payment for exactly the requested amount. A second payment, unmatched memo, or incorrect payment goes to review. A pause or failed payout can delay the next round. Every round’s contribution period starts when that round opens.
- Approved terms cover a gross pot debit and a minimum net local payout. Fees charged in settlement USDC must fit inside the pot. The wallet pays Stellar network fees in test XLM. The rate tolerance is 200 basis points by default and is evaluated against the quoted net local amount. The payout UI explains the estimate and minimum.
- MVP late-payment handling displays a late state after the due date and holds the round after its grace period. Manual reconciliation covers stranded or unmatched funds. The eventual extend-or-refund vote requires a separate design and explicit payout eligibility tests.

## Screens and wording

| Screen | Minimum content |
| --- | --- |
| Landing and sign-in | Short explanation, start or sign in, and a demo/audit link when available |
| Dashboard and create | My circles, next actions, terms form, and a review step |
| Join | Invite terms, slot, sample QR input, available destination preview, and confirmation |
| Circle and contribute | Status, dates, progress, member slots, next recipient, amount, address, memo, and copy controls |
| Approval and tracker | Recipient, masked destination, estimates and minimum, votes, progress, recovery state, and receipts |
| Public audit and system status | Public event timeline, evidence links, and environment labels |

Design for 390px and desktop. Provide loading, empty, error, and network-waiting states. Use “Waiting for your payment,” “Payout account locked,” and “Sandbox order completed.” Use “MPC signed” when the active trust mode and recorded evidence establish it. Public seed data should use fictional people and approved sample QRs.

## Scope after the first demo

Prioritize the late-payment vote and audited refund flow, then email code sign-in and notifications, additional countries, and richer QR previews. Soroban receipts, passkeys, and XLM path payments are stretch work. Mainnet, real KYC, real bank payouts, fiat on-ramps, licensing, and a native app are outside this build.

## Trust claims

CirclePot’s member vote gates the app workflow. Fystack’s MPC protects custody keys in supported modes. Claim provider-enforced member approvals only after the provider demonstrates that its policy blocks an unauthorized signing request. Publish the active mode and label simulated receipts across the app, README, and demo.
