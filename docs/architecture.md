# System architecture

Updated 10 December 2026. The [data and API reference](data-and-api.md) defines persistence and state transitions. The [integration runbook](integrations.md) defines provider contracts and open checks.

## Runtime and trust boundaries

```mermaid
flowchart LR
    Browser["Browser"] --> Web["Next.js UI and HTTP routes"]
    Browser <-->|"Sign-in redirects"| Auth["Supabase Auth"]
    Web -->|"Authenticated commands and reads"| Domain["Circle, round and approval services"]
    Domain --> DB[("Supabase Postgres")]
    Cron["Supabase Cron / pg_net"] -->|"Authenticated tick"| Jobs["Next.js bounded Node job runner"]
    Jobs --> DB
    Jobs --> Horizon["Stellar Testnet Horizon"]
    Jobs --> Fystack["Fystack custody adapter"]
    Jobs --> Gaian["Gaian payout adapter"]
    Fystack -.->|"Verified event"| Web
    Gaian -.->|"Verified event"| Web
    Web -->|"Audit projection"| DB
```

- Web routes authenticate and authorize commands, serve read models, and record verified inbound events. The browser receives public Auth configuration and passes sign-in redirects through the configured Auth provider. It receives no database or partner credentials.
- Domain services own authorization, invariants, and state transitions. In one transaction, write command state, append its event, and enqueue follow-up work. Keep all network calls outside SQL transactions.
- Job handlers own external effects. Signing authorizes a narrowly scoped operation tied to an approved, immutable intent. Wallet setup has a separate action that can fund reserve and establish the configured trustline.
- Postgres is authoritative for rules, votes, workflow state, and job history. Horizon is authoritative for confirmed ledger operations. Gaian is authoritative for its sandbox order outcome. Provider webhooks expedite reconciliation while polling repairs missed deliveries.
- Deploy the web app and database near each other. Enable the scheduler on one stable deployment URL. Give preview deployments a separate test database or fixture mode and keep real sandbox scheduling disabled by default.

## Repository layout

```text
src/
  app/                     # pages, layouts, route handlers
  components/              # shared UI and screen components
  server/
    auth/                  # Supabase session and authorization helpers
    domain/
      circles/             # invitations, rules, wallet setup request
      rounds/              # contributions, timetables, round transitions
      payouts/             # proposal terms, voting, settlement state
    db/                    # Drizzle schema and server-only queries
    jobs/                  # claim/run/complete and scoped job handlers
    integrations/          # Stellar, Fystack, Gaian and fixtures
    audit/                 # private activity and public projection
drizzle/                   # checked-in migrations
scripts/                   # probes, fixtures, local tick entry point
tests/                     # domain, Postgres and browser verification
docs/                      # implementation specifications
```

Use one npm package. Keep providers out of domain models. Normalize amounts, status, order references, and failure class at the adapter boundary. Reserve Next.js handlers for request parsing and translation to application commands. Keep secret-bearing modules server-only.

## Main workflows

1. **Form and provision.** Organizer starts a fully formed circle. The transaction freezes rules and destinations and enqueues provisioning under a stable circle key. The job persists the custody wallet ID, checks the testnet account, funds XLM reserve, and verifies the USDC trustline. In one transaction, mark the wallet ready, initialize its Horizon cursor from a checkpoint preceding contribution eligibility, and open the first round.
2. **Reconcile contributions.** Poll Horizon account payments in ascending cursor order. For each confirmed operation, verify network, destination, asset code and issuer, amount, round-specific memo, and round window. Read the transaction memo when it is absent from the operation payload. Persist the operation, classification, and cursor in the same commit. The last qualifying payment creates exactly one intent and enqueues proposal preparation. Contribution timing is based on the ledger close timestamp. Reconcile through the grace cutoff before closing eligibility to backfill timely payments already on-chain.
3. **Prepare and approve.** Fetch or derive verified destination and rate terms inside the active provider mode. Store an immutable revision before accepting votes. Lock the intent row while inserting a vote and evaluating quorum. The threshold transition enqueues one payout job for the revision. A rejection that makes quorum mathematically unreachable ends that revision. Explicit reproposal uses a new revision and fresh votes.
4. **Order and sign.** Re-quote with the locked destination and spend ceiling. If the minimum net amount or any bound is violated, request new approval. Persist the quote metadata and external call intent before placing an order. Validate Gaian’s unsigned XDR against the approved pot and order. Persist the validated transaction hash, signing request reference, and expiry. Require sufficient remaining time for signing and submission. Use the same job invocation for quote through submit when it can stay within its budget. Resume from checkpoints after an interruption.
5. **Submit and settle.** Persist signed XDR and the expected hash before submission. Reconcile uncertain broadcasts by hash before any replacement. Verify the confirmed hash with Gaian. Poll or process verified events until the terminal state is known. On success, write the receipt, close the current round, and open the next one atomically, or complete the circle after the final round.

## Scheduling and recovery

- Use `POST /api/internal/jobs/tick` with a scoped bearer secret. Store the scheduler copy in Supabase Vault and the application copy in server environment configuration. Use HTTPS and a stable URL. Configure the `pg_net` timeout for the tick, and keep the app deadline inside that window and the host’s function limit.
- Start with a 60-second schedule, a 25-second app deadline, and a 30-second HTTP timeout. Smoke-test both values on the deployed plan. A tick claims a bounded set of due jobs using `FOR UPDATE SKIP LOCKED`, sets a lease and execution token, and exits at the deadline. Pending wallet creation, signing, submission confirmation, and order polling can continue in later ticks. Prioritize payout work with an active order expiry while preserving time for contribution polling.
- Use stable business keys, job attempt counts, and backoff with jitter for transient reads. Persist external call state before dispatch. A worker may commit progress only while its lease token is current. Use provider idempotency keys where the API supports them. A lease controls local writes. Provider reconciliation resolves an external call whose outcome is unknown.
- Lock by circle wallet for payout operations to control Stellar sequence use. Persist an attempt for order placement, signing, and submission. A timeout on order creation without a recoverable order ID or documented replay method requires review. If an order exists and the transaction lifetime is still open, reuse that order and exact transaction where retry is safe. A replacement requires verified evidence that the previous transaction cannot debit the pot and that any provider order has been reconciled.
- After a confirmed Stellar debit, a provider failure moves the payout to reconciliation. Track the order and verify any confirmed refund or return before allowing another debit. Keep the round closed to a second payout or next round during reconciliation.
- Emit structured logs with job ID, stage, and provider outcome class. Status includes the age of the last successful tick and last successful check for each provider. Persist evidence through restarts and keep sensitive data out of logs.

## Envelope and secret handling

Before requesting the Stellar payout signature, validate the testnet signing context, source account, relevant operation source, operation count and type, recipient, asset and issuer, exact amount, memo, fee cap, finite time bounds, and applicable sequence. Derive the expected transaction hash from the validated envelope with the configured network passphrase. Check that the signer returns the same transaction and a valid expected signer signature. Restrict the first release to the specific envelope shapes proven in the sandbox probe. For a provider operation that signs and broadcasts in one call, require equivalent preflight validation and an independently verifiable result before selecting that mode.

Authorize from the verified user session and database membership. Check same-origin for browser mutations, hash invite tokens, and keep database access server-side. Invite generation, joining, voting, and wallet linking use per-account limits. Wallet sign-in uses shared PostgreSQL limits across instances, with a service-wide budget and per-client limits when Vercel supplies the client address. Scheduled jobs remove expired rate-limit records. Encrypt payout destination data and any recoverable signed envelopes using a server-side key with authenticated encryption. Use raw request bodies to verify webhook signatures and enforce the provider’s replay protections before storing a deduplicated inbox record. Expose public audit records through an explicit field allowlist. Give testnet credentials and fixture modes their own environment configuration.

App approval and MPC signing address different risks. An app or provider credential compromise can bypass member consent if the provider policy does not independently enforce it. Record the proven enforcement mode and the isolation limits of any self-hosted setup.
