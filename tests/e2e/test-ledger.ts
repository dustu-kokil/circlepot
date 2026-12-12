import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { Keypair } from "@stellar/stellar-sdk";
import { and, eq } from "drizzle-orm";
import type { RuntimeDatabase } from "../../src/server/db/runtime.ts";
import { jobs, roundMembers, rounds } from "../../src/server/db/schema.ts";
import { attachWallet } from "../../src/server/domain/contributions/ledger.ts";
import { runTestnetTick } from "../../src/server/domain/contributions/runner.ts";
import { circleTestnetIssuer, type IncomingStellarPayment, type StellarPage } from "../../src/server/integrations/stellar/horizon.ts";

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
      const claims = await db.select().from(roundMembers).where(eq(roundMembers.roundId, round.id));
      const claim = claims[index];
      assert.ok(claim);
      const id = String(++cursor);
      page = { drained: true, entries: [{ cursor: id, payment: {
        id, hash: createHash("sha256").update(id).digest("hex"), memo: claim.memo, amount: claim.expectedAmount,
        assetCode: "USDC", assetIssuer: circleTestnetIssuer, closedAt: new Date(round.openedAt.getTime() + 1_000), ...changes,
      } }] };
      await tick();
    },
  };
}
