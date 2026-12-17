# CirclePot hosted Testnet QA

Tested on 17 December 2026 against the [CirclePot Vercel deployment](https://circlepot-save.vercel.app/). The test used Chromium at 1440 px and 320 px, with a separate browser context for each disposable member. The QA circles and Testnet records were kept for follow-up.

**Original hosted verdict.** The supervised Testnet rotation completed with nine matched contributions and three confirmed payouts. The unmatched-payment refund also settled. The hosted timeout was the main issue to resolve before inviting a larger group.

## Follow-up in the checkout

- A read-only comparison against the retained Testnet circle timed out with the previous database pipeline setting. With one in-flight query per connection, two full detail reads completed in about 2.5 seconds. The workspace now uses that setting and bounds database waits. Create, join, and start also check the saved result after an interrupted response. A retry of the same circle creation request reuses its circle ID.
- Activity and CSV now read confirmed refunds from the same query. The organizer's wallet setup card now displays the circle ID and links to pot registration instructions. Production verification requires deploying the updated build. The original hosted observations follow below.

## Findings

| Priority | Finding | Evidence and improvement |
| --- | --- | --- |
| High | Hosted workspace requests intermittently timed out | An authenticated circle-detail request received no response within 38 seconds, and a separate status request received no response within 12 seconds. The matching circle read through the workspace service and its database connection completed in about two seconds. In the same timing sample, the public landing and sign-in finished in about half a second. Trace request duration through Vercel and Supabase with request IDs before a larger Testnet pilot. |
| Medium | Refunded payments are missing from Activity and CSV | The hosted export returned HTTP 200 for the Refund filter, but its CSV omitted the confirmed refund in the QA circle. Code review found that Activity and CSV share a query with no refund entries. Add confirmed refunds to that query and verify both views with the same receipt. |
| Medium | Slow write requests give the user little recovery guidance | During browser testing the join form stayed on “Joining circle…” for over 40 seconds. A later read showed the member had joined. Circle creation also exceeded the first browser wait and returned HTTP 201 on a later attempt. Show a clear slow-request state and recover the result before offering a retry. Give circle creation an idempotency key so an ambiguous retry can return the original circle. The underlying cause of the delays remains open. |
| Medium | Starting a circle requires an operator handoff | Members can sign in and join, but an operator must provision and attach a pot before contributions open and must help settle supervised payouts and refunds. Give organizers a clear next action and show who owns each step, especially when the wallet stays queued. |
| Low | Wallet setup is discoverable only after the first failed Varial attempt on the sign-in page | A fresh browser gives a clear install message after clicking Continue with Varial. Put the extension requirement and an installation link beside that action, and explain the Albedo and GitHub alternatives there. |

## Security and privacy checks

- Signed-out workspace pages redirected to authentication. Signed-out private API calls rejected access, and protected responses had private, no-store caching. The scheduler rejected unauthenticated calls. The sign-in response included HSTS, frame-embedding protection, and `Referrer-Policy: no-referrer`.
- Invalid public-audit URLs and invalid pagination input were rejected. The lockfile dependency audit reported zero known production dependency advisories at the time checked.
- The hosted nonmember circle request timed out, leaving that authorization check inconclusive on the deployment. The isolated regression suite returned HTTP 404 for the same nonmember case.
- The current content security policy protects page embedding and the base URL. As defense in depth, consider a report-only resource policy first, then enforce a policy tested with Next.js and both wallet sign-in paths. The check establishes header coverage.

## Browser and operational coverage

- All ten release smoke checks passed. The status endpoint showed a configured workspace and current Stellar Testnet and scheduler observations. The deployed Soroban proof loaded.
- Landing, guide, security, proof, status, and sign-in rendered on desktop and mobile with no page exceptions or visible horizontal overflow in the sampled views. Automated axe checks found no WCAG A or AA violations on the six public pages sampled.
- GitHub sign-in reached GitHub's login page. Approval and linking for a real GitHub account remain to be tested. Four disposable wallet identities signed in through the hosted Stellar challenge API.
- A circle created from the browser returned HTTP 201. Both invited members joined, and the organizer's start request returned HTTP 202 with the circle in wallet provisioning. After the operator attached the disposable pot, the hosted scheduler verified it and opened Round 1.
- The hosted worker recorded a 0.10 test USDC payment without a memo as unmatched. The operator returned it to the original sender and recorded the confirmed refund in the hosted workspace database. The circle used a disposable Testnet issuer. [Original payment](https://stellar.expert/explorer/testnet/tx/b477fd34a6d4d064deb627e894e3f5068240d0d11af3db60dcb3b05b1f3f0354) · [Confirmed refund](https://stellar.expert/explorer/testnet/tx/f51b81d975f828f7dad6b1321a41d93b2dc9b11a40e96103cd9a2d4f56722186)
- The hosted payment endpoints prepared and submitted all three Round 1 contributions for 0.25 test USDC each. The test used disposable SDK wallets to sign the exact prepared transactions. [Member A](https://stellar.expert/explorer/testnet/tx/d8502ab95c2ef05c51ad409673c7360d0be79cdbf262d0f53ecd880f47a0d875) · [Member B](https://stellar.expert/explorer/testnet/tx/35b6e915bb3042390584a0ab12bda01294b8090f8b50f53e359b00e0c82043e3) · [Member C](https://stellar.expert/explorer/testnet/tx/3333612fb2082253855df284eeb89ccac695eb8e6378deaf8b59138bd8267b61)
- Two distinct members approved the Round 1 payout through the hosted voting endpoint. The operator signed and recorded the 0.75 test USDC payout to the locked recipient. The confirmed receipt opened Round 2. [Round 1 payout](https://stellar.expert/explorer/testnet/tx/eac0b96b6b7dcb7ba5c56f7179d96203b0c8b43d1dfd5edc695b6cf9421fd497)
- Round 2 repeated the three contributions and two approvals, paid the second member 0.75 test USDC, and opened Round 3. [Round 2 payout](https://stellar.expert/explorer/testnet/tx/8c14224607996d00dc9dec92af785a60ca53dd79fa0e843f81e055288b44c8fa)
- Round 3 paid the final member 0.75 test USDC. The hosted database recorded all three rounds as paid and the circle as completed, with three matched contributions in each round. [Round 3 payout](https://stellar.expert/explorer/testnet/tx/31183c0ad9c03bdeb5b211681c2e4890aea53f1351bc41363371025b381f896c)
- The main rotation exercised real signed Testnet transactions and the hosted payment and voting endpoints. Operator work used the supported recovery and payout commands. The retained credentials let the owner repeat the browser wallet prompts with the test identities.
- The isolated browser regression suite passed wallet signup, GitHub account linking with an OAuth fixture, session revocation, protected routes, circle creation and invites, contribution reconciliation, payout settlement, activity export, audit link revocation, and mobile navigation.
- Gaian settlement was disabled and Fystack custody verification was pending in the deployment status. The hosted testing scope was Stellar Testnet.
