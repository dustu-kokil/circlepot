import { randomUUID } from "node:crypto";
import { Account, Asset, Memo, Networks, Operation, Transaction, TransactionBuilder } from "@stellar/stellar-sdk";
import { and, asc, eq } from "drizzle-orm";
import { formatUsdc } from "../../../lib/stellar-amount.ts";
import type { CircleDatabase } from "../../db/runtime.ts";
import { circles, events, members, payoutIntents, payoutRevisions, rounds, wallets } from "../../db/schema.ts";
import { HorizonTestnet, isStellarAccount } from "../../integrations/stellar/horizon.ts";
import { openRound } from "../contributions/ledger.ts";
import { lockPot, requireNoPreparedRefund } from "./pot-lock.ts";

const payoutLifetimeSeconds = 300;

async function approvedPayout(db: Pick<CircleDatabase, "select">, intentId: string, lock = false) {
  if (lock) await db.select({ id: payoutIntents.id }).from(payoutIntents).where(eq(payoutIntents.id, intentId)).for("update");
  const [row] = await db.select({ intent: payoutIntents, revision: payoutRevisions, round: rounds, wallet: wallets, circle: circles })
    .from(payoutIntents).innerJoin(rounds, eq(rounds.id, payoutIntents.roundId))
    .innerJoin(circles, eq(circles.id, rounds.circleId)).innerJoin(wallets, eq(wallets.circleId, circles.id))
    .innerJoin(payoutRevisions, and(eq(payoutRevisions.intentId, payoutIntents.id), eq(payoutRevisions.number, payoutIntents.activeRevision)))
    .where(eq(payoutIntents.id, intentId));
  if (!row || row.intent.mode !== "STELLAR" || !isStellarAccount(row.revision.destination) ||
      row.wallet.address === row.revision.destination || !row.intent.approvedAt ||
      !["APPROVED", "SETTLED"].includes(row.intent.status)) {
    throw new Error("This payout has no approved Stellar settlement instruction.");
  }
  return row;
}

function transactionHash(xdr: string) {
  return Buffer.from(TransactionBuilder.fromXDR(xdr, Networks.TESTNET).hash()).toString("hex");
}

function reusableEnvelope(intent: typeof payoutIntents.$inferSelect) {
  const { paymentXdr: xdr, paymentExpiresAt: expires } = intent;
  return xdr && expires && expires > new Date() ? { state: "PREPARED" as const, xdr, hash: transactionHash(xdr), expiresAt: expires.toISOString() } : null;
}

export async function prepareStellarPayout(db: CircleDatabase, horizon: HorizonTestnet, intentId: string) {
  const { intent, revision, wallet, round, circle } = await approvedPayout(db, intentId);
  if (intent.status === "SETTLED" && intent.transactionHash) return { state: "SETTLED" as const, hash: intent.transactionHash };
  if (round.status !== "FUNDED") throw new Error("This round no longer awaits settlement.");
  if (intent.paymentXdr || intent.paymentExpiresAt) {
    if (!intent.paymentXdr || !intent.paymentExpiresAt) throw new Error("The previous payout is missing its envelope or expiry. Reconcile it before continuing.");
    const head = await horizon.head();
    const previous = TransactionBuilder.fromXDR(intent.paymentXdr, Networks.TESTNET);
    if (!(previous instanceof Transaction)) throw new Error("Reconcile the unsupported payout envelope before continuing.");
    const hash = Buffer.from(previous.hash()).toString("hex");
    const receipt = await horizon.transaction(hash);
    if (receipt?.successful) {
      await settlePayout(db, intentId, wallet.id, hash, receipt.created_at);
      return { state: "SETTLED" as const, hash };
    }
    if (head.closedAt <= intent.paymentExpiresAt) {
      const existing = !receipt && reusableEnvelope(intent);
      if (existing) {
        await requireMemberQuorum(db, horizon, wallet, circle);
        return existing;
      }
      throw new Error("Wait for the last payout window to close on Testnet.");
    }
    const startsAt = Number(previous.timeBounds?.minTime);
    const startedAt = new Date(startsAt > 0 ? startsAt * 1_000 : intent.paymentExpiresAt.getTime() - payoutLifetimeSeconds * 1_000);
    if (!receipt && !await horizon.coversTransactionWindow(head, startedAt)) {
      throw new Error("Stellar history does not cover the previous payout window. Reconcile it before preparing another payout.");
    }
  }
  await requireMemberQuorum(db, horizon, wallet, circle);
  const account = await horizon.paymentSource(wallet.address, wallet.assetIssuer, revision.grossAmount);
  if (!account) throw new Error("The approved pot account has insufficient Testnet USDC or XLM.");
  if (!await horizon.canReceivePayment(revision.destination, wallet.assetIssuer, revision.grossAmount)) {
    throw new Error("The recipient wallet needs an authorized trustline with enough capacity for this payout.");
  }
  return db.transaction(async (tx) => {
    await lockPot(tx, wallet.id);
    await requireNoPreparedRefund(tx, wallet.id);
    const latest = await approvedPayout(tx, intentId, true);
    if (latest.intent.transactionHash || latest.round.status !== "FUNDED") throw new Error("This round no longer awaits settlement.");
    if (latest.intent.activeRevision !== intent.activeRevision || latest.revision.destination !== revision.destination ||
      latest.revision.grossAmount !== revision.grossAmount || latest.wallet.address !== wallet.address ||
      latest.wallet.assetIssuer !== wallet.assetIssuer) {
      throw new Error("The approved payment details changed. Prepare the payout again.");
    }
    const concurrent = reusableEnvelope(latest.intent);
    if (concurrent) return concurrent;
    if (latest.intent.paymentXdr !== intent.paymentXdr || latest.intent.paymentExpiresAt?.getTime() !== intent.paymentExpiresAt?.getTime()) {
      throw new Error("The previous payout changed. Prepare the payout again.");
    }
    const start = Math.floor(account.closedAt.getTime() / 1_000);
    const expiry = Math.floor(Date.now() / 1_000) + payoutLifetimeSeconds;
    const xdr = new TransactionBuilder(new Account(wallet.address, account.sequence), { fee: account.fee, networkPassphrase: Networks.TESTNET })
      .addMemo(Memo.text(`CP-PAYOUT-${intentId.replaceAll("-", "").slice(0, 18)}`))
      .addOperation(Operation.payment({
        destination: revision.destination, asset: new Asset("USDC", wallet.assetIssuer), amount: formatUsdc(revision.grossAmount),
      })).setTimebounds(start, expiry).build().toXdr();
    const expires = new Date(expiry * 1_000);
    await tx.update(payoutIntents).set({ paymentXdr: xdr, paymentExpiresAt: expires }).where(eq(payoutIntents.id, intentId));
    return { state: "PREPARED" as const, xdr, hash: transactionHash(xdr), expiresAt: expires.toISOString() };
  });
}

export async function requireMemberQuorum(db: CircleDatabase, horizon: HorizonTestnet, wallet: typeof wallets.$inferSelect, circle: typeof circles.$inferSelect) {
  if (wallet.custodyMode !== "MEMBER_MULTISIG") return;
  if (!await memberQuorumMatches(db, horizon, wallet, circle)) {
    throw new Error("The pot's Testnet signers or thresholds do not match the locked circle. Reconcile custody before preparing a transaction.");
  }
}

export async function memberQuorumMatches(db: CircleDatabase, horizon: HorizonTestnet, wallet: typeof wallets.$inferSelect, circle: typeof circles.$inferSelect) {
  const joined = await db.select({ address: members.destination }).from(members).where(eq(members.circleId, circle.id));
  return joined.length === circle.memberCount &&
    await horizon.hasMemberQuorum(wallet.address, joined.map((member) => member.address), circle.approvalThreshold);
}

function requireFundedEnvelope(intent: typeof payoutIntents.$inferSelect, round: typeof rounds.$inferSelect, hash: string) {
  if (round.status !== "FUNDED" || !intent.paymentXdr || transactionHash(intent.paymentXdr) !== hash) {
    throw new Error("The transaction hash does not match the approved payout envelope.");
  }
}

export async function recordStellarPayout(db: CircleDatabase, horizon: HorizonTestnet, intentId: string, hash: string) {
  const snapshot = await approvedPayout(db, intentId);
  if (snapshot.intent.transactionHash === hash) return { hash };
  requireFundedEnvelope(snapshot.intent, snapshot.round, hash);
  await horizon.head();
  const receipt = await horizon.transaction(hash);
  if (!receipt?.successful) throw new Error("Stellar has not confirmed this payout.");
  return settlePayout(db, intentId, snapshot.wallet.id, hash, receipt.created_at);
}

async function settlePayout(db: CircleDatabase, intentId: string, walletId: string, hash: string, confirmedAt?: Date) {
  return db.transaction(async (tx) => {
    await lockPot(tx, walletId);
    const { intent, round, wallet, circle } = await approvedPayout(tx, intentId, true);
    if (intent.transactionHash === hash) return { hash };
    requireFundedEnvelope(intent, round, hash);
    const now = new Date();
    await tx.update(payoutIntents).set({ status: "SETTLED", transactionHash: hash, settledAt: confirmedAt ?? now }).where(eq(payoutIntents.id, intentId));
    await tx.update(rounds).set({ status: "PAID" }).where(eq(rounds.id, round.id));
    await tx.insert(events).values({ id: randomUUID(), circleId: circle.id, type: "PAYOUT_SETTLED", createdAt: now });
    if (round.number < circle.memberCount) {
      const joined = await tx.select({ id: members.id }).from(members).where(eq(members.circleId, circle.id)).orderBy(asc(members.slot));
      await openRound(tx, circle, joined, wallet.id, round.number + 1, now);
    } else {
      await tx.update(circles).set({ status: "COMPLETED" }).where(eq(circles.id, circle.id));
    }
    return { hash };
  });
}
