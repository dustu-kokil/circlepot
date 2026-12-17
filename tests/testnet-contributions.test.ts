import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { PGlite } from "@electric-sql/pglite";
import { Account, Asset, Keypair, Memo, Networks, Operation, Transaction, TransactionBuilder } from "@stellar/stellar-sdk";
import { and, asc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import * as schema from "../src/server/db/schema.ts";
import { publicTestnetAudit, readAuditCursor } from "../src/server/domain/audit/public-audit.ts";
import { createCircleSchema } from "../src/server/domain/circles/rules.ts";
import { CircleService } from "../src/server/domain/circles/service.ts";
import { roundDeadlines } from "../src/server/domain/contributions/deadlines.ts";
import { attachWallet } from "../src/server/domain/contributions/ledger.ts";
import { isWaitingForMyVote, workspaceApprovals } from "../src/server/domain/workspace/approvals.ts";
import { runTestnetTick } from "../src/server/domain/contributions/runner.ts";
import { preparePayment, submitPayment } from "../src/server/domain/contributions/payment.ts";
import { prepareStellarPayout, recordStellarPayout } from "../src/server/domain/payouts/stellar.ts";
import { closeCircleForRecovery } from "../src/server/domain/payouts/recovery.ts";
import { reopenPayoutVote } from "../src/server/domain/payouts/rehearsal.ts";
import {
  circleTestnetIssuer, HorizonTestnet, type IncomingStellarPayment, type StellarHead, type StellarPage, type WalletInspection,
} from "../src/server/integrations/stellar/horizon.ts";

const address = Keypair.random().publicKey();
const hash = "a".repeat(64);
const issuer = circleTestnetIssuer;
const amount = 200_000_000n;

test("round deadlines use local calendar dates across month ends and daylight saving changes", () => {
  const march = roundDeadlines(new Date("2026-03-01T17:00:00Z"), "WEEKLY", "America/New_York", 1);
  assert.equal(march.dueAt.toISOString(), "2026-03-08T16:00:00.000Z");
  assert.equal(march.graceEndsAt.toISOString(), "2026-03-09T16:00:00.000Z");
  const february = roundDeadlines(new Date("2026-01-31T10:00:00Z"), "MONTHLY", "UTC", 0);
  assert.equal(february.dueAt.toISOString(), "2026-02-28T10:00:00.000Z");
});

test("wallet balances use Testnet and recognize only the configured USDC issuer", async () => {
  let network: string = Networks.TESTNET;
  let funded = true;
  const horizon = new HorizonTestnet("https://testnet.example", async (input) => {
    const path = new URL(input.toString()).pathname;
    if (path === "/") return Response.json({ network_passphrase: network, history_latest_ledger: 100, history_elder_ledger: 1 });
    assert.equal(path, `/accounts/${address}`);
    if (!funded) return new Response(null, { status: 404 });
    return Response.json({ account_id: address, subentry_count: 2, num_sponsoring: 0, num_sponsored: 0, balances: [
      { asset_type: "native", balance: "10.50" },
      { asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: Keypair.random().publicKey(), balance: "999" },
      { asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: issuer, balance: "42" },
    ] });
  });
  assert.deepEqual(await horizon.accountBalances(address, issuer), { xlm: 105_000_000n, usdc: 420_000_000n });
  assert.equal((await horizon.accountBalances(address, Keypair.random().publicKey()))?.usdc, null);
  funded = false;
  assert.equal(await horizon.accountBalances(address, issuer), null);
  network = Networks.PUBLIC;
  await assert.rejects(horizon.accountBalances(address, issuer), { code: "HORIZON_WRONG_NETWORK" });
});

test("Horizon adapter verifies testnet reserve and exact issuer and deduplicates memo lookups", async () => {
  let passphrase: string = Networks.PUBLIC;
  let xlm = "0.5000000";
  let trustIssuer = Keypair.random().publicKey();
  let txReads = 0;
  let historyPruned = false;
  const op = {
    id: "21", paging_token: "21", type: "payment", transaction_successful: true, transaction_hash: hash,
    created_at: "2026-12-10T09:00:00Z", to: address, amount: "20.0000000", asset_code: "USDC", asset_issuer: issuer,
  };
  const fakeFetch: typeof fetch = async (input) => {
    const url = new URL(input.toString());
    switch (url.pathname) {
      case "/": return Response.json({ network_passphrase: passphrase, history_latest_ledger: 10, history_elder_ledger: 1 });
      case "/ledgers/10": return Response.json({
        sequence: 10, hash, closed_at: "2026-12-10T09:00:00Z", base_reserve_in_stroops: 5_000_000, base_fee_in_stroops: 100,
      });
      case `/accounts/${address}`: return Response.json({
        account_id: address, subentry_count: 1, num_sponsoring: 0, num_sponsored: 0,
        balances: [
          { asset_type: "native", balance: xlm, selling_liabilities: "0.0000000" },
          { asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: trustIssuer, balance: "0.0000000",
            limit: "60.0000000", is_authorized: true },
        ],
      });
      case `/accounts/${address}/payments`: return Response.json({ _embedded: {
        records: url.searchParams.get("order") === "desc" ? [op]
          : [op, { ...op, id: "22", paging_token: "22" }, { ...op, id: "23", paging_token: "23", type: "create_account", to: undefined }],
      } });
      case `/transactions/${hash}`:
        txReads++;
        return historyPruned ? new Response(null, { status: 410 }) : Response.json({ hash, successful: true, memo_type: "text", memo: "CP-FIXTURE" });
      default: return new Response(null, { status: 404 });
    }
  };
  const horizon = new HorizonTestnet("https://example.test", fakeFetch);
  await assert.rejects(() => horizon.head(), { message: "HORIZON_WRONG_NETWORK" });
  passphrase = Networks.TESTNET;
  assert.deepEqual(await horizon.inspectWallet(address, issuer, amount * 3n), { ready: false, code: "LOW_XLM" });
  xlm = "2.0000000";
  assert.deepEqual(await horizon.inspectWallet(address, issuer, amount * 3n), { ready: false, code: "TRUSTLINE_NOT_READY" });
  trustIssuer = issuer;
  assert.deepEqual(await horizon.inspectWallet(address, issuer, amount * 3n), { ready: true, cursor: "21", ledger: 10, hash });
  await assert.rejects(() => horizon.head(undefined, { ledger: 10, hash: "b".repeat(64) }), { message: "LEDGER_HISTORY_GAP" });
  const page = await horizon.payments(address, "20");
  assert.equal(txReads, 1);
  assert.deepEqual(page.entries.map((entry) => entry.payment?.memo), ["CP-FIXTURE", "CP-FIXTURE", undefined]);
  assert.equal(page.entries[0].payment?.amount, amount);
  xlm = "0";
  assert.equal(await horizon.canReceivePayment(address, issuer, amount * 3n), true);
  assert.equal(await horizon.canReceivePayment(address, issuer, amount * 3n + 1n), false);
  historyPruned = true;
  await assert.rejects(horizon.transaction(hash), { code: "LEDGER_HISTORY_GAP" });
});

test("verifies contributions and settles an approved round only after an exact Stellar receipt", async () => {
  const engine = new PGlite();
  try {
    await engine.exec("CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY);");
    const db = drizzle(engine, { schema });
    await migrate(db, { migrationsFolder: "./drizzle" });
    const service = new CircleService(db);
    const people = [randomUUID(), randomUUID(), randomUUID()];
    const keys = people.map(() => Keypair.random());
    for (const [index, id] of people.entries()) {
      await engine.query("INSERT INTO auth.users(id) VALUES ($1)", [id]);
      await db.insert(schema.profiles).values({ userId: id, testnetAddress: keys[index].publicKey(), createdAt: new Date() });
    }
    const circle = await service.create(people[0], createCircleSchema.parse({
      name: "Ledger test", memberCount: 3, contribution: "20", period: "WEEKLY",
      timeZone: "UTC", graceDays: 1, approvalThreshold: 2, destination: keys[0].publicKey(),
    }));
    for (const index of [1, 2]) {
      await service.join(people[index], circle.id, { token: circle.invitation.token, destination: keys[index].publicKey() });
    }
    await service.start(people[0], circle.id);
    let readiness: WalletInspection = { ready: false, code: "TRUSTLINE_NOT_READY" };
    let head: StellarHead = { ledger: 101, hash, oldestLedger: 1, closedAt: new Date() };
    let page: StellarPage = { entries: [], drained: true };
    let quorumReady = false;
    const stellar = {
      inspectWallet: async () => readiness,
      head: async () => head,
      payments: async () => page,
      hasMemberQuorum: async () => quorumReady,
    };
    const runDue = async () => {
      await db.update(schema.jobs).set({ runAfter: new Date(0) }).where(eq(schema.jobs.state, "PENDING"));
      return runTestnetTick(db, stellar);
    };

    await db.update(schema.jobs).set({ state: "RUNNING", leaseExpiry: new Date(0), executionToken: randomUUID() })
      .where(eq(schema.jobs.targetId, circle.id));
    await runDue();
    assert.equal((await service.detail(people[0], circle.id)).ledger.setupReason, "AWAITING_WALLET");
    const mistakenAddress = Keypair.random().publicKey();
    const walletId = await attachWallet(db, circle.id, mistakenAddress, issuer, "reference-wallet-1", "MEMBER_MULTISIG");
    const provisioningJob = eq(schema.jobs.kind, "PROVISION_WALLET");
    await db.update(schema.jobs).set({ state: "RUNNING", leaseExpiry: new Date(Date.now() + 60_000), executionToken: randomUUID() })
      .where(provisioningJob);
    await assert.rejects(attachWallet(db, circle.id, address, issuer, "reference-wallet-1", "MEMBER_MULTISIG", true), /wallet check must finish/);
    await db.update(schema.jobs).set({ state: "PENDING", leaseExpiry: null, executionToken: null }).where(provisioningJob);
    assert.equal(await attachWallet(db, circle.id, address, issuer, "reference-wallet-1", "MEMBER_MULTISIG", true), walletId);
    await runDue();
    assert.equal((await service.detail(people[0], circle.id)).ledger.setupReason, "TRUSTLINE_NOT_READY");
    assert.equal((await db.select().from(schema.rounds)).length, 0);

    readiness = { ready: true, cursor: "10", ledger: 100, hash };
    await runDue();
    assert.equal((await service.detail(people[0], circle.id)).ledger.setupReason, "POT_QUORUM_NOT_READY");
    quorumReady = true;
    await runDue();
    const [round] = await db.select().from(schema.rounds);
    assert.equal(await attachWallet(db, circle.id, address, issuer, "reference-wallet-1", "MEMBER_MULTISIG"), walletId);
    await assert.rejects(attachWallet(db, circle.id, address, issuer, "reference-wallet-1"), /different wallet binding/);
    await assert.rejects(attachWallet(db, circle.id, mistakenAddress, issuer, "reference-wallet-1", "MEMBER_MULTISIG", true), /first round opens/);
    const [an, linh, minh] = await Promise.all(people.map((person) => service.detail(person, circle.id)));
    assert.equal(an.status, "ACTIVE");
    const memoA = an.ledger.round?.own?.memo;
    const memoB = linh.ledger.round?.own?.memo;
    const memoC = minh.ledger.round?.own?.memo;
    assert.ok(memoA && memoB && memoC);
    assert.equal(new Set([memoA, memoB, memoC]).size, 3);
    assert.ok(!JSON.stringify(linh).includes(memoA));
    const receipts = new Map<string, { hash: string; successful: boolean; memo_type: string }>();
    let pause: { path: string; enter: () => void; release: Promise<void> } | undefined;
    let potBalance = "100";
    let memberBalance = "100";
    let oldestHistory = new Date(0);
    let broadcasts = 0;
    let activeSigners = keys.map((key) => ({ key: key.publicKey(), type: "ed25519_public_key", weight: 1 }));
    const checkDatabaseDuringHorizon = async <T>(path: string, operation: () => Promise<T>, concurrent?: () => Promise<T>) => {
      const entered = Promise.withResolvers<void>();
      const released = Promise.withResolvers<void>();
      const watchdog = new AbortController();
      pause = { path, enter: entered.resolve, release: released.promise };
      const first = operation();
      let second: Promise<T> | undefined;
      try {
        const timeout = delay(3_000, false, { signal: watchdog.signal });
        assert.equal(await Promise.race([entered.promise.then(() => true), first.then(() => false), timeout]), true);
        second = concurrent?.();
        assert.equal(await Promise.race([db.select().from(schema.circles).then(() => true), timeout]), true,
          "A slow Horizon request must leave the database free.");
      } finally {
        watchdog.abort();
        pause = undefined;
        released.resolve();
        await Promise.allSettled(second ? [first, second] : [first]);
      }
      const result = await first;
      if (second) assert.deepEqual(await second, result);
      return result;
    };
    const horizon = new HorizonTestnet("https://testnet.example", async (input, init) => {
      const path = new URL(input.toString()).pathname;
      if (pause?.path === path) {
        const gate = pause;
        pause = undefined;
        gate.enter();
        await gate.release;
      }
      if (path === "/") return Response.json({ network_passphrase: Networks.TESTNET, history_latest_ledger: 101, history_elder_ledger: 1 });
      if (path === "/ledgers/101") return Response.json({ sequence: 101, hash, closed_at: new Date().toISOString(), base_reserve_in_stroops: 5_000_000, base_fee_in_stroops: 100 });
      if (path === "/ledgers/1") return Response.json({ sequence: 1, hash, closed_at: oldestHistory.toISOString(), base_reserve_in_stroops: 5_000_000, base_fee_in_stroops: 100 });
      if (path.endsWith("/payments")) return Response.json({ _embedded: { records: [] } });
      if (path.startsWith("/accounts/")) return Response.json({
        account_id: path.split("/").at(-1), sequence: "100", subentry_count: 1, num_sponsored: 0, num_sponsoring: 0,
        thresholds: { low_threshold: 2, med_threshold: 2, high_threshold: 2 }, signers: activeSigners,
        balances: [{ asset_type: "native", balance: "10" }, { asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: issuer,
          balance: path === `/accounts/${address}` ? potBalance : memberBalance, limit: "1000", is_authorized: true }],
      });
      if (path === "/transactions") {
        broadcasts++;
        const tx = TransactionBuilder.fromXDR((init?.body as URLSearchParams).get("tx")!, Networks.TESTNET);
        const id = Buffer.from(tx.hash()).toString("hex");
        const receipt = { hash: id, successful: true, memo_type: "text" };
        receipts.set(id, receipt);
        return new Response(null, { status: 504 });
      }
      const stored = receipts.get(path.split("/").at(-1)!);
      return stored ? Response.json(stored) : new Response(null, { status: 404 });
    });
    const prepareContribution = () => preparePayment(db, horizon, people[0], circle.id);
    const payment = await checkDatabaseDuringHorizon(`/accounts/${keys[0].publicKey()}`, prepareContribution, prepareContribution);
    assert.equal(payment.state, "PREPARED");
    assert.deepEqual(await preparePayment(db, horizon, people[0], circle.id), payment);
    const envelope = TransactionBuilder.fromXDR(payment.xdr, Networks.TESTNET);
    assert.ok(envelope instanceof Transaction);
    assert.equal(envelope.source, keys[0].publicKey());
    assert.equal(Buffer.from(envelope.memo.value as Uint8Array).toString("utf8"), memoA);
    envelope.sign(keys[0]);
    await assert.rejects(submitPayment(db, horizon, people[1], circle.id, envelope.toXdr()), { code: "PAYMENT_REJECTED" });
    const submitted = await submitPayment(db, horizon, people[0], circle.id, envelope.toXdr());
    assert.deepEqual(submitted, { hash: Buffer.from(envelope.hash()).toString("hex"), confirmed: true });
    memberBalance = "0";
    assert.deepEqual(await prepareContribution(), { state: "CONFIRMED", hash: submitted.hash });
    assert.equal(broadcasts, 1);
    memberBalance = "100";

    const timestamp = Math.floor(Date.now() / 1_000);
    const expired = new TransactionBuilder(new Account(keys[1].publicKey(), "100"), { fee: "100", networkPassphrase: Networks.TESTNET })
      .addMemo(Memo.text(memoB))
      .addOperation(Operation.payment({ destination: address, asset: new Asset("USDC", issuer), amount: "20" }))
      .setTimebounds(timestamp - 130, timestamp - 10).build();
    await db.update(schema.roundMembers).set({ paymentXdr: expired.toXdr(), paymentExpiresAt: new Date((timestamp - 10) * 1_000) })
      .where(eq(schema.roundMembers.memo, memoB));
    oldestHistory = new Date((timestamp - 100) * 1_000);
    await assert.rejects(preparePayment(db, horizon, people[1], circle.id), /history does not cover/);
    oldestHistory = new Date(0);
    assert.equal((await preparePayment(db, horizon, people[1], circle.id)).state, "PREPARED");
    const transfer = (cursor: string, memo: string, overrides: Partial<IncomingStellarPayment> = {}) => ({
      cursor,
      payment: {
        id: cursor, hash, amount, assetCode: "USDC", assetIssuer: issuer, memo,
        closedAt: new Date(round.openedAt.getTime() + 1_000),
        from: keys[[memoA, memoB, memoC].indexOf(memo)]?.publicKey(), ...overrides,
      },
    });
    page = { drained: false, entries: [
      transfer("11", memoA, { closedAt: new Date(Math.floor(round.openedAt.getTime() / 1_000) * 1_000) }),
      transfer("12", memoA), transfer("13", memoB, { amount: 1n }),
      transfer("14", "CP-UNKNOWN"), transfer("15", memoB, { assetIssuer: Keypair.random().publicKey() }),
      transfer("16", memoB, { from: keys[0].publicKey() }), transfer("17", memoB),
    ] };
    head = { ...head, ledger: 102, closedAt: new Date(round.graceEndsAt.getTime() + 1_000) };
    await runDue();
    assert.equal((await service.detail(people[0], circle.id)).ledger.round?.status, "LATE");
    await runDue();
    const payments = await db.select().from(schema.ledgerPayments).orderBy(asc(schema.ledgerPayments.cursor));
    assert.deepEqual(payments.map(({ outcome }) => outcome), ["MATCHED", "DUPLICATE", "WRONG_AMOUNT", "UNKNOWN_MEMO", "WRONG_ASSET", "WRONG_SENDER", "MATCHED"]);
    assert.equal((await service.detail(people[0], circle.id)).ledger.round?.exceptions.length, 5);
    assert.equal((await service.detail(people[1], circle.id)).ledger.round?.exceptions.length, 0);

    page = { drained: true, entries: [] };
    await runDue();
    assert.equal((await service.detail(people[0], circle.id)).ledger.round?.status, "ON_HOLD");
    page = { drained: true, entries: [transfer("18", memoC, { closedAt: round.graceEndsAt })] };
    await runDue();
    assert.equal((await service.detail(people[0], circle.id)).ledger.round?.status, "FUNDED");
    assert.equal((await db.select().from(schema.contributions)).length, 3);
    const [wallet] = await db.select().from(schema.wallets);
    assert.equal(wallet.cursor, "18");
    assert.equal(wallet.checkedLedger, 102);
    assert.equal(wallet.checkedLedgerHash, hash);
    assert.equal((await service.detail(people[0], circle.id)).events.filter((event) => event.type === "PAYMENT_MATCHED").length, 3);

    const proposal = (await service.detail(people[0], circle.id)).payout;
    assert.ok(proposal);
    assert.equal(proposal.mode, "STELLAR");
    assert.equal(proposal.gross, "600000000");
    assert.equal(proposal.recipientSlot, 1);
    assert.equal(proposal.destination, keys[0].publicKey());
    assert.deepEqual(await workspaceApprovals(db, randomUUID()), []);
    assert.equal((await workspaceApprovals(db, people[0])).filter(isWaitingForMyVote).length, 1);
    const reject = { revision: proposal.revision, decision: "REJECT" } as const;
    await service.votePayout(people[0], proposal.id, reject);
    assert.equal((await service.votePayout(people[1], proposal.id, reject)).status, "DECLINED");
    await assert.rejects(reopenPayoutVote(db, people[1], circle.id, proposal.id, 1), { code: "NOT_FOUND" });
    await reopenPayoutVote(db, people[0], circle.id, proposal.id, 1);
    await assert.rejects(reopenPayoutVote(db, people[0], circle.id, proposal.id, 1), { code: "PAYOUT_CLOSED" });
    assert.equal((await service.detail(people[1], circle.id)).payout?.approvals, 0);
    assert.equal((await service.detail(people[1], circle.id)).payout?.destination, proposal.destination);
    const approve = { revision: 2, decision: "APPROVE" } as const;
    await assert.rejects(prepareStellarPayout(db, horizon, proposal.id), /no approved/);
    await assert.rejects(service.votePayout(randomUUID(), proposal.id, approve), { code: "NOT_FOUND" });
    await assert.rejects(service.votePayout(people[0], proposal.id, { ...approve, revision: 999 }), { code: "PAYOUT_STALE" });
    assert.equal((await service.votePayout(people[0], proposal.id, approve)).status, "AWAITING_APPROVAL");
    await service.votePayout(people[0], proposal.id, approve);
    await assert.rejects(service.votePayout(people[0], proposal.id, { ...approve, decision: "REJECT" }), { code: "PAYOUT_VOTE_CONFLICT" });
    const finalVotes = await Promise.allSettled(people.slice(1).map((person) => service.votePayout(person, proposal.id, approve)));
    assert.equal(finalVotes.filter((result) => result.status === "fulfilled").length, 1);
    assert.equal((await db.select().from(schema.payoutVotes)).length, 4);
    const preparePayout = () => prepareStellarPayout(db, horizon, proposal.id);
    activeSigners = [...activeSigners, { key: address, type: "ed25519_public_key", weight: 1 }];
    await assert.rejects(preparePayout(), /signers or thresholds/);
    activeSigners.pop();
    const refundId = randomUUID();
    const unmatched = payments.find(({ outcome }) => outcome === "UNKNOWN_MEMO");
    assert.ok(unmatched);
    await db.insert(schema.stellarRefunds).values({
      id: refundId, paymentId: unmatched.id, walletId: wallet.id, status: "PREPARED", transactionHash: "c".repeat(64),
      paymentXdr: envelope.toXdr(), createdAt: new Date(), expiresAt: new Date(Date.now() + 60_000),
    });
    await assert.rejects(preparePayout(), /prepared refund/);
    await db.update(schema.stellarRefunds).set({ status: "RELEASED" }).where(eq(schema.stellarRefunds.id, refundId));
    const payout = await checkDatabaseDuringHorizon(`/accounts/${wallet.address}`, preparePayout, preparePayout);
    assert.deepEqual(await prepareStellarPayout(db, horizon, proposal.id), payout);
    await assert.rejects(closeCircleForRecovery(db, horizon, circle.id, "CUSTODY_LOSS"), /earlier transaction window/);
    await assert.rejects(recordStellarPayout(db, horizon, proposal.id, hash), /does not match/);
    await assert.rejects(recordStellarPayout(db, horizon, proposal.id, payout.hash), /has not confirmed/);
    receipts.set(payout.hash, { hash: payout.hash, successful: true, memo_type: "text" });
    await assert.rejects(closeCircleForRecovery(db, horizon, circle.id, "CUSTODY_LOSS"), /Record the confirmed transaction/);
    potBalance = "0";
    const recordPayout = () => recordStellarPayout(db, horizon, proposal.id, payout.hash);
    assert.deepEqual(await checkDatabaseDuringHorizon(`/transactions/${payout.hash}`, preparePayout, preparePayout),
      { state: "SETTLED", hash: payout.hash });
    assert.deepEqual(await recordPayout(), { hash: payout.hash });
    const afterReview = await service.detail(people[0], circle.id);
    assert.equal(afterReview.payout?.status, "SETTLED");
    assert.equal(afterReview.payout?.transactionHash, payout.hash);
    assert.equal(afterReview.ledger.round?.status, "OPEN");
    assert.equal((await db.select().from(schema.rounds)).length, 2);
    assert.equal((await service.votePayout(people[0], proposal.id, approve)).status, "SETTLED");
    assert.deepEqual(await submitPayment(db, horizon, people[0], circle.id, envelope.toXdr()), submitted);
    assert.equal(broadcasts, 1);

    assert.equal(afterReview.auditSlug, null);
    const [privateCircle] = await db.select().from(schema.circles).where(eq(schema.circles.id, circle.id));
    assert.equal(await publicTestnetAudit(db, privateCircle.auditSlug), null);
    await assert.rejects(service.setAuditVisibility(people[1], circle.id, true, true), { code: "NOT_FOUND" });
    await service.setAuditVisibility(people[0], circle.id, true, true);
    const { auditSlug } = await service.detail(people[0], circle.id);
    assert.ok(auditSlug);
    const audit = await publicTestnetAudit(db, auditSlug);
    assert.ok(audit);
    assert.equal(audit.mode, "STELLAR_TESTNET");
    assert.equal(audit.settlement, "STELLAR_TESTNET");
    assert.deepEqual(audit.evidence.flatMap((entry) => entry.type === "STELLAR_PAYOUT" ? [entry.transactionHash] : []), [payout.hash]);
    assert.deepEqual(audit.evidence.flatMap((entry) => entry.type === "STELLAR_CONTRIBUTION" ? [entry.transactionHash] : []), [hash, hash, hash]);
    const publicData = JSON.stringify(audit);
    for (const hidden of [...people, memoA, memoB, memoC, circle.invitation.token, address, "Ledger test", "WRONG_AMOUNT"]) {
      assert.ok(!publicData.includes(hidden));
    }
    assert.equal(await publicTestnetAudit(db, "f".repeat(48)), null);
    const sameTime = new Date(round.graceEndsAt.getTime() + 2_000);
    await db.insert(schema.events).values(Array.from({ length: 21 }, () => ({
      id: randomUUID(), circleId: circle.id, type: "ROUND_FUNDED" as const, createdAt: sameTime,
    })));
    const first = await publicTestnetAudit(db, auditSlug);
    assert.equal(first?.evidence.length, 20);
    const cursor = readAuditCursor(first?.next);
    assert.ok(cursor);
    const second = await publicTestnetAudit(db, auditSlug, cursor);
    assert.equal(second?.evidence.length, audit.evidence.length + 1);
    assert.equal(second?.next, null);
    assert.equal(readAuditCursor("invalid"), null);

    await service.setAuditVisibility(people[0], circle.id, false, true);
    assert.equal(await publicTestnetAudit(db, auditSlug), null);
    await service.setAuditVisibility(people[0], circle.id, true, false);
    assert.notEqual((await service.detail(people[0], circle.id)).auditSlug, auditSlug);
    assert.equal(await publicTestnetAudit(db, auditSlug), null);

    const roundTwoFilter = and(eq(schema.rounds.circleId, circle.id), eq(schema.rounds.number, 2));
    await db.update(schema.rounds).set({ openedAt: new Date(1), dueAt: new Date(2), graceEndsAt: new Date(3) }).where(roundTwoFilter);
    page = { drained: true, entries: [] };
    await runDue();
    assert.equal((await service.detail(people[0], circle.id)).ledger.round?.status, "ON_HOLD");
    await assert.rejects(service.reopenContributionWindow(people[1], circle.id, 2), { code: "NOT_FOUND" });
    await service.reopenContributionWindow(people[0], circle.id, 2);
    await assert.rejects(service.reopenContributionWindow(people[0], circle.id, 2), { code: "CIRCLE_LOCKED" });
    const [reopened] = await db.select().from(schema.rounds).where(roundTwoFilter);
    const roundTwo = (await service.detail(people[0], circle.id)).ledger.round;
    assert.equal(roundTwo?.status, "LATE");
    assert.ok(roundTwo?.own && reopened.reopenedAt && reopened.reopenedUntil);
    head = { ...head, closedAt: reopened.reopenedAt };
    page = { drained: true, entries: [
      transfer("19", roundTwo.own.memo, { from: keys[0].publicKey(), closedAt: new Date(4) }),
      transfer("20", roundTwo.own.memo, { from: keys[0].publicKey(), closedAt: reopened.reopenedAt }),
      transfer("21", memoA, { from: keys[0].publicKey(), closedAt: reopened.reopenedAt }),
    ] };
    await runDue();
    assert.ok((await service.detail(people[0], circle.id)).ledger.round?.own?.hash);
    const [latePayment] = await db.select().from(schema.ledgerPayments).where(eq(schema.ledgerPayments.cursor, "19"));
    assert.equal(latePayment.outcome, "OUT_OF_WINDOW");
    const [previousRoundPayment] = await db.select().from(schema.ledgerPayments).where(eq(schema.ledgerPayments.cursor, "21"));
    assert.equal(previousRoundPayment.outcome, "ROUND_CLOSED");
    assert.equal(previousRoundPayment.roundId, round.id);
    assert.ok((await service.detail(people[0], circle.id)).ledger.round?.exceptions.some(({ id }) => id === previousRoundPayment.id));

    head = { ...head, ledger: 1 };
    await runDue();
    assert.equal((await service.detail(people[0], circle.id)).ledger.setupReason, "LEDGER_HISTORY_GAP");
    assert.equal((await db.select().from(schema.contributions)).length, 4);

    let cursorValue = 21;
    for (const roundNumber of [2, 3]) {
      const [current] = await db.select().from(schema.rounds)
        .where(and(eq(schema.rounds.circleId, circle.id), eq(schema.rounds.number, roundNumber)));
      const paymentTime = new Date(Math.ceil((current.reopenedAt ?? current.openedAt).getTime() / 1_000) * 1_000);
      head = { ...head, ledger: 101 + roundNumber, closedAt: paymentTime };
      const missing = roundNumber === 2 ? [1, 2] : [0, 1, 2];
      const payments = await Promise.all(missing.map(async (index) => {
        const detail = await service.detail(people[index], circle.id);
        const own = detail.ledger.round?.own;
        assert.ok(own);
        return { index, memo: own.memo };
      }));
      page = { drained: true, entries: payments.map(({ index, memo }) =>
        transfer(String(++cursorValue), memo, { from: keys[index].publicKey(), closedAt: paymentTime })) };
      await runDue();
      potBalance = "100";
      const nextPayout = (await service.detail(people[0], circle.id)).payout;
      assert.ok(nextPayout);
      assert.equal(nextPayout.recipientSlot, roundNumber);
      assert.equal(nextPayout.destination, keys[roundNumber - 1].publicKey());
      for (const memberId of people.slice(0, 2)) {
        await service.votePayout(memberId, nextPayout.id, { decision: "APPROVE", revision: nextPayout.revision });
      }
      const payment = await prepareStellarPayout(db, horizon, nextPayout.id);
      receipts.set(payment.hash, { hash: payment.hash, successful: true, memo_type: "text" });
      await recordStellarPayout(db, horizon, nextPayout.id, payment.hash);
      await recordStellarPayout(db, horizon, nextPayout.id, payment.hash);
    }
    const completed = await service.detail(people[0], circle.id);
    assert.equal(completed.status, "COMPLETED");
    assert.equal(completed.ledger.round?.number, 3);
    assert.equal(completed.ledger.round?.status, "PAID");
    assert.equal((await db.select().from(schema.contributions)).length, 9);
    assert.equal((await db.select().from(schema.payoutIntents).where(eq(schema.payoutIntents.status, "SETTLED"))).length, 3);
    assert.equal((await db.select().from(schema.rounds).where(eq(schema.rounds.circleId, circle.id))).length, 3);
  } finally {
    await engine.close();
  }
});
