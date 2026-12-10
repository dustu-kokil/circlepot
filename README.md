# CirclePot

CirclePot is a testnet prototype for rotating savings circles. Members contribute test USDC on Stellar, approve the scheduled payout, and follow its progress through a public audit trail. The project targets the Build Your Bridge 2026 Stellar Payments track.

## Start here

| Document | What it owns |
| --- | --- |
| [Implementation plan](docs/implementation-plan.md) | The 10–20 December build schedule, first tasks, milestones, and release gates |
| [Product requirements](docs/product.md) | MVP scope, member journeys, screens, and acceptance criteria |
| [Stack decisions and research](docs/stack-decisions.md) | Selected stack, free-tier limits, alternatives, and primary sources |
| [System architecture](docs/architecture.md) | Runtime, module boundaries, payout sequencing, recovery, and security |
| [Data model and API](docs/data-and-api.md) | Data ownership, state transitions, routes, and implementation contracts |
| [Integration runbook](docs/integrations.md) | Stellar, Fystack, and Gaian setup, probes, and fallbacks |
| [Verification and demo](docs/verification-and-demo.md) | Test cases, demo walkthrough, and submission checklist |

## Run the local prototype

With Node.js 24 installed, run these commands from the repository root.

```powershell
npm.cmd ci
npm.cmd run dev
```

Open [localhost on port 3000](http://127.0.0.1:3000). The demo starts with An’s contribution already recorded. Record Linh’s contribution, switch to Minh and contribute, then approve from two different member profiles. Switch to An to run the simulated payout. Open the public audit or go to the next round from the payout tracker.

The demo saves each browser session to local SQLite under `.circlepot/`. All payments, signing, and provider results are simulated. The member selector represents demo identities. Supabase sign-in and real Stellar Testnet and Gaian sandbox requests are scheduled in the [next phases](docs/implementation-plan.md#prototype-phases).

Run `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd test`, and `npm.cmd run build` to verify changes.
