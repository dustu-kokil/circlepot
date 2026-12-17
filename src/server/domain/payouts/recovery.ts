import { randomUUID } from "node:crypto";
import { Account, Asset, Memo, Networks, Operation, Transaction, TransactionBuilder } from "@stellar/stellar-sdk";
import { and, desc, eq, ne, sql } from "drizzle-orm";
import { formatUsdc } from "../../../lib/stellar-amount.ts";
import type { CircleDatabase } from "../../db/runtime.ts";
import { circles, events, ledgerPayments, payoutIntents, rounds, stellarRefunds, wallets } from "../../db/schema.ts";
import type { HorizonTestnet } from "../../integrations/stellar/horizon.ts";
import { lockPot } from "./pot-lock.ts";
import { memberQuorumMatches, requireMemberQuorum } from "./stellar.ts";

type Reader = Pick<CircleDatabase, "select">;
type Reason = NonNullable<typeof circles.$inferSelect.recoveryReason>;
const refundLifetimeSeconds = 300;

async function readPot(db: Reader, circleId: string) {
  const [row] = await db.select({ circle: circles, wallet: wallets }).from(circles)
    .innerJoin(wallets, eq(wallets.circleId, circles.id)).where(eq(circles.id, circleId));
  if (!row || row.wallet.status !== "READY" || row.circle.mode !== "TESTNET") throw new Error("This circle has no ready Testnet pot.");
  return row;
}

async function recentRound(db: Reader, circleId: string) {
  const [row] = await db.select({ round: rounds, payout: payoutIntents }).from(rounds)
    .leftJoin(payoutIntents, eq(payoutIntents.roundId, rounds.id)).where(eq(rounds.circleId, circleId))
    .orderBy(desc(rounds.number)).limit(1);
  if (!row) throw new Error("This circle has no round to reconcile.");
  return row;
}

async function requireExpiredWithoutDebit(horizon: HorizonTestnet, xdr: string, expiresAt: Date) {
  const tx = TransactionBuilder.fromXDR(xdr, Networks.TESTNET);
  if (!(tx instanceof Transaction) || !tx.timeBounds || Number(tx.timeBounds.maxTime) * 1_000 !== expiresAt.getTime()) {
    throw new Error("The earlier transaction has an unsupported envelope or expiry. Review the ledger first.");
  }
  const head = await horizon.head();
  const hash = Buffer.from(tx.hash()).toString("hex");
  const receipt = await horizon.transaction(hash);
  if (receipt?.successful) throw new Error(`Record the confirmed transaction ${hash} before proceeding.`);
  if (head.closedAt <= expiresAt) throw new Error("Wait for Testnet to close the earlier transaction window.");
  const startedAt = new Date((Number(tx.timeBounds.minTime) || Number(tx.timeBounds.maxTime) - 300) * 1_000);
  if (!receipt && !await horizon.coversTransactionWindow(head, startedAt)) {
    throw new Error("Stellar history does not cover the earlier transaction window. Keep it pending for reconciliation.");
  }
}

export async function closeCircleForRecovery(db: CircleDatabase, horizon: HorizonTestnet, circleId: string, reason: Reason) {
  const { circle, wallet } = await readPot(db, circleId);
  if (circle.status === "CANCELLED" && circle.recoveryReason === reason) return { status: "CANCELLED" };
  const snapshot = await recentRound(db, circleId);
  if (snapshot.payout?.paymentXdr && !snapshot.payout.transactionHash) {
    if (!snapshot.payout.paymentExpiresAt) throw new Error("The earlier payout has no recorded expiry.");
    await requireExpiredWithoutDebit(horizon, snapshot.payout.paymentXdr, snapshot.payout.paymentExpiresAt);
  }
  return db.transaction(async (tx) => {
    await lockPot(tx, wallet.id);
    await tx.select({ id: circles.id }).from(circles).where(eq(circles.id, circleId)).for("update");
    const { circle: current } = await readPot(tx, circleId);
    if (current.status === "CANCELLED" && current.recoveryReason === reason) return { status: "CANCELLED" };
    await tx.select({ id: rounds.id }).from(rounds).where(eq(rounds.id, snapshot.round.id)).for("update");
    await tx.select({ id: payoutIntents.id }).from(payoutIntents).where(eq(payoutIntents.roundId, snapshot.round.id)).for("update");
    const { round, payout } = await recentRound(tx, circleId);
    if (current.status !== "ACTIVE" || round.id !== snapshot.round.id || round.status === "PAID" ||
        (reason === "MISSED_CONTRIBUTION" && round.status !== "ON_HOLD") ||
        (reason === "DECLINED_PAYOUT" && payout?.status !== "DECLINED")) {
      throw new Error("The circle or round is ineligible for this recovery reason. Refresh its status.");
    }
    if (payout?.paymentXdr !== snapshot.payout?.paymentXdr ||
        payout?.paymentExpiresAt?.getTime() !== snapshot.payout?.paymentExpiresAt?.getTime() ||
        payout?.transactionHash) throw new Error("The payout changed. Reconcile it before closing this circle.");
    const now = new Date();
    await tx.update(rounds).set({ status: "ON_HOLD" }).where(eq(rounds.id, round.id));
    await tx.update(circles).set({ status: "CANCELLED", recoveryReason: reason, cancelledAt: now }).where(eq(circles.id, circleId));
    await tx.insert(events).values({ id: randomUUID(), circleId, type: "CIRCLE_CANCELLED", createdAt: now });
    return { status: "CANCELLED", round: round.number, reason };
  });
}

export async function importTerminalPayment(db: CircleDatabase, horizon: HorizonTestnet, circleId: string, operationId: string) {
  const { circle, wallet } = await readPot(db, circleId);
  if (!["CANCELLED", "COMPLETED"].includes(circle.status)) throw new Error("Use the circle's reconciliation job while it is active.");
  await horizon.head();
  const payment = await horizon.incomingRefundOriginal(operationId, wallet.address, wallet.assetIssuer);
  return db.transaction(async (tx) => {
    await lockPot(tx, wallet.id);
    const { round } = await recentRound(tx, circleId);
    await tx.insert(ledgerPayments).values({
      id: randomUUID(), walletId: wallet.id, roundId: round.id, operationId, cursor: payment.cursor, hash: payment.hash,
      assetCode: "USDC", assetIssuer: wallet.assetIssuer, amount: payment.amount, ledgerClosedAt: payment.closedAt, outcome: "ROUND_CLOSED",
    }).onConflictDoNothing({ target: ledgerPayments.operationId });
    const [record] = await tx.select({ id: ledgerPayments.id, walletId: ledgerPayments.walletId }).from(ledgerPayments)
      .where(eq(ledgerPayments.operationId, operationId));
    if (!record || record.walletId !== wallet.id) throw new Error("This ledger operation belongs to another pot.");
    return { paymentId: record.id };
  });
}

async function refundSource(db: Reader, paymentId: string) {
  const [row] = await db.select({ payment: ledgerPayments, wallet: wallets, circle: circles, round: rounds }).from(ledgerPayments)
    .innerJoin(wallets, eq(wallets.id, ledgerPayments.walletId)).innerJoin(circles, eq(circles.id, wallets.circleId))
    .leftJoin(rounds, and(eq(rounds.id, ledgerPayments.roundId), eq(rounds.circleId, circles.id)))
    .where(eq(ledgerPayments.id, paymentId));
  if (!row || row.circle.mode !== "TESTNET" || row.wallet.status !== "READY" ||
      row.payment.assetCode !== "USDC" || row.payment.assetIssuer !== row.wallet.assetIssuer ||
      (row.payment.outcome === "MATCHED" && (row.circle.status !== "CANCELLED" || row.round?.status !== "ON_HOLD"))) {
    throw new Error("This payment is ineligible for a Testnet USDC refund.");
  }
  return row;
}

async function currentRefund(db: Reader, paymentId: string) {
  const [refund] = await db.select().from(stellarRefunds)
    .where(and(eq(stellarRefunds.paymentId, paymentId), ne(stellarRefunds.status, "RELEASED")));
  return refund;
}

async function requireNoPreparedPayout(db: Reader, circleId: string) {
  const [payout] = await db.select({ id: payoutIntents.id }).from(payoutIntents)
    .innerJoin(rounds, eq(rounds.id, payoutIntents.roundId))
    .where(and(eq(rounds.circleId, circleId), eq(rounds.status, "FUNDED"),
      eq(payoutIntents.status, "APPROVED"), sql`${payoutIntents.paymentXdr} IS NOT NULL`)).limit(1);
  if (payout) throw new Error(`Reconcile the prepared payout ${payout.id} before creating a refund.`);
}

async function totalBalanceNeeded(db: Reader, source: Awaited<ReturnType<typeof refundSource>>) {
  if (source.payment.outcome === "MATCHED") return source.payment.amount;
  const [row] = await db.select({ reserved: sql<string>`coalesce(sum(${ledgerPayments.amount}), 0)::text` }).from(ledgerPayments)
    .innerJoin(rounds, eq(rounds.id, ledgerPayments.roundId))
    .leftJoin(stellarRefunds, and(eq(stellarRefunds.paymentId, ledgerPayments.id), eq(stellarRefunds.status, "SETTLED")))
    .where(and(eq(ledgerPayments.walletId, source.wallet.id), eq(ledgerPayments.outcome, "MATCHED"),
      ne(rounds.status, "PAID"), sql`${stellarRefunds.id} IS NULL`));
  return source.payment.amount + BigInt(row.reserved);
}

export async function prepareRefund(db: CircleDatabase, horizon: HorizonTestnet, paymentId: string) {
  const source = await refundSource(db, paymentId);
  const { wallet, circle, payment } = source;
  const existing = await currentRefund(db, paymentId);
  if (existing?.status === "SETTLED") return { state: "SETTLED" as const, hash: existing.transactionHash };
  if (existing) {
    await horizon.head();
    const receipt = await horizon.transaction(existing.transactionHash);
    if (receipt?.successful) return settleRefund(db, existing, receipt.created_at);
    if (receipt || existing.expiresAt <= new Date()) {
      throw new Error("Reconcile or release the previous refund attempt before preparing another.");
    }
    await requireMemberQuorum(db, horizon, wallet, circle);
    return preparedRefund(existing);
  }
  await requireNoPreparedPayout(db, circle.id);
  await horizon.head(undefined, wallet.checkedLedger && wallet.checkedLedgerHash
    ? { ledger: wallet.checkedLedger, hash: wallet.checkedLedgerHash } : undefined);
  const original = await horizon.incomingRefundOriginal(payment.operationId, wallet.address, wallet.assetIssuer);
  if (original.hash !== payment.hash || original.amount !== payment.amount) throw new Error("The confirmed payment differs from the stored ledger record.");
  await requireMemberQuorum(db, horizon, wallet, circle);
  const needed = await totalBalanceNeeded(db, source);
  const account = await horizon.paymentSource(wallet.address, wallet.assetIssuer, needed);
  if (!account) throw new Error("The pot has insufficient Testnet USDC after protecting credited contributions, or lacks test XLM for fees.");
  if (!await horizon.canReceivePayment(original.sender, wallet.assetIssuer, original.amount)) {
    throw new Error("The original sending wallet cannot receive this asset. Review the recovery with the sender.");
  }
  return db.transaction(async (tx) => {
    await lockPot(tx, wallet.id);
    const prior = await currentRefund(tx, paymentId);
    if (prior?.status === "SETTLED") return { state: "SETTLED" as const, hash: prior.transactionHash };
    if (prior) throw new Error("This refund was prepared in another request. Run prepare again to retrieve it.");
    await requireNoPreparedPayout(tx, circle.id);
    const [pending] = await tx.select({ hash: stellarRefunds.transactionHash }).from(stellarRefunds)
      .where(and(eq(stellarRefunds.walletId, wallet.id), eq(stellarRefunds.status, "PREPARED")));
    if (pending) throw new Error(`Reconcile the pot's prepared refund ${pending.hash} first.`);
    const latestSource = await refundSource(tx, paymentId);
    if (needed !== await totalBalanceNeeded(tx, latestSource)) {
      throw new Error("The pot's reserved balance changed. Prepare the refund again.");
    }
    const id = randomUUID();
    const start = Math.floor(account.closedAt.getTime() / 1_000);
    const expires = Math.floor(Date.now() / 1_000) + refundLifetimeSeconds;
    const txEnvelope = new TransactionBuilder(new Account(wallet.address, account.sequence), { fee: account.fee, networkPassphrase: Networks.TESTNET })
      .addMemo(Memo.text(`CP-REFUND-${id.replaceAll("-", "").slice(0, 18)}`))
      .addOperation(Operation.payment({
        destination: original.sender, asset: new Asset("USDC", wallet.assetIssuer), amount: formatUsdc(original.amount),
      })).setTimebounds(start, expires).build();
    const [refund] = await tx.insert(stellarRefunds).values({
      id, walletId: wallet.id, paymentId, status: "PREPARED", transactionHash: Buffer.from(txEnvelope.hash()).toString("hex"),
      paymentXdr: txEnvelope.toXdr(), expiresAt: new Date(expires * 1_000), createdAt: new Date(),
    }).returning();
    return preparedRefund(refund);
  });
}

function preparedRefund(refund: typeof stellarRefunds.$inferSelect) {
  const tx = TransactionBuilder.fromXDR(refund.paymentXdr, Networks.TESTNET);
  if (!(tx instanceof Transaction) || tx.operations.length !== 1 || tx.operations[0].type !== "payment") {
    throw new Error("The stored refund envelope needs operator review.");
  }
  const payment = tx.operations[0];
  return { state: "PREPARED" as const, hash: refund.transactionHash, xdr: refund.paymentXdr,
    expiresAt: refund.expiresAt.toISOString(), destination: payment.destination, amount: payment.amount };
}

async function settleRefund(db: CircleDatabase, attempt: typeof stellarRefunds.$inferSelect, confirmedAt?: Date) {
  return db.transaction(async (tx) => {
    await lockPot(tx, attempt.walletId);
    const latest = await currentRefund(tx, attempt.paymentId);
    if (!latest || latest.id !== attempt.id) throw new Error("The refund attempt changed. Reconcile its transaction before continuing.");
    if (latest.status === "SETTLED") return { state: "SETTLED" as const, hash: latest.transactionHash };
    const { circle } = await refundSource(tx, attempt.paymentId);
    const now = new Date();
    await tx.update(stellarRefunds).set({ status: "SETTLED", settledAt: confirmedAt ?? now }).where(eq(stellarRefunds.id, attempt.id));
    await tx.insert(events).values({ id: randomUUID(), circleId: circle.id, type: "REFUND_SETTLED", createdAt: now });
    return { state: "SETTLED" as const, hash: attempt.transactionHash };
  });
}

export async function recordRefund(db: CircleDatabase, horizon: HorizonTestnet, paymentId: string, hash: string) {
  const attempt = await currentRefund(db, paymentId);
  if (!attempt || hash !== attempt.transactionHash) throw new Error("The receipt hash does not match the prepared refund.");
  if (attempt.status === "SETTLED") return { state: "SETTLED", hash };
  await horizon.head();
  const receipt = await horizon.transaction(hash);
  if (!receipt?.successful) throw new Error("Stellar has not confirmed this refund.");
  return settleRefund(db, attempt, receipt.created_at);
}

export async function releaseRefund(db: CircleDatabase, horizon: HorizonTestnet, paymentId: string) {
  const attempt = await currentRefund(db, paymentId);
  if (attempt?.status !== "PREPARED") throw new Error("This payment has no pending refund.");
  await requireExpiredWithoutDebit(horizon, attempt.paymentXdr, attempt.expiresAt);
  return db.transaction(async (tx) => {
    await lockPot(tx, attempt.walletId);
    const [released] = await tx.update(stellarRefunds).set({ status: "RELEASED" })
      .where(and(eq(stellarRefunds.id, attempt.id), eq(stellarRefunds.status, "PREPARED"))).returning({ id: stellarRefunds.id });
    if (!released) throw new Error("The refund attempt changed. Review the latest receipt.");
    return { state: "RELEASED", hash: attempt.transactionHash };
  });
}

export async function circleRecoveryStatus(db: CircleDatabase, horizon: HorizonTestnet, circleId: string) {
  const { circle, wallet } = await readPot(db, circleId);
  const quorumConfigured = wallet.custodyMode === "MEMBER_MULTISIG" ? await memberQuorumMatches(db, horizon, wallet, circle) : null;
  const payments = await db.select({
    paymentId: ledgerPayments.id, operationId: ledgerPayments.operationId, hash: ledgerPayments.hash, outcome: ledgerPayments.outcome,
    amount: ledgerPayments.amount, asset: ledgerPayments.assetCode, round: rounds.number, roundStatus: rounds.status,
    refundStatus: stellarRefunds.status, refundHash: stellarRefunds.transactionHash,
  }).from(ledgerPayments).leftJoin(rounds, eq(rounds.id, ledgerPayments.roundId))
    .leftJoin(stellarRefunds, and(eq(stellarRefunds.paymentId, ledgerPayments.id), ne(stellarRefunds.status, "RELEASED")))
    .where(eq(ledgerPayments.walletId, wallet.id)).orderBy(desc(ledgerPayments.ledgerClosedAt), desc(ledgerPayments.id));
  return { circle: circle.status, reason: circle.recoveryReason, pot: wallet.address, mode: wallet.custodyMode, quorumConfigured,
    payments: payments.map(({ amount, ...payment }) => ({ ...payment, amount: formatUsdc(amount) })) };
}
