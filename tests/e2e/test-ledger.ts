import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { Keypair, Networks } from "@stellar/stellar-sdk";
import { and, asc, eq } from "drizzle-orm";
import type { RuntimeDatabase } from "../../src/server/db/runtime.ts";
import { jobs, members, payoutIntents, roundMembers, rounds } from "../../src/server/db/schema.ts";
import { attachWallet } from "../../src/server/domain/contributions/ledger.ts";
import { runTestnetTick } from "../../src/server/domain/contributions/runner.ts";
import { prepareStellarPayout, recordStellarPayout } from "../../src/server/domain/payouts/stellar.ts";
import { circleTestnetIssuer, HorizonTestnet, type IncomingStellarPayment, type StellarPage } from "../../src/server/integrations/stellar/horizon.ts";

export function testLedger(db: RuntimeDatabase) {
  const hash = "a".repeat(64);
  let cursor = 10;
  let page: StellarPage = { drained: true, entries: [] };
  const stellar = {
    inspectWallet: async () => ({ ready: true as const, cursor: "10", ledger: 100, hash }),
    head: async () => ({ ledger: 101, oldestLedger: 1, hash, closedAt: new Date() }),
    payments: async () => page,
  };

  async function tick() {
    await db.update(jobs).set({ runAfter: new Date(0) }).where(eq(jobs.state, "PENDING"));
    await runTestnetTick(db, stellar);
  }

  return {
    tick,
    async attach(circleId: string) {
      await attachWallet(db, circleId, Keypair.random().publicKey(), circleTestnetIssuer, "e2e-wallet");
      await tick();
    },
    async pay(circleId: string, index: number, changes: Partial<IncomingStellarPayment> = {}) {
      const [round] = await db.select().from(rounds).where(and(eq(rounds.circleId, circleId), eq(rounds.number, 1)));
      assert.ok(round);
      const claims = await db.select({ claim: roundMembers, source: members.destination }).from(roundMembers)
        .innerJoin(members, eq(roundMembers.memberId, members.id)).where(eq(roundMembers.roundId, round.id)).orderBy(asc(members.slot));
      const { claim, source } = claims[index];
      assert.ok(claim);
      const id = String(++cursor);
      page = { drained: true, entries: [{ cursor: id, payment: {
        id, hash: createHash("sha256").update(id).digest("hex"), memo: claim.memo, amount: claim.expectedAmount, from: source,
        assetCode: "USDC", assetIssuer: circleTestnetIssuer, closedAt: new Date(round.openedAt.getTime() + 1_000), ...changes,
      } }] };
      await tick();
    },
    async settle(circleId: string) {
      const [proposal] = await db.select({ id: payoutIntents.id }).from(payoutIntents)
        .innerJoin(rounds, eq(rounds.id, payoutIntents.roundId)).where(eq(rounds.circleId, circleId));
      assert.ok(proposal);
      let observedHash = "";
      const horizon = new HorizonTestnet("https://testnet.fixture", async (input) => {
        const path = new URL(input.toString()).pathname;
        if (path === "/") return Response.json({ network_passphrase: Networks.TESTNET, history_latest_ledger: 101, history_elder_ledger: 1 });
        if (path === "/ledgers/101") return Response.json({ sequence: 101, hash, closed_at: new Date().toISOString(), base_reserve_in_stroops: 5_000_000, base_fee_in_stroops: 100 });
        if (path.endsWith("/payments")) return Response.json({ _embedded: { records: [] } });
        if (path.startsWith("/accounts/")) return Response.json({
          account_id: path.split("/").at(-1), sequence: "100", subentry_count: 1, num_sponsored: 0, num_sponsoring: 0,
          balances: [{ asset_type: "native", balance: "10" }, {
            asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: circleTestnetIssuer, balance: "100", limit: "1000", is_authorized: true,
          }],
        });
        if (observedHash && path === "/transactions/" + observedHash) {
          return Response.json({ hash: observedHash, successful: true, memo_type: "text" });
        }
        return new Response(null, { status: 404 });
      });
      const payout = await prepareStellarPayout(db, horizon, proposal.id);
      observedHash = payout.hash;
      await recordStellarPayout(db, horizon, proposal.id, observedHash);
      return observedHash;
    },
  };
}
