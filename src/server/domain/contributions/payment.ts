import { Account, Asset, Keypair, Memo, Networks, Operation, Transaction, TransactionBuilder } from "@stellar/stellar-sdk";
import { and, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { z } from "zod";
import { formatUsdc } from "../../../lib/stellar-amount.ts";
import type { CircleDatabase } from "../../db/runtime.ts";
import { contributions, members, roundMembers, rounds, wallets } from "../../db/schema.ts";
import { HorizonTestnet, isStellarAccount } from "../../integrations/stellar/horizon.ts";
import { CircleFailure } from "../circles/rules.ts";
import { contributionCutoff } from "./ledger.ts";

export const signedPaymentInput = z.strictObject({ xdr: z.string().max(3_000).regex(/^[A-Za-z0-9+/]+={0,2}$/) });
const paymentLifetimeSeconds = 120;
const unavailableSlot = "There is no payable contribution for this wallet and round.";
type Preparation = { state: "PREPARED"; xdr: string; address: string } | { state: "CONFIRMED"; hash: string };

async function paymentTarget(db: Pick<CircleDatabase, "select">, userId: string, circleId: string, lock = false) {
  const query = db.select().from(rounds)
    .where(and(eq(rounds.circleId, circleId), inArray(rounds.status, ["OPEN", "LATE"])));
  const [round] = await (lock ? query.for("update") : query);
  if (!round) throw new CircleFailure("PAYMENT_UNAVAILABLE", unavailableSlot);
  const [row] = await db.select({ slot: roundMembers, wallet: wallets, source: members.destination, paid: contributions.id })
    .from(roundMembers)
    .innerJoin(members, and(eq(members.id, roundMembers.memberId), eq(members.circleId, circleId)))
    .innerJoin(wallets, and(eq(wallets.id, roundMembers.walletId), eq(wallets.circleId, circleId)))
    .leftJoin(contributions, eq(contributions.roundMemberId, roundMembers.id))
    .where(and(eq(members.userId, userId), eq(roundMembers.roundId, round.id)));
  if (!row || row.paid || !isStellarAccount(row.source) || row.source === row.wallet.address) {
    throw new CircleFailure("PAYMENT_UNAVAILABLE", unavailableSlot);
  }
  return { ...row, round };
}

async function checkPreviousPayment(horizon: HorizonTestnet, xdr: string, expiresAt: Date, address: string): Promise<Preparation | null> {
  const previous = TransactionBuilder.fromXDR(xdr, Networks.TESTNET);
  if (!(previous instanceof Transaction)) {
    throw new CircleFailure("PAYMENT_UNAVAILABLE", "The stored payment uses an unsupported envelope.");
  }
  const head = await horizon.head();
  const hash = Buffer.from(previous.hash()).toString("hex");
  const posted = await horizon.transaction(hash);
  if (posted?.successful) return { state: "CONFIRMED", hash };
  if (head.closedAt <= expiresAt) {
    if (!posted && expiresAt > new Date()) return { state: "PREPARED", xdr, address };
    throw new CircleFailure("PAYMENT_UNAVAILABLE", "The previous payment window is still closing on Testnet. Check again shortly.");
  }
  const startsAt = Number(previous.timeBounds?.minTime);
  const startedAt = new Date(startsAt > 0 ? startsAt * 1_000 : expiresAt.getTime() - paymentLifetimeSeconds * 1_000);
  if (!posted && !await horizon.coversTransactionWindow(head, startedAt)) {
    throw new CircleFailure("PAYMENT_UNAVAILABLE", "Stellar history does not cover the previous payment window. Ask the organizer to reconcile it.");
  }
  return null;
}

export async function preparePayment(db: CircleDatabase, horizon: HorizonTestnet, userId: string, circleId: string): Promise<Preparation> {
  const snapshot = await paymentTarget(db, userId, circleId);
  const { slot, wallet, source } = snapshot;
  if (slot.paymentXdr || slot.paymentExpiresAt) {
    if (!slot.paymentXdr || !slot.paymentExpiresAt) throw new CircleFailure("PAYMENT_UNAVAILABLE", "The stored payment needs operator review.");
    const existing = await checkPreviousPayment(horizon, slot.paymentXdr, slot.paymentExpiresAt, source);
    if (existing) return existing;
  }
  const account = await horizon.paymentSource(source, wallet.assetIssuer, slot.expectedAmount);
  if (!account) throw new CircleFailure("PAYMENT_UNAVAILABLE", "Fund the locked wallet with test XLM and the circle’s test USDC before paying.");
  const reopenedAt = snapshot.round.reopenedAt ? Math.ceil(snapshot.round.reopenedAt.getTime() / 1_000) : null;
  if (reopenedAt !== null && account.closedAt.getTime() < reopenedAt * 1_000) {
    throw new CircleFailure("PAYMENT_UNAVAILABLE", "Stellar is catching up to the reopened window. Try again shortly.");
  }
  if (!await horizon.canReceivePayment(wallet.address, wallet.assetIssuer, slot.expectedAmount)) {
    throw new CircleFailure("PAYMENT_UNAVAILABLE", "The pot needs an authorized Testnet USDC trustline with enough capacity for this payment.");
  }
  return db.transaction(async (tx) => {
    const { round, ...row } = await paymentTarget(tx, userId, circleId, true);
    if (row.slot.id !== slot.id || row.source !== source || row.wallet.address !== wallet.address ||
        row.wallet.assetIssuer !== wallet.assetIssuer || row.slot.expectedAmount !== slot.expectedAmount || row.slot.memo !== slot.memo ||
        round.reopenedAt?.getTime() !== snapshot.round.reopenedAt?.getTime()) {
      throw new CircleFailure("PAYMENT_UNAVAILABLE", "The payment details changed. Try again.");
    }
    const now = new Date();
    if (row.slot.paymentXdr !== slot.paymentXdr || row.slot.paymentExpiresAt?.getTime() !== slot.paymentExpiresAt?.getTime()) {
      if (!slot.paymentXdr && row.slot.paymentXdr && row.slot.paymentExpiresAt && row.slot.paymentExpiresAt > now) {
        return { state: "PREPARED", xdr: row.slot.paymentXdr, address: source };
      }
      throw new CircleFailure("PAYMENT_UNAVAILABLE", "The previous payment changed. Try again.");
    }
    const expiry = Math.floor(Math.min(contributionCutoff(round).getTime(), now.getTime() + paymentLifetimeSeconds * 1_000) / 1_000);
    const start = reopenedAt ?? Math.floor(account.closedAt.getTime() / 1_000);
    if (expiry * 1_000 <= now.getTime() + 10_000 || expiry <= start) {
      throw new CircleFailure("PAYMENT_UNAVAILABLE", "The contribution window is closing.");
    }
    const xdr = new TransactionBuilder(new Account(row.source, account.sequence), { fee: account.fee, networkPassphrase: Networks.TESTNET })
      .addMemo(Memo.text(row.slot.memo))
      .addOperation(Operation.payment({ destination: row.wallet.address, asset: new Asset("USDC", row.wallet.assetIssuer), amount: formatUsdc(row.slot.expectedAmount) }))
      .setTimebounds(start, expiry).build().toXdr();
    await tx.update(roundMembers).set({ paymentXdr: xdr, paymentExpiresAt: new Date(expiry * 1_000) }).where(eq(roundMembers.id, row.slot.id));
    return { state: "PREPARED", xdr, address: row.source };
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
  const slots = await db.select({ xdr: roundMembers.paymentXdr, address: members.destination, round: rounds, paid: contributions.id })
    .from(roundMembers).innerJoin(members, and(eq(members.id, roundMembers.memberId), eq(members.circleId, circleId)))
    .innerJoin(rounds, eq(rounds.id, roundMembers.roundId))
    .leftJoin(contributions, eq(contributions.roundMemberId, roundMembers.id))
    .where(and(eq(rounds.circleId, circleId), eq(members.userId, userId), isNotNull(roundMembers.paymentXdr)))
    .orderBy(desc(rounds.number)).limit(12);
  const slot = slots.find(({ xdr: prepared }) => prepared && hash.equals(Buffer.from(TransactionBuilder.fromXDR(prepared, Networks.TESTNET).hash())));
  if (!slot || !isStellarAccount(slot.address)) {
    throw new CircleFailure("PAYMENT_REJECTED", "The signed transaction does not match your prepared contribution.");
  }
  const key = Keypair.fromPublicKey(slot.address);
  if (!signed.signatures.some((signature) => key.verify(hash, signature.signature))) {
    throw new CircleFailure("PAYMENT_REJECTED", "The signature does not match your circle wallet.");
  }
  const id = hash.toString("hex");
  const now = Date.now();
  const maySubmit = !slot.paid && (slot.round.status === "OPEN" || slot.round.status === "LATE") &&
    now <= contributionCutoff(slot.round).getTime() && Number(signed.timeBounds?.maxTime) * 1_000 > now;
  const submitted = maySubmit ? await horizon.submit(xdr).catch(() => null) : null;
  const receipt = submitted?.hash === id ? submitted : await horizon.transaction(id);
  if (receipt) return { hash: id, confirmed: receipt.successful };
  throw new CircleFailure("PAYMENT_UNAVAILABLE", maySubmit
    ? "Testnet did not confirm this payment. Check status before sending another transfer."
    : "This contribution window is closed or the slot is already paid. Check the existing receipt before sending another transfer.");
}
