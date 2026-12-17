import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { Keypair, Networks, Transaction, TransactionBuilder } from "@stellar/stellar-sdk";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import * as schema from "../src/server/db/schema.ts";
import { createCircleSchema } from "../src/server/domain/circles/rules.ts";
import { CircleService } from "../src/server/domain/circles/service.ts";
import { activateWallet, attachWallet, reconcilePage } from "../src/server/domain/contributions/ledger.ts";
import {
  circleRecoveryStatus, closeCircleForRecovery, importTerminalPayment, prepareRefund, recordRefund, releaseRefund,
} from "../src/server/domain/payouts/recovery.ts";
import { HorizonTestnet, type StellarHead } from "../src/server/integrations/stellar/horizon.ts";

test("recovery preserves credited funds, returns only verified payments, and closes a missed round safely", async () => {
  const engine = new PGlite();
  try {
    await engine.exec("CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY);");
    const db = drizzle(engine, { schema });
    await migrate(db, { migrationsFolder: "./drizzle" });
    const service = new CircleService(db);
    const people = [randomUUID(), randomUUID(), randomUUID()];
    const member = people.map(() => Keypair.random().publicKey());
    const pot = Keypair.random().publicKey();
    const issuer = Keypair.random().publicKey();
    const opened = new Date(Date.now() - 60_000);
    const now = new Date();
    const chainHash = "b".repeat(64);
    for (const [index, userId] of people.entries()) {
      await db.insert(schema.profiles).values({ userId, testnetAddress: member[index], createdAt: opened });
    }
    const circle = await service.create(people[0], createCircleSchema.parse({
      name: "Recovery fixture", memberCount: 3, contribution: "20", period: "WEEKLY", graceDays: 0,
      timeZone: "UTC", approvalThreshold: 2, destination: member[0],
    }));
    for (const index of [1, 2]) await service.join(people[index], circle.id, {
      token: circle.invitation.token, destination: member[index],
    });
    await service.start(people[0], circle.id);
    const walletId = await attachWallet(db, circle.id, pot, issuer, "recovery-fixture", "MEMBER_MULTISIG");
    await db.transaction((tx) => activateWallet(tx, circle.id, walletId, { ready: true, cursor: "10", ledger: 10, hash: chainHash }, opened));
    const [round] = await db.select().from(schema.rounds);
    const detail = await service.detail(people[0], circle.id);
    const memo = detail.ledger.round?.own?.memo;
    assert.ok(memo);
    const head: StellarHead = { ledger: 10, hash: chainHash, oldestLedger: 1, closedAt: now };
    const operations = new Map([
      ["11", { from: member[0], amount: "20", hash: "1".repeat(64) }],
      ["12", { from: member[1], amount: "5", hash: "2".repeat(64) }],
      ["13", { from: member[2], amount: "3", hash: "3".repeat(64) }],
    ]);
    await db.transaction((tx) => reconcilePage(tx, circle.id, walletId, "10", head, { drained: true, entries: [
      { cursor: "11", payment: { id: "11", hash: "1".repeat(64), amount: 200_000_000n, from: member[0],
        assetCode: "USDC", assetIssuer: issuer, memo, closedAt: now } },
      { cursor: "12", payment: { id: "12", hash: "2".repeat(64), amount: 50_000_000n, from: member[1],
        assetCode: "USDC", assetIssuer: issuer, memo: null, closedAt: now } },
    ] }));
    const [matched] = await db.select().from(schema.ledgerPayments).where(eq(schema.ledgerPayments.operationId, "11"));
    const [exception] = await db.select().from(schema.ledgerPayments).where(eq(schema.ledgerPayments.operationId, "12"));

    const receipts = new Set<string>();
    let balance = "24";
    let sequence = "100";
    let networkTime = now;
    let oldest = opened;
    let wrongDestination = false;
    let signers = member.map((key) => ({ key, type: "ed25519_public_key", weight: 1 }));
    const horizon = new HorizonTestnet("https://recovery.example", async (input) => {
      const path = new URL(input.toString()).pathname;
      if (path === "/") return Response.json({ network_passphrase: Networks.TESTNET, history_latest_ledger: 10, history_elder_ledger: 1 });
      if (path === "/ledgers/10" || path === "/ledgers/1") {
        return Response.json({ hash: chainHash, sequence: Number(path.split("/").at(-1)),
          closed_at: (path.endsWith("/1") ? oldest : networkTime).toISOString(), base_reserve_in_stroops: 5_000_000, base_fee_in_stroops: 100 });
      }
      if (path.startsWith("/accounts/")) {
        const address = path.split("/").at(-1);
        return Response.json({ account_id: address, sequence, subentry_count: 2, num_sponsored: 0, num_sponsoring: 0, signers,
          thresholds: { low_threshold: 2, med_threshold: 2, high_threshold: 2 }, balances: [
            { asset_type: "native", balance: "10" },
            { asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: issuer, balance: address === pot ? balance : "0",
              limit: "100", is_authorized: true },
          ] });
      }
      if (path.startsWith("/operations/")) {
        const id = path.split("/").at(-1)!;
        const operation = operations.get(id);
        if (!operation) return new Response(null, { status: 404 });
        return Response.json({ id, paging_token: id, type: "payment", transaction_successful: true, transaction_hash: operation.hash,
          created_at: now.toISOString(), to: wrongDestination ? member[0] : pot, from: operation.from,
          amount: operation.amount, asset_code: "USDC", asset_issuer: issuer });
      }
      const hash = path.split("/").at(-1)!;
      return receipts.has(hash) ? Response.json({ hash, successful: true, memo_type: "text", created_at: now.toISOString() })
        : new Response(null, { status: 404 });
    });

    await assert.rejects(prepareRefund(db, horizon, matched.id), /ineligible/);
    await assert.rejects(closeCircleForRecovery(db, horizon, circle.id, "MISSED_CONTRIBUTION"), /ineligible/);
    await assert.rejects(importTerminalPayment(db, horizon, circle.id, "13"), /while it is active/);
    await assert.rejects(prepareRefund(db, horizon, exception.id), /protecting credited contributions/);
    balance = "30";
    wrongDestination = true;
    await assert.rejects(prepareRefund(db, horizon, exception.id), /payment from a classic account into this pot/);
    wrongDestination = false;
    const pending = await Promise.allSettled([prepareRefund(db, horizon, exception.id), prepareRefund(db, horizon, exception.id)]);
    assert.equal((await db.select().from(schema.stellarRefunds)).length, 1);
    assert.ok(pending.some(({ status }) => status === "fulfilled"));
    const refund = await prepareRefund(db, horizon, exception.id);
    assert.ok(refund.state === "PREPARED" && refund.xdr);
    const envelope = TransactionBuilder.fromXDR(refund.xdr, Networks.TESTNET);
    assert.ok(envelope instanceof Transaction);
    assert.equal(envelope.source, pot);
    assert.equal(envelope.operations.length, 1);
    const [payment] = envelope.operations;
    assert.ok(payment.type === "payment");
    assert.equal(payment.destination, member[1]);
    assert.equal(payment.amount, "5.0000000");
    assert.equal(payment.asset.getIssuer(), issuer);

    await assert.rejects(recordRefund(db, horizon, exception.id, chainHash), /does not match/);
    await assert.rejects(releaseRefund(db, horizon, exception.id), /earlier transaction window/);
    const expiry = new Date(refund.expiresAt);
    networkTime = new Date(expiry.getTime() + 1_000);
    oldest = new Date(now.getTime() + 1_000);
    await assert.rejects(releaseRefund(db, horizon, exception.id), /history does not cover/);
    oldest = opened;
    assert.deepEqual(await releaseRefund(db, horizon, exception.id), { state: "RELEASED", hash: refund.hash });
    networkTime = now;
    sequence = "101";
    const retry = await prepareRefund(db, horizon, exception.id);
    assert.notEqual(retry.hash, refund.hash);
    receipts.add(retry.hash);
    assert.deepEqual(await prepareRefund(db, horizon, exception.id), { state: "SETTLED", hash: retry.hash });
    assert.deepEqual(await recordRefund(db, horizon, exception.id, retry.hash), { state: "SETTLED", hash: retry.hash });
    await assert.rejects(releaseRefund(db, horizon, exception.id), /no pending refund/);

    await db.update(schema.rounds).set({ dueAt: now, graceEndsAt: now })
      .where(eq(schema.rounds.id, round.id));
    await db.transaction((tx) => reconcilePage(tx, circle.id, walletId, "12",
      { ...head, closedAt: new Date(now.getTime() + 1_000) }, { drained: true, entries: [] }));
    assert.equal((await service.detail(people[0], circle.id)).ledger.round?.status, "ON_HOLD");
    assert.equal((await closeCircleForRecovery(db, horizon, circle.id, "MISSED_CONTRIBUTION")).status, "CANCELLED");
    await assert.rejects(service.reopenContributionWindow(people[0], circle.id, 1), { code: "CIRCLE_LOCKED" });
    await db.transaction((tx) => reconcilePage(tx, circle.id, walletId, "12", head, { drained: true, entries: [
      { cursor: "14", payment: { id: "14", hash: "4".repeat(64), amount: 200_000_000n, from: member[1], assetCode: "USDC",
        assetIssuer: issuer, memo, closedAt: opened } },
    ] }));
    assert.equal((await db.select().from(schema.ledgerPayments)).length, 2);
    assert.equal((await db.select().from(schema.contributions)).length, 1);

    signers = signers.slice(0, 1);
    assert.equal((await circleRecoveryStatus(db, horizon, circle.id)).quorumConfigured, false);
    await assert.rejects(prepareRefund(db, horizon, matched.id), /signers or thresholds/);
    signers = member.map((key) => ({ key, type: "ed25519_public_key", weight: 1 }));
    sequence = "102";
    const principal = await prepareRefund(db, horizon, matched.id);
    const late = await importTerminalPayment(db, horizon, circle.id, "13");
    assert.deepEqual(await importTerminalPayment(db, horizon, circle.id, "13"), late);
    await assert.rejects(prepareRefund(db, horizon, late.paymentId), /prepared refund/);
    receipts.add(principal.hash);
    await recordRefund(db, horizon, matched.id, principal.hash);
    sequence = "103";
    const lateRefund = await prepareRefund(db, horizon, late.paymentId);
    receipts.add(lateRefund.hash);
    await recordRefund(db, horizon, late.paymentId, lateRefund.hash);
    const final = await service.detail(people[0], circle.id);
    assert.equal(final.status, "CANCELLED");
    assert.equal(final.ledger.round?.refunds.length, 3);
    assert.equal(final.events.filter(({ type }) => type === "REFUND_SETTLED").length, 3);
    assert.equal((await db.select().from(schema.rounds)).length, 1);
  } finally {
    await engine.close();
  }
});
