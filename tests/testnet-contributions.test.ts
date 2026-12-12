import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { Keypair, Networks } from "@stellar/stellar-sdk";
import { asc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import * as schema from "../src/server/db/schema.ts";
import { publicTestnetAudit, readAuditCursor } from "../src/server/domain/audit/public-audit.ts";
import { createCircleSchema, demoDestination } from "../src/server/domain/circles/rules.ts";
import { CircleService } from "../src/server/domain/circles/service.ts";
import { roundDeadlines } from "../src/server/domain/contributions/deadlines.ts";
import { attachWallet } from "../src/server/domain/contributions/ledger.ts";
import { isWaitingForMyVote, workspaceApprovals } from "../src/server/domain/workspace/approvals.ts";
import { runTestnetTick } from "../src/server/domain/contributions/runner.ts";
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

test("Horizon adapter verifies testnet reserve and exact issuer and deduplicates memo lookups", async () => {
  let passphrase: string = Networks.PUBLIC;
  let xlm = "0.5000000";
  let trustIssuer = Keypair.random().publicKey();
  let txReads = 0;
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
      case `/transactions/${hash}`: txReads++; return Response.json({ hash, successful: true, memo_type: "text", memo: "CP-FIXTURE" });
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
});

test("reconciles testnet payments and records one payout rehearsal without releasing the pot", async () => {
  const engine = new PGlite();
  try {
    await engine.exec("CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY);");
    const db = drizzle(engine, { schema });
    await migrate(db, { migrationsFolder: "./drizzle" });
    const service = new CircleService(db);
    const people = [randomUUID(), randomUUID(), randomUUID()];
    for (const id of people) await engine.query("INSERT INTO auth.users(id) VALUES ($1)", [id]);
    const circle = await service.create(people[0], createCircleSchema.parse({
      name: "Ledger test", memberCount: 3, contribution: "20", period: "WEEKLY",
      timeZone: "UTC", graceDays: 1, approvalThreshold: 2, destination: demoDestination,
    }));
    for (const person of people.slice(1)) {
      await service.join(person, circle.id, { token: circle.invitation.token, destination: demoDestination });
    }
    await service.start(people[0], circle.id);
    let readiness: WalletInspection = { ready: false, code: "TRUSTLINE_NOT_READY" };
    let head: StellarHead = { ledger: 101, hash, oldestLedger: 1, closedAt: new Date() };
    let page: StellarPage = { entries: [], drained: true };
    const stellar = {
      inspectWallet: async () => readiness,
      head: async () => head,
      payments: async () => page,
    };
    const runDue = async () => {
      await db.update(schema.jobs).set({ runAfter: new Date(0) }).where(eq(schema.jobs.state, "PENDING"));
      return runTestnetTick(db, stellar);
    };

    await runDue();
    assert.equal((await service.detail(people[0], circle.id)).ledger.setupReason, "AWAITING_WALLET");
    const walletId = await attachWallet(db, circle.id, address, issuer, "reference-wallet-1");
    await runDue();
    assert.equal((await service.detail(people[0], circle.id)).ledger.setupReason, "TRUSTLINE_NOT_READY");
    assert.equal((await db.select().from(schema.rounds)).length, 0);

    readiness = { ready: true, cursor: "10", ledger: 100, hash };
    await runDue();
    const [round] = await db.select().from(schema.rounds);
    assert.equal(await attachWallet(db, circle.id, address, issuer, "reference-wallet-1"), walletId);
    const [an, linh, minh] = await Promise.all(people.map((person) => service.detail(person, circle.id)));
    assert.equal(an.status, "ACTIVE");
    const memoA = an.ledger.round?.own?.memo;
    const memoB = linh.ledger.round?.own?.memo;
    const memoC = minh.ledger.round?.own?.memo;
    assert.ok(memoA && memoB && memoC);
    assert.equal(new Set([memoA, memoB, memoC]).size, 3);
    assert.ok(!JSON.stringify(linh).includes(memoA));
    const transfer = (cursor: string, memo: string, overrides: Partial<IncomingStellarPayment> = {}) => ({
      cursor,
      payment: {
        id: cursor, hash, amount, assetCode: "USDC", assetIssuer: issuer, memo,
        closedAt: new Date(round.openedAt.getTime() + 1_000), ...overrides,
      },
    });
    page = { drained: false, entries: [
      transfer("11", memoA), transfer("12", memoA), transfer("13", memoB, { amount: 1n }),
      transfer("14", "CP-UNKNOWN"), transfer("15", memoB, { assetIssuer: Keypair.random().publicKey() }),
      transfer("16", memoB), { cursor: "17", payment: null },
    ] };
    head = { ...head, ledger: 102, closedAt: new Date(round.graceEndsAt.getTime() + 1_000) };
    await runDue();
    assert.equal((await service.detail(people[0], circle.id)).ledger.round?.status, "LATE");
    await runDue();
    const payments = await db.select().from(schema.ledgerPayments).orderBy(asc(schema.ledgerPayments.cursor));
    assert.deepEqual(payments.map(({ outcome }) => outcome), ["MATCHED", "DUPLICATE", "WRONG_AMOUNT", "UNKNOWN_MEMO", "WRONG_ASSET", "MATCHED"]);
    assert.equal((await service.detail(people[0], circle.id)).ledger.round?.exceptions.length, 4);
    assert.equal((await service.detail(people[1], circle.id)).ledger.round?.exceptions.length, 0);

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
    assert.equal(proposal.mode, "REHEARSAL");
    assert.equal(proposal.gross, "600000000");
    assert.equal(proposal.recipientSlot, 1);
    assert.deepEqual(await workspaceApprovals(db, randomUUID()), []);
    assert.equal((await workspaceApprovals(db, people[0])).filter(isWaitingForMyVote).length, 1);
    const approve = { revision: proposal.revision, decision: "APPROVE" } as const;
    await assert.rejects(service.votePayout(randomUUID(), proposal.id, approve), { code: "NOT_FOUND" });
    await assert.rejects(service.votePayout(people[0], proposal.id, { ...approve, revision: 999 }), { code: "PAYOUT_STALE" });
    assert.equal((await service.votePayout(people[0], proposal.id, approve)).status, "AWAITING_APPROVAL");
    await service.votePayout(people[0], proposal.id, approve);
    await assert.rejects(service.votePayout(people[0], proposal.id, { ...approve, decision: "REJECT" }), { code: "PAYOUT_VOTE_CONFLICT" });
    const finalVotes = await Promise.allSettled(people.slice(1).map((person) => service.votePayout(person, proposal.id, approve)));
    assert.equal(finalVotes.filter((result) => result.status === "fulfilled").length, 1);
    const [ready] = await db.select().from(schema.jobs).where(eq(schema.jobs.kind, "CHECK_PAYOUT_READINESS"));
    assert.equal(ready.state, "PENDING");
    assert.equal((await db.select().from(schema.payoutVotes)).length, 2);
    await runDue();
    const afterReview = await service.detail(people[0], circle.id);
    assert.equal(afterReview.payout?.status, "BLOCKED");
    assert.equal(afterReview.ledger.round?.status, "FUNDED");
    assert.equal((await db.select().from(schema.rounds)).length, 1);
    assert.equal((await service.votePayout(people[0], proposal.id, approve)).status, "BLOCKED");
    assert.equal((await db.select().from(schema.jobs).where(eq(schema.jobs.kind, "CHECK_PAYOUT_READINESS"))).length, 1);

    const audit = await publicTestnetAudit(db, afterReview.auditSlug);
    assert.ok(audit);
    assert.equal(audit.mode, "STELLAR_TESTNET");
    assert.equal(audit.settlement, "REHEARSAL_ONLY");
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
    const first = await publicTestnetAudit(db, afterReview.auditSlug);
    assert.equal(first?.evidence.length, 20);
    const cursor = readAuditCursor(first?.next);
    assert.ok(cursor);
    const second = await publicTestnetAudit(db, afterReview.auditSlug, cursor);
    assert.equal(second?.evidence.length, audit.evidence.length + 1);
    assert.equal(second?.next, null);
    assert.equal(readAuditCursor("invalid"), null);

    head = { ...head, ledger: 1 };
    await runDue();
    assert.equal((await service.detail(people[0], circle.id)).ledger.setupReason, "LEDGER_HISTORY_GAP");
    assert.equal((await db.select().from(schema.contributions)).length, 3);
  } finally {
    await engine.close();
  }
});
