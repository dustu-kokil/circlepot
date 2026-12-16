# Product requirements

The [Stellar Testnet pilot runbook](stellar-testnet-pilot.md) describes the current release. The [implementation plan](implementation-plan.md) includes the original integration milestones.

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
| P01 | Sign in | A member can use Stellar wallet sign-in or GitHub OAuth and return to a saved invitation. |
| P02 | Form a circle | An organizer sets the member count, contribution, cadence, grace period, and approval threshold. The pilot assigns the organizer the first slot and fills the rest in join order. Starting freezes the terms and verified Stellar wallet addresses. |
| P03 | Verify the pot wallet | Start displays progress while the operator attaches the pot. Round one opens after CirclePot verifies the wallet address, XLM reserve, and USDC trustline. Member multisig also requires the configured signing threshold and locked signer set. |
| P04 | Contribute and reconcile | A member sees a copyable Stellar address, round-specific memo, exact amount, and network. A qualifying payment marks their slot paid. Authorized members can see an exception count and the organizer can review unmatched payments. |
| P05 | Approve the scheduled payout | A fully funded round shows the recipient slot, locked wallet, issuer, amount and approvals. Each member can vote once per revision. Reaching quorum allows payout preparation. |
| P06 | Track the payout | The pilot shows member approvals, Testnet confirmation, and settlement holds. CirclePot opens the next round after verifying successful settlement. The runbook covers operator recovery. |
| P07 | Inspect evidence | Organizers can enable and revoke a link with round milestones, amounts, timestamps, and confirmed transaction references. Explore listing is optional. |

## Rules

- The example uses three members, 20 test USDC each, and two approvals. The full circle has one round per member. The creation form supports weekly or monthly rounds and a grace period.
- Require at least two approvals and a strict majority, with `M <= N`. Count votes from joined members of that circle, including the designated recipient if they choose to vote. Each revision has a fixed recipient, destination, pot debit ceiling, and minimum local payout. Changing economic terms requires a new revision.
- A full contribution is one qualifying payment for exactly the requested amount. A second payment, unmatched memo, or incorrect payment goes to review. A pause or failed payout can delay the next round. Every round’s contribution period starts when that round opens.
- Native payouts transfer test USDC to the locked destination. The pot wallet pays network fees in test XLM. Local-currency conversion and its quote rules are covered by the integration runbook.
- The pilot holds the round after its grace period. The organizer can open one additional 24-hour contribution window or open one fresh vote after a declined proposal. Operators review stranded or unmatched funds.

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

CirclePot’s member vote gates the app workflow. A supervised pot depends on the operator to sign. A member multisig pot requires the configured wallet quorum on Stellar. CirclePot records the payout only if the confirmed transaction matches its prepared envelope.
