import { randomUUID } from "node:crypto";
import { Account, Asset, Memo, Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { and, asc, eq } from "drizzle-orm";
import { formatUsdc } from "../../../lib/stellar-amount.ts";
import type { CircleDatabase, CircleTransaction } from "../../db/runtime.ts";
import { circles, events, members, payoutIntents, payoutRevisions, rounds, wallets } from "../../db/schema.ts";
import { HorizonTestnet, isStellarAccount } from "../../integrations/stellar/horizon.ts";
import { openRound } from "../contributions/ledger.ts";

async function approvedPayout(tx: CircleTransaction, intentId: string) {
  await tx.select({ id: payoutIntents.id }).from(payoutIntents).where(eq(payoutIntents.id, intentId)).for("update");
  const [row] = await tx.select({ intent: payoutIntents, revision: payoutRevisions, round: rounds, wallet: wallets, circle: circles })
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

export async function prepareStellarPayout(db: CircleDatabase, horizon: HorizonTestnet, intentId: string) {
  return db.transaction(async (tx) => {
    const { intent, revision, wallet, round } = await approvedPayout(tx, intentId);
    if (intent.transactionHash || round.status !== "FUNDED") throw new Error("This round no longer awaits settlement.");
    let xdr = intent.paymentXdr;
    let expires = intent.paymentExpiresAt;
    if (!xdr || !expires || expires <= new Date()) {
      const account = await horizon.paymentSource(wallet.address, wallet.assetIssuer, revision.grossAmount);
      if (!account) throw new Error("The approved pot account has insufficient Testnet USDC or XLM.");
      if (xdr && expires) {
        if (account.closedAt <= expires) throw new Error("Wait for the last payout window to close on Testnet.");
        const submitted = await horizon.transaction(transactionHash(xdr));
        if (submitted?.successful) throw new Error(`Record the existing confirmed payout ${submitted.hash}.`);
      }
      const inspection = await horizon.inspectWallet(revision.destination, wallet.assetIssuer, revision.grossAmount);
      if (!inspection.ready) throw new Error(`The recipient wallet cannot receive this payout (${inspection.code}).`);
      const expiry = Math.floor(Date.now() / 1_000) + 300;
      xdr = new TransactionBuilder(new Account(wallet.address, account.sequence), { fee: account.fee, networkPassphrase: Networks.TESTNET })
        .addMemo(Memo.text(`CP-PAYOUT-${intentId.replaceAll("-", "").slice(0, 18)}`))
        .addOperation(Operation.payment({
          destination: revision.destination, asset: new Asset("USDC", wallet.assetIssuer), amount: formatUsdc(revision.grossAmount),
        })).setTimebounds(0, expiry).build().toXdr();
      expires = new Date(expiry * 1_000);
      await tx.update(payoutIntents).set({ paymentXdr: xdr, paymentExpiresAt: expires }).where(eq(payoutIntents.id, intentId));
    }
    return { xdr, hash: transactionHash(xdr), expiresAt: expires.toISOString() };
  });
}

export async function recordStellarPayout(db: CircleDatabase, horizon: HorizonTestnet, intentId: string, hash: string) {
  return db.transaction(async (tx) => {
    const { intent, round, wallet, circle } = await approvedPayout(tx, intentId);
    if (intent.transactionHash === hash) return { hash };
    if (round.status !== "FUNDED" || !intent.paymentXdr || transactionHash(intent.paymentXdr) !== hash) {
      throw new Error("The transaction hash does not match the approved payout envelope.");
    }
    await horizon.head();
    const receipt = await horizon.transaction(hash);
    if (!receipt?.successful || receipt.hash !== hash) throw new Error("Stellar has not confirmed this payout.");
    const now = new Date();
    await tx.update(payoutIntents).set({ status: "SETTLED", transactionHash: hash, settledAt: receipt.created_at ?? now }).where(eq(payoutIntents.id, intentId));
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
