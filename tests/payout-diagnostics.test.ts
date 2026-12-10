import assert from "node:assert/strict";
import test from "node:test";
import { Account, Asset, Keypair, Memo, Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { verifySandboxQuote } from "../src/server/integrations/gaian/sandbox-quote.ts";
import { circleTestnetIssuer as issuer } from "../src/server/integrations/stellar/horizon.ts";
import { inspectPayoutEnvelope, payoutEnvelopeInput } from "../src/server/integrations/stellar/payout-envelope.ts";

const payerKey = Keypair.random();
const payer = payerKey.publicKey();
const destination = Keypair.random().publicKey();
const now = new Date("2026-12-10T10:00:00Z");
const ends = Math.floor(now.getTime() / 1_000) + 80;
const memo = "gaian-order-42";
const asset = new Asset("USDC", issuer);

function transaction(options: { amount?: string; account?: string; fee?: string; memo?: string; asset?: Asset; extra?: boolean; network?: string } = {}) {
  const builder = new TransactionBuilder(new Account(payer, "41"), {
    fee: options.fee ?? "100", networkPassphrase: options.network ?? Networks.TESTNET,
  }).addMemo(Memo.text(options.memo ?? memo)).setTimebounds(0, ends)
    .addOperation(Operation.payment({ destination: options.account ?? destination, amount: options.amount ?? "20", asset: options.asset ?? asset }));
  if (options.extra) builder.addOperation(Operation.payment({ destination, amount: "1", asset }));
  return builder.build();
}

function inspection(unsignedXdr: string) {
  return payoutEnvelopeInput.parse({
    unsignedXdr, payer, destination, issuer, memo, orderAmount: "20", approvedCap: "20",
    nextSequence: "42", maxFeeStroops: 200, orderExpiresAt: new Date((ends + 10) * 1_000).toISOString(),
  });
}

test("envelope inspection binds one precise payment and verifies the testnet signature", () => {
  const input = inspection(transaction().toXdr());
  const expected = inspectPayoutEnvelope(input, now);
  assert.equal(expected.signatureVerified, false);
  assert.match(expected.testnetHash, /^[a-f0-9]{64}$/);
  const signed = transaction();
  signed.sign(payerKey);
  assert.deepEqual(inspectPayoutEnvelope({ ...input, signedXdr: signed.toXdr() }, now), { ...expected, signatureVerified: true });
  const mainnet = transaction({ network: Networks.PUBLIC });
  mainnet.sign(payerKey);
  assert.throws(() => inspectPayoutEnvelope({ ...input, signedXdr: mainnet.toXdr() }, now), /testnet payer signature/);
  const altered = transaction({ amount: "20.01" });
  altered.sign(payerKey);
  assert.throws(() => inspectPayoutEnvelope({ ...input, signedXdr: altered.toXdr() }, now), /match the validated transaction/);
});

test("envelope inspection rejects other assets, memos, amounts, fees, expiry and extra operations", () => {
  for (const invalid of [
    transaction({ asset: Asset.native() }), transaction({ memo: "another-order" }),
    transaction({ amount: "20.01" }), transaction({ fee: "201" }),
    transaction({ extra: true }), transaction({ account: Keypair.random().publicKey() }),
  ]) assert.throws(() => inspectPayoutEnvelope(inspection(invalid.toXdr()), now));
  const valid = inspection(transaction().toXdr());
  assert.throws(() => inspectPayoutEnvelope({ ...valid, approvedCap: "19" }, now), /approved debit ceiling/);
  assert.throws(() => inspectPayoutEnvelope({ ...valid, nextSequence: "43" }, now), /sequence/);
  assert.throws(() => inspectPayoutEnvelope(valid, new Date((ends - 10) * 1_000)), /active order window/);
});

test("Gaian diagnostic uses the signed sandbox quote endpoint and enforces quote bounds", async () => {
  const credentials = { apiKey: "fixture-key", secretKey: "fixture-secret", userId: "fixture-id" };
  const quote = {
    chainId: 148, fiatCurrency: "VND", fiatAmount: 250_000, settlementCurrency: "USDC",
    settlementAmount: "10.125", expiresAt: new Date(Date.now() + 60_000).toISOString(),
  };
  let response = quote;
  const fetcher: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    assert.equal(url.origin, "https://sandbox.gaian.network");
    assert.equal(url.pathname, "/api/v2/quote");
    assert.equal(init?.method, "POST");
    assert.equal(init?.redirect, "error");
    const body = JSON.parse(String(init?.body));
    assert.equal(body.fromAddress, payer);
    assert.equal(body.chainId, 148);
    assert.equal(body.amount, 250_000);
    assert.ok(new Headers(init?.headers).get("X-Gaian-Signature"));
    return Response.json({ success: true, requestId: "fixture", data: response });
  };
  const request = { payer, localAmount: 250_000, approvedCap: "11" };
  assert.equal((await verifySandboxQuote(credentials, request, fetcher)).usdcDebit, "10.125");
  await assert.rejects(verifySandboxQuote(credentials, { ...request, approvedCap: "10" }, fetcher), /approved terms/);
  response = { ...quote, expiresAt: new Date(Date.now() - 1_000).toISOString() };
  await assert.rejects(verifySandboxQuote(credentials, request, fetcher), /already expired/);
  response = { ...quote, chainId: 8453 };
  await assert.rejects(verifySandboxQuote(credentials, request, fetcher), /compatible Stellar sandbox quote/);
});
