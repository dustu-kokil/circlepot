# Verification and demo

Updated 10 December 2026. Verify the behavior against the selected integration modes in the [runbook](integrations.md).

## Acceptance matrix

| ID | Scope | Test and passing result |
| --- | --- | --- |
| T01 | P01, P02 | Three users sign in, claim distinct slots, and confirm destinations. Reject an expired invite and a fourth claimant. Concurrent claims never exceed capacity. |
| T02 | P03 | Two concurrent start commands produce one provisioning job and wallet association. An incomplete trustline keeps live testnet contributions closed. |
| T03 | P04 | A qualifying transfer is credited once after repeated polling and partner events, including when one transaction contains multiple payment operations. Wrong issuer, wrong amount, old memo, and a second contribution for one slot go to review. |
| T04 | P04 | Interrupt processing between pages and resume from the stored cursor. Confirm a payment within the grace window still counts when ingestion processes it after the cutoff. |
| T05 | P05 | A nonmember or a stale revision cannot vote. Concurrent final approvals create one payable attempt. Replaying a vote leaves the recorded choice and count stable. Two approvals are required for the three-member demo. |
| T06 | P05, P06 | An expired quote before order creation can be refreshed. A re-quote below the voted minimum requires a new vote. An envelope with a wrong destination, memo, issuer, source, extra operation, excessive fee, or invalid time bounds cannot be signed. |
| T07 | P06 | Stop after order placement, after signing, and after submit. Restart using the stored identifiers. A timed-out order create with unknown outcome enters reconciliation. A timed-out submit reconciles the original transaction hash before any replacement. |
| T08 | P06 | Confirm on Stellar then force a failed or unresolved Gaian outcome. Keep the round in reconciliation and block further debit. Advance only after confirmed provider completion, or follow the verified recovery path. |
| T09 | P06, P07 | Invalid or duplicate webhooks never change state twice. Out-of-order status messages cause reconciliation and leave verified terminal evidence intact. |
| T10 | P06, P07 | Play the seeded demo while live provider credentials are absent. Simulation labels appear on the circle, tracker, status, and audit. Placeholder transactions and fabricated order IDs are absent from live evidence links. |
| T11 | P07 | Public audit and health never expose bank QR data, names from payout providers, invite tokens, session details, or secrets. Private routes enforce circle membership. |
| T12 | Deployment | An authorized tick runs from Supabase Cron. Reject unauthenticated requests. Check timeouts, stale status, lease expiry and recovery, and repeat on the stable demo deployment. |

## Test layers

- **Unit.** Vitest covers exact amount parsing, grace and calendar rules, payout state transitions, quorum math, quote bounds, and declared provider error classes.
- **Postgres integration.** Run migrations on a disposable database and exercise parallel votes, concurrent jobs, ledger deduplication, and transactional outbox writes. Check that claimed jobs recover when a lease expires.
- **Adapter contracts.** Use redacted provider fixtures for normal and failure responses. Run the real sandbox probes on demand with dedicated test accounts. Save the date, environment, and evidence references.
- **End to end.** Start clean with three test users, create and join the circle, contribute 20 test USDC each, vote twice, and inspect completion plus the public audit. Run once in fixtures and once in the chosen provider mode when available. Test at mobile width and desktop.

## Two-minute demo

| Time | Show |
| --- | --- |
| 0:00 | A short explanation of rotating savings circles and the organizer trust problem |
| 0:15 | A three-person circle with 20 test USDC per person and two required approvals |
| 0:35 | The testnet wallet and three matched contributions, with at least one visible receipt |
| 0:55 | The locked destination summary and two separate member approvals |
| 1:15 | The payout tracker with actual signing, Stellar, and Gaian evidence for the selected mode |
| 1:40 | The public audit and explicit live testnet, sandbox, or simulated labels |
| 1:55 | One sentence on Stellar, Fystack and Gaian’s verified roles in this build |

Keep a seeded demo with the same headcount and threshold. If quota, account status, or a testnet reset affects the live session, use the recording and any still-valid receipts. Public claims should match the evidence, especially custody quorum, app versus provider approvals, and the difference between sandbox completion and a bank deposit.

## Release and submission

- [ ] Run lint, type checking, tests, and a production build from the committed lockfile.
- [ ] Verify the deployed demo, callback URL, job scheduler, sandbox settings and status labels.
- [ ] Verify the public repo’s README includes setup, an architecture diagram, observed testnet/sandbox evidence, and simulation labels.
- [ ] Check tracked docs, fixtures, deployment logs, screenshots, and video for secrets and private payout data.
- [ ] Record the demo and prepare a short pitch under 150 words.
- [ ] Confirm each member’s linked GitHub and registration. Link the public repo and submit through the verified event flow by the internal 18 December target.
- [ ] Confirm the submission and revisit public links during the buffer and judging window.

The organizer lists a public linked repository, a GitHub-connected builder profile for each member, and a clear README. Check live submission fields and deadlines on the event page before finalizing the entry. [Rise In event requirements](https://www.risein.com/programs/build-your-bridge-hackathon)
