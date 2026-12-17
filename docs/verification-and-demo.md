# Verification and demo

Updated 11 December 2026. Verify the behavior against the selected integration modes in the [runbook](integrations.md).

## Soroban approval evidence

Open `/proof` in a separate browser session. It should show two approvals and the ledger sequence used for verification. Follow the deployment, proposal, and two vote links and check that they refer to the same contract and demonstration circle. The contract ID, terms hash, compiler version, and WASM digest are in the [proof manifest](../contracts/circle-registry/testnet-proof.json).

| Case | Assertion | Command |
| --- | --- | --- |
| Contract authorization | An unsigned invocation or a nonmember cannot vote. | `npm run soroban:test` |
| Contract integrity | Different terms, invalid membership, duplicate votes, and duplicate proposals are rejected. | `npm run soroban:test` |
| Contract quorum | One member cannot approve. Two distinct approvals succeed. Sufficient rejections close the round. | `npm run soroban:test` |
| Deployment verification | The fetched WASM matches the recorded artifact and Testnet shows the same members, terms, and quorum. | `npm run soroban:verify` |
| Evidence failure handling | The verifier rejects a different network, contract address, WASM, threshold, or terms, and a round below quorum. | `npm test` |
| Hosted workspace | Both database paths reach Supabase and the runtime pooler sees the applied schema. GitHub OAuth is enabled before testing three member accounts. | `npm run workspace:check -- --after-migrate` |

The demonstration terms hash is SHA-256 of the UTF-8 JSON array `["circlepot-testnet-approval-proof-v1", circleId, round, members, threshold]`, with the values supplied by the manifest and no extra whitespace. Run the [build and verification commands](../README.md#verify-the-soroban-contract) from the source checkout.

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
| T10 | P06, P07 | Open the landing page, walkthrough, and security page with no session. Confirm that the workspace requests GitHub sign-in and that a funded circle shows its settlement status. Public receipt links use confirmed transaction IDs. |
| T11 | P07 | Public audit and health never expose bank QR data, names from payout providers, invite tokens, session details, or secrets. Private routes enforce circle membership. |
| T12 | Deployment | An authorized tick runs from Supabase Cron. Reject unauthenticated requests. Check timeouts, stale status, lease expiry and recovery, and repeat on the stable demo deployment. |

## Test layers

- **Unit.** The Node test runner covers grace and calendar rules, payout state transitions, quorum math, quote bounds, and declared provider error classes.
- **Postgres integration.** Run migrations on a disposable database and exercise parallel votes, concurrent jobs, ledger deduplication, and transactional outbox writes. Check that claimed jobs recover when a lease expires.
- **Adapter contracts.** Use redacted provider fixtures for normal and failure responses. Run the real sandbox probes on demand with dedicated test accounts. Save the date, environment, and evidence references.
- **End to end.** Start clean with three test users. Use `/guide` to create and join the circle, send 20 test USDC each, and inspect the matched public audit. Verify the separate two-wallet approval at `/proof`. Exercise a connected provider settlement when its signing and quote checks pass. Test at mobile width and desktop.

## Dashboard browser suite

The suite runs a production build in Chromium against a scratch database on local PostgreSQL. It uses local OAuth and Stellar fixtures for sign-in, wallet ownership challenges, member enrollment, contribution reconciliation, payout approval and settlement, activity export, audit sharing, profile settings, and sign-out. It checks receipt alerts, appearance modes, and mobile navigation. The [Testnet pilot runbook](stellar-testnet-pilot.md) records the separate public-ledger verification.

The web CI workflow runs this fixture suite with PostgreSQL 17. For a hosted pilot, separately verify wallet sign-in and browser signing against the public Testnet and deployed auth and scheduler. Exercise revoking an audit link, recovering a submitted payout, and the first round reopening after a missed payment.

Run in a checkout with its development server stopped. The PostgreSQL login needs permission to create a scratch database. The suite creates and removes its own database and accepts a loopback database URL.

```powershell
docker run -d --rm --name circlepot-e2e-db -e POSTGRES_PASSWORD=circlepot_test -p 127.0.0.1:5544:5432 postgres:17
docker exec circlepot-e2e-db pg_isready -U postgres
npm ci
npx playwright-core install chromium
npm run build
$env:CIRCLEPOT_E2E_DATABASE_URL = 'postgres://postgres:circlepot_test@127.0.0.1:5544/postgres'
npm run test:e2e
docker stop circlepot-e2e-db
```

Set `CIRCLEPOT_E2E_CHROMIUM` to use an existing Chromium or Chrome executable. The hosted checklist covers live GitHub, Stellar and settlement-provider verification separately.

Set `CIRCLEPOT_E2E_WALLET_LOGIN=1` to add wallet sign-in coverage. The browser exercises both SDK transports using isolated signing fixtures, and the server uses public Horizon for the Testnet account lookup. The suite verifies signup, account linking, replay rejection, and revocation on supported pages and APIs.

## Edge-case coverage

| Area | Automated coverage | Hosted or operator check |
| --- | --- | --- |
| Access and circle formation | Invalid and expired invites, reissued links, concurrent joins and starts, role boundaries, replayed wallet challenges, and session revocation | Use three independent real wallet sessions and verify the invite returns to the correct circle after sign-in. |
| Pot setup | An expired job lease can be reclaimed. A wrong binding can be replaced while verification is queued. A running check or an opened round blocks replacement. | Check the original account for unexpected deposits before replacing its binding. Review signer loss or a changed custody configuration with the operator. |
| Contributions | Duplicate operations, wrong amount, sender, memo and issuer, timeout after broadcast, receipt recovery after a depleted balance, retry after the round advances, truncated provider history, the deadline boundary, and old-round memos | Check actual wallets, trustlines, and ledger receipts. Unmatched or post-completion transfers require operator reconciliation. |
| Calendar and held rounds | Month-end and DST deadlines, first-ledger timestamp precision, delayed timely payments that arrive after a hold, and late transfers outside the reopened window | Check the displayed timezone and a real missed deadline in a separate test circle. |
| Approval and settlement | Distinct votes, stale revisions, one new vote after decline, concurrent quorum, custody mismatch, exact-hash settlement, interrupted receipt recording, replay, and all three payout turns | Repeat with real member signatures for multisig. Test the operator’s receipt recovery before inviting other members. |
| Audit and privacy | Private-by-default audits, unlisting, link revocation, same-timestamp pagination, and organizer-only payment exceptions | Open the audit in a signed-out window before and after revocation, then check which wallet information the ledger links reveal. |

Run the [solo Testnet checklist](solo-testnet-checklist.md) before treating a hosted deployment as ready for testers. [Recovery checks](stellar-testnet-recovery.md) verify refunds against the original ledger payment, reserve credited contributions, stop an interrupted circle, and record exact confirmed receipts. Lost keys that leave a pot below its signing threshold, unsupported transfers, extended history gaps, and missing payments from members who previously received the pot still need operator review.

On 17 December 2026, an isolated application database and a fresh 2-of-3 Stellar Testnet pot verified two refunds with a disposable USDC issuer. One returned an unmatched 0.1 test USDC payment while the circle stayed active. The other returned a credited 1 test USDC contribution after the circle closed for a simulated signer loss. Two original members signed both transactions, and CirclePot recorded both confirmed receipts. [Unmatched payment refund](https://stellar.expert/explorer/testnet/tx/3668bd4135440a4e0a64d166802fafce3dfa0ddee3637d85f9520680cfb4f793) · [Interrupted round refund](https://stellar.expert/explorer/testnet/tx/af3b8353eef292c76198eeaaaf0b883659fd80b49387445d43efafe3d32e87f3)

## Two-minute demo

| Time | Show |
| --- | --- |
| 0:00 | A short explanation of rotating savings circles and the organizer trust problem |
| 0:15 | A three-person circle with 20 test USDC per person and two required approvals |
| 0:35 | The testnet wallet and three matched contributions, with at least one visible receipt |
| 0:55 | The Testnet contract, proposal hash, and two wallet-signed approval transactions at `/proof` |
| 1:15 | The funded round and its settlement status, or the provider outcome after a sandbox payout completes |
| 1:40 | The circle’s public audit, with one contribution receipt opened independently |
| 1:55 | One sentence on Stellar, Fystack and Gaian’s verified roles in this build |

If quota, account status, or a Testnet reset affects the live session, use a recording of a verified round and any still-valid receipts. State the current settlement status and the scope of the separate approval proof.

## Release candidate

Use the [hosted setup](../README.md#deploy-the-release-candidate) for the public landing page, the guide, and the GitHub-authenticated Postgres workspace. Verify a matched contribution receipt and the separate Soroban approval demonstration in a fresh browser session.

**Submission pitch.** CirclePot brings rotating savings circles to Stellar Testnet. Groups can agree on terms, invite members, and match test USDC contributions to a shared audit. The published Soroban proof shows how two registered wallets can approve a single set of round terms.

## Release and submission

- [ ] Run lint, type checking, tests, and a production build from the committed lockfile.
- [ ] Verify the deployed demo, callback URL, job scheduler, sandbox settings and status labels.
- [ ] Verify the public repo’s README includes setup, an architecture diagram, observed testnet/sandbox evidence, and simulation labels.
- [ ] Check tracked docs, fixtures, deployment logs, screenshots, and video for secrets and private payout data.
- [ ] Record the demo and prepare a short pitch under 150 words.
- [ ] Confirm each member’s linked GitHub and registration. Link the public repo and submit through the verified event flow by the internal 18 December target.
- [ ] Confirm the submission and revisit public links during the buffer and judging window.

The organizer lists a public linked repository, a GitHub-connected builder profile for each member, and a clear README. Check live submission fields and deadlines on the event page before finalizing the entry. [Rise In event requirements](https://www.risein.com/programs/build-your-bridge-hackathon)
