# Data model and API

Updated 10 December 2026. These are implementation contracts for the first migrations and route handlers.

## Value conventions

- Use UUID primary keys and UTC `timestamptz` for instants. Calculate deadlines from each round’s opening time in the circle’s IANA time zone. Weekly periods add seven local calendar days. Monthly periods add one calendar month and clamp to the last day of a shorter month.
- Store classic Stellar asset amounts as signed-64-bit-compatible integer base units with seven decimal places and check positivity and overflow. Use `bigint` in TypeScript. Serialize amounts as decimal strings. Store fiat amounts as currency and integer minor units. Represent rates as exact decimals and tolerance in basis points.
- Define a network and asset code plus issuer for each live pot. Include network in ledger uniqueness and display it alongside references. Generate short ASCII round/member memos within Stellar’s 28-byte `MEMO_TEXT` limit.
- Persist both an internal timestamp and source timestamp where available. Treat external IDs as opaque strings. Prefer stable internal enum values with UI copy mapped independently.

## Tables and constraints

| Table | Main fields and invariants |
| --- | --- |
| `profiles` | Auth user ID, display name, created time. Auth owns identity and email. |
| `circles` | Organizer, name, unique audit slug, status, member count, amount, period, timezone, grace period, threshold, immutable environment/mode, optional wallet reference. |
| `invitations` | Circle, unique token hash, expiry, revocation, use limit and use count. Lock invitation and circle while claiming a slot. |
| `members` | Circle, user, payout slot, encrypted destination, masked summary, beneficiary fingerprint, lock time. Unique `(circle_id, user_id)` and `(circle_id, slot)`. |
| `wallets` | One per circle, provider and external wallet ID, network, public address, asset issuer, provisioning stage, Horizon cursor. Unique active `(network, address)`. Shared custody addresses across circles would require a new accounting design. |
| `rounds` | Circle, index, winner member, open time, due time, grace cutoff, status. Unique `(circle_id, index)` and one nonterminal round per circle. |
| `round_members` | Round, circle member, wallet, expected amount and memo. Unique `(round_id, member_id)` and `(wallet_id, memo)` so prior-round payments can be identified. |
| `ledger_payments` | Wallet, network, Horizon operation ID, paging token, transaction hash, source, destination, asset, amount, memo, ledger close time, matching outcome. Unique `(network, operation_id)`. |
| `contributions` | Round member, ledger payment. Both are unique. Add a contribution only for a qualifying, confirmed ledger payment. |
| `payout_intents` | Unique round, fixed recipient, immutable locked destination version, status, active revision. |
| `payout_revisions` | Unique `(intent_id, revision)`, pot debit cap, minimum local amount, currency, destination fingerprint, estimate, fee, tolerance, and approval threshold. Frozen at creation. |
| `votes` | Revision, member, choice and timestamp. Unique `(revision_id, member_id)`. Validate membership in the same circle as the revision. |
| `payout_attempts` | Intent, revision, attempt number, mode, state, quote/order/signing IDs, expected hash, expiries, optional encrypted signed envelope, external effect checkpoints, safe error class. Unique `(intent_id, attempt_number)`, unique order ID per provider environment, and one active attempt per intent. |
| `payout_receipts` | Unique intent, attempt, reference IDs, settled amounts, observed state, and completion time. Simulation receipts have no live references. |
| `events` | Circle, type, timestamp, actor ID where applicable, internal metadata. Append alongside transitions. Build public-safe payloads through an explicit field allowlist. |
| `webhook_inbox` | Provider, event ID or stable digest, received time, verified minimal payload, processing state. Unique provider/environment plus event identity. |
| `jobs` | Unique business key, kind, target ID, state, `run_after`, lease expiry, execution token, attempt count, last safe error. Index due jobs by state and run time. |

Add foreign keys and enforce parent scope in commands and composite references where appropriate. Check that the winner belongs to the circle. Lock the round row while classifying accepted contributions and the intent row while counting votes. Use financial uniqueness constraints as a second defense against concurrent processing.

The Phase 2 migration creates profiles, circles, memberships, invites, events, and jobs in the private `circlepot` schema. Formation stores a fixed Vietnam demo destination confirmation per member. Provider-validated payout destinations follow in a later phase.

The Phase 3 migration adds the testnet wallet binding, rounds, round-specific memos, ledger operations, and matched contributions. The wallet stores the latest reconciled ledger sequence and hash alongside its paging token to detect a reset or a gap. Unmatched payment outcomes and round transitions persist in the same database transactions as their source records.

Phase 4 adds `payout_intents`, `payout_revisions`, and `payout_votes` for the rehearsal. The first revision snapshots the locked recipient, sample quote terms, and approval threshold. One vote is permitted per round-member and revision. The quorum transaction queues one readiness check. The job records a blocked rehearsal, and the underlying round remains `FUNDED`. Provider settlement requires a separate executable proposal and fresh approvals.

Phase 5 adds private `demo_sessions` and `runtime_checks`. Hosted demo sessions expire after seven days. Runtime checks store a service name, a coarse outcome, and the observed and last successful timestamps.

## State transitions

| Entity | Successful path | Exceptions |
| --- | --- | --- |
| Circle | `DRAFT → FORMING → PROVISIONING → ACTIVE → COMPLETED` | Cancel an unused circle before it receives funds. Retain provisioning progress and expose recoverable errors while in `PROVISIONING`. |
| Round | `OPEN → FUNDED → AWAITING_APPROVAL → APPROVED → PAYING → PAID` | `OPEN → LATE` at due time, and `LATE → FUNDED` when fully paid within grace. Hold at `ON_HOLD` for unresolved expiry or reconciliation. A reconciled applicable case resumes the appropriate stage. |
| Intent | `PREPARING → AWAITING_APPROVAL → APPROVED → PAYING → COMPLETED` | Declined or out-of-tolerance terms move to `NEEDS_REAPPROVAL`. A new revision moves back to `AWAITING_APPROVAL`. `NEEDS_RECONCILIATION` holds unresolved external effects. |
| Payout attempt | `QUOTING → ORDER_PENDING → ORDERED → SIGNING → SIGNED → SUBMITTING → STELLAR_CONFIRMED → VERIFYING → COMPLETED` | `FAILED_SAFE` requires proof a replacement is safe. `NEEDS_RECONCILIATION` records ambiguity. Keep polling and retrying eligible steps within the current state. |

Use the entity’s durable records to reconstruct state after a crash. A new vote revision never clears an unresolved order, signature, or debit. Prefund and simulated modes skip inapplicable provider steps and record the actual evidence for their mode. Persist any changes to round and intent projections in the same transaction as the event.

## HTTP routes

All mutation bodies use Zod validation and a request-size limit. Return a resource or status after the transaction commits. Use a generic not-found response where revealing membership or resource existence would leak data. Error bodies contain a stable `code` and human-readable `message`. Return `409` for invalid state transitions or conflicting votes.

| Method and path | Caller | Contract |
| --- | --- | --- |
| `GET /auth/callback` | OAuth redirect | Exchange the Supabase auth code and redirect to an allowlisted local path. |
| `GET /api/circles` | Signed-in user | List the user’s circles and next actions. |
| `POST /api/circles` | Signed-in user | Create a circle and initial invitations from validated rules. |
| `POST /api/circles/:id/invite` | Organizer | Issue a replacement invitation for the remaining slots and revoke prior links. |
| `POST /api/circles/:id/join` | Invite holder with session | Claim a vacant slot using the invite and confirm a sandbox destination. The server validates destination data before locking it. |
| `POST /api/circles/:id/start` | Organizer | Freeze rules and request wallet provisioning. Return `202` for pending work. Repeated requests return the same provisioning result. |
| `GET /api/circles/:id` | Circle member | Return circle, current round, contribution instructions for the caller, and masked activity. |
| `POST /api/intents/:id/vote` | Round member | Accept `revision` and `decision` (`APPROVE` or `REJECT`). Repeating the same vote returns the current result. Stale revisions and conflicting votes return `409`. |
| `GET /api/public/circles/:slug/audit` | Public | Return 20 matched Testnet contributions or lifecycle milestones per page using the opaque audit link and an optional `before` cursor. The projection excludes private member, invite, exception, and destination details. |
| `GET /api/status` | Public | Show whether the local simulation is enabled and report coarse observed health. A check becomes stale after three minutes. Manual runs and authenticated scheduler dispatches have separate timestamps. |
| `POST /api/webhooks/fystack`, `POST /api/webhooks/gaian` | Verified provider | Deduplicate signed events and enqueue reconciliation. |
| `POST /api/internal/jobs/tick` | Scheduler or local administrator | Authorize with the scoped bearer secret, run bounded work, and return a summary with no sensitive data. |

Private reads exclude other members’ contact data, raw QR codes, bank details, invite secrets, and configuration. Public reads use member aliases or slot numbers and explicitly public payment amounts and references. Keep verified provider payloads and reconciliation diagnostics private.
