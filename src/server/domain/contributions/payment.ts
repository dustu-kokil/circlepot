import { Account, Asset, Keypair, Memo, Networks, Operation, Transaction, TransactionBuilder } from "@stellar/stellar-sdk";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { formatUsdc } from "../../../lib/stellar-amount.ts";
import type { CircleDatabase } from "../../db/runtime.ts";
import { contributions, members, roundMembers, rounds, wallets } from "../../db/schema.ts";
import { HorizonTestnet, isStellarAccount } from "../../integrations/stellar/horizon.ts";
import { CircleFailure } from "../circles/rules.ts";
import { contributionCutoff } from "./ledger.ts";

export const signedPaymentInput = z.strictObject({ xdr: z.string().max(3_000).regex(/^[A-Za-z0-9+/]+={0,2}$/) });

async function paymentTarget(db: Pick<CircleDatabase, "select">, userId: string, circleId: string, lock = false) {
  const query = db.select().from(rounds)
    .where(and(eq(rounds.circleId, circleId), inArray(rounds.status, ["OPEN", "LATE"])));
  const [round] = await (lock ? query.for("update") : query);
  if (!round) throw new CircleFailure("PAYMENT_UNAVAILABLE", "There is no open contribution round.");
  const [row] = await db.select({ slot: roundMembers, wallet: wallets, source: members.destination, paid: contributions.id })
    .from(roundMembers)
    .innerJoin(members, eq(members.id, roundMembers.memberId))
    .innerJoin(wallets, eq(wallets.id, roundMembers.walletId))
    .leftJoin(contributions, eq(contributions.roundMemberId, roundMembers.id))
    .where(and(eq(members.userId, userId), eq(roundMembers.roundId, round.id)));
  if (!row || row.paid || !isStellarAccount(row.source) || row.source === row.wallet.address) {
    throw new CircleFailure("PAYMENT_UNAVAILABLE", "There is no payable contribution for this wallet and round.");
  }
  return { ...row, source: row.source, round };
}

export async function preparePayment(db: CircleDatabase, horizon: HorizonTestnet, userId: string, circleId: string) {
  const snapshot = await paymentTarget(db, userId, circleId);
  const { slot, wallet, source } = snapshot;
  if (slot.paymentXdr && slot.paymentExpiresAt && slot.paymentExpiresAt > new Date()) {
    return { xdr: slot.paymentXdr, address: source };
  }
  const account = await horizon.paymentSource(source, wallet.assetIssuer, slot.expectedAmount);
  if (!account) throw new CircleFailure("PAYMENT_UNAVAILABLE", "Fund the locked wallet with test XLM and the circle’s test USDC before paying.");
  if (snapshot.round.reopenedAt && account.closedAt < snapshot.round.reopenedAt) {
    throw new CircleFailure("PAYMENT_UNAVAILABLE", "Stellar is catching up to the reopened window. Try again shortly.");
  }
  if (slot.paymentExpiresAt && account.closedAt <= slot.paymentExpiresAt) {
    throw new CircleFailure("PAYMENT_UNAVAILABLE", "The previous payment window is still closing on Testnet. Check again shortly.");
  }
  if (slot.paymentXdr) {
    const previous = TransactionBuilder.fromXDR(slot.paymentXdr, Networks.TESTNET);
    const posted = await horizon.transaction(Buffer.from(previous.hash()).toString("hex"));
    if (posted?.successful) throw new CircleFailure("PAYMENT_UNAVAILABLE", "This payment is already on-chain. Refresh its contribution status.");
  }
  return db.transaction(async (tx) => {
    const { round, ...row } = await paymentTarget(tx, userId, circleId, true);
    if (row.slot.id !== slot.id || row.source !== source || row.wallet.address !== wallet.address ||
      row.wallet.assetIssuer !== wallet.assetIssuer || row.slot.expectedAmount !== slot.expectedAmount || row.slot.memo !== slot.memo) {
      throw new CircleFailure("PAYMENT_UNAVAILABLE", "The payment details changed. Try again.");
    }
    const now = new Date();
    if (row.slot.paymentXdr && row.slot.paymentExpiresAt && row.slot.paymentExpiresAt > now) {
      return { xdr: row.slot.paymentXdr, address: source };
    }
    if (row.slot.paymentXdr !== slot.paymentXdr || row.slot.paymentExpiresAt?.getTime() !== slot.paymentExpiresAt?.getTime()) {
      throw new CircleFailure("PAYMENT_UNAVAILABLE", "The previous payment changed. Try again.");
    }
    const expiry = Math.floor(Math.min(contributionCutoff(round).getTime(), now.getTime() + 120_000) / 1_000);
    if (expiry * 1_000 <= now.getTime() + 10_000) throw new CircleFailure("PAYMENT_UNAVAILABLE", "The contribution window is closing.");
    const xdr = new TransactionBuilder(new Account(row.source, account.sequence), { fee: account.fee, networkPassphrase: Networks.TESTNET })
      .addMemo(Memo.text(row.slot.memo))
      .addOperation(Operation.payment({ destination: row.wallet.address, asset: new Asset("USDC", row.wallet.assetIssuer), amount: formatUsdc(row.slot.expectedAmount) }))
      .setTimebounds(round.reopenedAt ? Math.ceil(round.reopenedAt.getTime() / 1_000) : 0, expiry).build().toXdr();
    await tx.update(roundMembers).set({ paymentXdr: xdr, paymentExpiresAt: new Date(expiry * 1_000) }).where(eq(roundMembers.id, row.slot.id));
    return { xdr, address: row.source };
  });
}

export async function submitPayment(db: CircleDatabase, horizon: HorizonTestnet, userId: string, circleId: string, xdr: string) {
  let signed;
  try { signed = TransactionBuilder.fromXDR(xdr, Networks.TESTNET); }
  catch { throw new CircleFailure("PAYMENT_REJECTED", "The signed transaction is invalid."); }
  if (!(signed instanceof Transaction) || signed.signatures.length === 0) {
    throw new CircleFailure("PAYMENT_REJECTED", "Select and sign the prepared Stellar payment.");
  }
  const hash = Buffer.from(signed.hash());
  const [slot] = await db.select({ xdr: roundMembers.paymentXdr, address: members.destination })
    .from(roundMembers).innerJoin(members, eq(members.id, roundMembers.memberId))
    .innerJoin(rounds, eq(rounds.id, roundMembers.roundId))
    .where(and(eq(rounds.circleId, circleId), eq(members.userId, userId), inArray(rounds.status, ["OPEN", "LATE", "FUNDED"])))
    .orderBy(rounds.number).limit(1);
  const prepared = slot?.xdr && TransactionBuilder.fromXDR(slot.xdr, Networks.TESTNET);
  if (!slot || !prepared || !hash.equals(Buffer.from(prepared.hash())) || !isStellarAccount(slot.address)) {
    throw new CircleFailure("PAYMENT_REJECTED", "The signed transaction does not match your prepared contribution.");
  }
  const key = Keypair.fromPublicKey(slot.address);
  if (!signed.signatures.some((signature) => key.verify(hash, signature.signature))) {
    throw new CircleFailure("PAYMENT_REJECTED", "The signature does not match your circle wallet.");
  }
  const id = hash.toString("hex");
  const receipt = await horizon.submit(xdr).catch(() => null) ?? await horizon.transaction(id).catch(() => null);
  if (receipt?.successful && receipt.hash === id) return { hash: id, confirmed: true };
  if (receipt?.hash === id && !receipt.successful) return { hash: id, confirmed: false };
  throw new CircleFailure("PAYMENT_UNAVAILABLE", "Testnet did not confirm this payment. Check status before sending another transfer.");
}
