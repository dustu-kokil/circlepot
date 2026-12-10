import { Keypair, MemoText, Networks, Transaction, TransactionBuilder } from "@stellar/stellar-sdk";
import { z } from "zod";
import { parseUsdc } from "../../../lib/stellar-amount.ts";
import { isStellarAccount } from "./horizon.ts";

const stellarAccount = z.string().refine(isStellarAccount, "Expected a Stellar G-address.");
const usdc = z.string().refine((value) => parseUsdc(value) !== null, "Expected a positive decimal USDC amount.");
const envelope = z.string().min(1).max(4_096).regex(/^[A-Za-z0-9+/]+={0,2}$/);

export const payoutEnvelopeInput = z.strictObject({
  unsignedXdr: envelope,
  signedXdr: envelope.optional(),
  payer: stellarAccount,
  destination: stellarAccount,
  issuer: stellarAccount,
  orderAmount: usdc,
  approvedCap: usdc,
  memo: z.string().min(1).refine((value) => Buffer.byteLength(value) <= 28, "A Stellar text memo is at most 28 bytes."),
  nextSequence: z.string().regex(/^[1-9]\d{0,18}$/),
  maxFeeStroops: z.number().int().positive().max(4_294_967_295),
  orderExpiresAt: z.iso.datetime({ offset: true }),
});

type Input = z.output<typeof payoutEnvelopeInput>;

function readTransaction(xdr: string) {
  let tx;
  try {
    tx = TransactionBuilder.fromXDR(xdr, Networks.TESTNET);
  } catch {
    throw new Error("The envelope is invalid.");
  }
  if (!(tx instanceof Transaction) || tx.toEnvelope().type !== "envelopeTypeTx" || tx.toXdr() !== xdr) {
    throw new Error("Only a canonical Stellar transaction envelope is supported.");
  }
  return tx;
}

export function inspectPayoutEnvelope(input: Input, now = new Date()) {
  const tx = readTransaction(input.unsignedXdr);
  const orderAmount = parseUsdc(input.orderAmount);
  const approvedCap = parseUsdc(input.approvedCap);
  if (orderAmount === null || approvedCap === null || orderAmount > approvedCap) {
    throw new Error("The order amount exceeds the approved debit ceiling.");
  }
  if (tx.signatures.length !== 0 || tx.source !== input.payer || tx.sequence !== input.nextSequence) {
    throw new Error("The unsigned envelope source, sequence, or signatures do not match the order.");
  }
  if (BigInt(tx.fee) < 1n || BigInt(tx.fee) > BigInt(input.maxFeeStroops)) {
    throw new Error("The network fee exceeds the allowed bound.");
  }
  if (tx.tx.ext.type !== "v0" || tx.ledgerBounds || tx.minAccountSequence ||
      tx.minAccountSequenceAge || tx.minAccountSequenceLedgerGap || tx.extraSigners?.length) {
    throw new Error("The envelope contains unsupported extensions or preconditions.");
  }
  const latest = tx.timeBounds && BigInt(tx.timeBounds.maxTime);
  const current = BigInt(Math.floor(now.getTime() / 1_000));
  const expiry = BigInt(Math.floor(Date.parse(input.orderExpiresAt) / 1_000));
  if (!tx.timeBounds || !latest || latest <= current + 15n || latest > expiry || BigInt(tx.timeBounds.minTime) > current) {
    throw new Error("The transaction must be valid now and expire within the active order window.");
  }
  const memo = tx.memo;
  const memoBytes = typeof memo.value === "string" ? Buffer.from(memo.value) : memo.value;
  if (memo.type !== MemoText || !(memoBytes instanceof Uint8Array) || !Buffer.from(memoBytes).equals(Buffer.from(input.memo))) {
    throw new Error("The transaction memo does not match the order.");
  }
  const [payment] = tx.operations;
  if (tx.operations.length !== 1 || payment?.type !== "payment" ||
      (payment.source !== undefined && payment.source !== input.payer) || payment.destination !== input.destination ||
      payment.asset.getCode() !== "USDC" || payment.asset.getIssuer() !== input.issuer ||
      parseUsdc(payment.amount) !== orderAmount || input.destination === input.payer) {
    throw new Error("The envelope does not contain exactly the approved USDC payment.");
  }

  const hash = Buffer.from(tx.hash());
  if (input.signedXdr) {
    const signed = readTransaction(input.signedXdr);
    const [signature] = signed.signatures;
    const signer = Keypair.fromPublicKey(input.payer);
    if (signed.signatures.length !== 1 || !signature || !hash.equals(Buffer.from(signed.hash())) ||
        !Buffer.from(signature.hint.toXdrObject()).equals(Buffer.from(signer.signatureHint())) ||
        !signer.verify(hash, signature.signature)) {
      throw new Error("The signed envelope must match the validated transaction and the testnet payer signature.");
    }
  }
  return { testnetHash: hash.toString("hex"), signatureVerified: Boolean(input.signedXdr) };
}
