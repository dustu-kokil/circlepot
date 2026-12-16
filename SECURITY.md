# Security Policy

## Scope and Current Environment

CirclePot is a savings-circle workspace and verification system built with Next.js, Supabase (Auth and PostgreSQL), Stellar Testnet Horizon, and a Soroban contract (`CircleRegistry`).

- **Testnet-only operation.** The application currently operates on **Stellar Testnet** using test USDC and payout rehearsals. Live fiat settlement is disabled, and sandbox diagnostic scripts (such as Gaian sandbox quoting) must only be run with non-production sandbox credentials.
- **In-scope components:**
  - Web application, API routes, and server domain logic (`src/`)
  - Database schema and SQL migrations (`drizzle/`)
  - Operator and verification scripts (`scripts/`)
  - Soroban smart contract (`contracts/circle-registry/`)
  - Container and deployment configuration (`Dockerfile`, `compose.yaml`, `vercel.json`)

## Reporting a Vulnerability

Please **do not** open a public GitHub issue, discussion, or pull request to report a security vulnerability.

Instead, report vulnerabilities privately through one of the following channels:

1. **GitHub Private Vulnerability Reporting (preferred):** Submit a draft advisory at [github.com/dustu-kokil/circlepot/security/advisories/new](https://github.com/dustu-kokil/circlepot/security/advisories/new).
2. **Direct maintainer contact:** Email **souvikmandals10@gmail.com** with `[SECURITY] CirclePot:` in the subject line.

To help us reproduce and resolve the issue quickly, please include:

- A clear description of the vulnerability and the affected route, module, script, or contract function
- Step-by-step reproduction instructions or a minimal proof of concept
- The potential impact (for example, unauthorized circle access, payment matching bypass, or secret exposure)
- Any suggested mitigation or patch, if available

### Response Expectations

- **Acknowledgment:** Within 72 hours of receiving a report.
- **Triage and status update:** Within 7 days, including whether the report is accepted and the planned remediation path.
- **Coordinated disclosure:** We ask that you give us reasonable time to investigate, ship a fix, and verify the remediation before disclosing details publicly.

CirclePot does not currently operate a paid bug bounty program. Validated reports are credited in release notes or advisories if the reporter wishes.

## Security Architecture Summary

Key controls currently implemented in the repository include:

- **Authentication and session handling.** Members authenticate with a one-use Stellar wallet challenge or through GitHub OAuth backed by Supabase Auth. Session cookies are `HttpOnly` with `SameSite=Lax`, with `Secure` enabled for HTTPS. Private workspace and audit routes use `Cache-Control: private, no-store` and `Referrer-Policy: no-referrer`.
- **Server-side authorization and invitations:** Circle membership and organizer permissions are checked server-side on every mutation and private read. Invitation tokens are stored as SHA-256 hashes with explicit expiration and usage limits.
- **Database isolation and TLS:** Workspace tables live in a dedicated `circlepot` Postgres schema (`REVOKE ALL ON SCHEMA circlepot FROM PUBLIC`) accessed in production via a restricted `circlepot_runtime` role. Remote Postgres connections enforce TLS certificate and hostname verification (`rejectUnauthorized: true`), with the Supabase root CA pinned in `src/server/db/supabase-ca.ts`.
- **Payment reconciliation and Soroban proof:** Stellar Testnet contributions are matched against confirmed Horizon operations (network passphrase, destination, asset code and issuer, exact stroop amount, round memo, and round time window). The `CircleRegistry` Soroban contract enforces registered-member wallet authorization (`require_auth`), a fixed round terms hash, and single-vote invariants.
- **Payout custody.** Supervised pots depend on the external operator. Opt-in multisig pots use a Stellar majority of the locked member wallets with the master key disabled. App votes authorize preparation of a specific payout. The separate Soroban registry records demonstration votes.
- **Audit sharing and rate limits.** New circles have sharing disabled. Organizers can revoke access to active share links. Stellar transactions remain publicly accessible on the network. Authenticated Horizon-backed payment and balance routes use per-user and shared request limits.
- **Internal job endpoints and local demo isolation:** `POST /api/internal/jobs/tick` requires a bearer `JOB_TICK_SECRET` of at least 32 characters and a configured database. The interactive `/api/demo` simulation endpoint is active only when `NODE_ENV === "development"` and `VERCEL !== "1"`.
- **Secret and container hygiene:** Local environment files (`.env*` except `.env.example`) are ignored by both Git (`.gitignore`) and Docker builds (`.dockerignore`). The development container runs as the non-root `node` user and binds published ports to `127.0.0.1`.

## Expected Public Information (Out of Scope)

The following behavior is intentional and does not constitute a vulnerability by itself:

- Public `/proof`, `/status`, and shared `/audit/[id]` or `/audit/testnet/[slug]` pages expose confirmed Stellar Testnet transaction hashes, contract addresses, and coarse service health states.
- Testnet wallet addresses, Soroban contract IDs, and demonstration terms hashes in `contracts/circle-registry/testnet-proof.json` are public verification artifacts.

## Contributor Secret Hygiene

- Never commit `.env.local`, `.env.release.local`, private Stellar keys, or third-party sandbox credentials (`DATABASE_URL`, `DATABASE_MIGRATION_URL`, `JOB_TICK_SECRET`, `GAIAN_API_SECRET`).
- If you believe a credential or key was accidentally committed, rotate or revoke it immediately and notify the maintainer.
