import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { Keypair, Networks, Transaction, TransactionBuilder } from "@stellar/stellar-sdk";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import * as schema from "../src/server/db/schema.ts";
import { completeSignInChallenge, findWalletSession, issueSignInChallenge, newWalletToken, revokeWalletSessions } from "../src/server/auth/wallet-auth.ts";
import { HorizonTestnet } from "../src/server/integrations/stellar/horizon.ts";

test("Stellar wallet sign-in preserves linked accounts and revokes opaque sessions", async () => {
  const engine = new PGlite();
  try {
    const db = drizzle(engine, { schema });
    await engine.exec("CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY);");
    await migrate(db, { migrationsFolder: "./drizzle" });
    const domain = "127.0.0.1:3000";
    const signer = Keypair.random();
    const wallet = Keypair.random();
    const browserToken = newWalletToken();
    const address = wallet.publicKey();
    const attempt = { domain, signer, browserToken, currentUserId: null as string | null, canSignIn: async () => true };
    const signed = (xdr: string, key: Keypair, network: string = Networks.TESTNET) => {
      const envelope = TransactionBuilder.fromXDR(xdr, network);
      assert.ok(envelope instanceof Transaction);
      assert.equal(envelope.sequence, "0");
      envelope.sign(key);
      return envelope.toXdr();
    };
    const legacyId = randomUUID();
    await db.insert(schema.profiles).values({ userId: legacyId, testnetAddress: address, createdAt: new Date() });

    const first = await issueSignInChallenge(db, signer, domain, browserToken, address, null);
    const proof = signed(first.xdr, wallet);
    await assert.rejects(completeSignInChallenge(db, { ...attempt, xdr: first.xdr }), /signature does not match/);
    await assert.rejects(completeSignInChallenge(db, { ...attempt, browserToken: newWalletToken(), xdr: proof }), /this browser/);
    await assert.rejects(completeSignInChallenge(db, { ...attempt, xdr: signed(first.xdr, wallet, Networks.PUBLIC) }), /signature does not match/);
    await assert.rejects(completeSignInChallenge(db, { ...attempt, domain: "other.example", xdr: proof }), /signature does not match/);
    await assert.rejects(completeSignInChallenge(db, { ...attempt, xdr: signed(first.xdr, Keypair.random()) }), /signature does not match/);
    await assert.rejects(completeSignInChallenge(db, { ...attempt, xdr: proof, canSignIn: async () => false }), /signing configuration/);
    await assert.rejects(completeSignInChallenge(db, { ...attempt, xdr: proof }), /Sign in with GitHub first/);
    await db.update(schema.walletLoginChallenges).set({ expiresAt: new Date(0) });
    await assert.rejects(completeSignInChallenge(db, { ...attempt, xdr: proof }), /this browser/);

    const linking = await issueSignInChallenge(db, signer, domain, browserToken, address, legacyId);
    const linkedProof = signed(linking.xdr, wallet);
    await assert.rejects(completeSignInChallenge(db, { ...attempt, xdr: linkedProof }), /this browser/);
    const linked = await completeSignInChallenge(db, { ...attempt, currentUserId: legacyId, xdr: linkedProof });
    assert.deepEqual(linked, { userId: legacyId, token: null });

    const next = await issueSignInChallenge(db, signer, domain, browserToken, address, null);
    const login = { ...attempt, xdr: signed(next.xdr, wallet) };
    const results = await Promise.allSettled([completeSignInChallenge(db, login), completeSignInChallenge(db, login)]);
    const success = results.find((result) => result.status === "fulfilled");
    assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
    assert.ok(success?.value.token);
    assert.equal(success.value.userId, legacyId);
    assert.equal(await findWalletSession(db, success.value.token), legacyId);
    const replacement = Keypair.random();
    const swap = await issueSignInChallenge(db, signer, domain, browserToken, replacement.publicKey(), legacyId);
    await completeSignInChallenge(db, { ...attempt, currentUserId: legacyId, xdr: signed(swap.xdr, replacement) });
    assert.equal(await findWalletSession(db, success.value.token), null);
    const replacementLogin = await issueSignInChallenge(db, signer, domain, browserToken, replacement.publicKey(), null);
    const recovered = await completeSignInChallenge(db, { ...attempt, xdr: signed(replacementLogin.xdr, replacement) });
    assert.equal(recovered.userId, legacyId);
    await revokeWalletSessions(db, { userId: legacyId });
    assert.equal(await findWalletSession(db, recovered.token!), null);

    const newcomer = Keypair.random();
    const fresh = await issueSignInChallenge(db, signer, domain, browserToken, newcomer.publicKey(), null);
    const account = await completeSignInChallenge(db, { ...attempt, xdr: signed(fresh.xdr, newcomer) });
    const [profile] = await db.select().from(schema.profiles).where(eq(schema.profiles.userId, account.userId));
    assert.equal(profile.testnetAddress, newcomer.publicKey());
    assert.equal(await findWalletSession(db, account.token!), account.userId);
    await db.update(schema.walletSessions).set({ expiresAt: new Date(0) }).where(eq(schema.walletSessions.userId, account.userId));
    assert.equal(await findWalletSession(db, account.token!), null);
  } finally {
    await engine.close();
  }
});

test("wallet authentication requires the account key to meet Testnet signing thresholds", async () => {
  const address = Keypair.random().publicKey();
  let weight = 0;
  let funded = true;
  const horizon = new HorizonTestnet("https://testnet.fixture", async (input) => {
    const path = new URL(input.toString()).pathname;
    if (path === "/") return Response.json({ network_passphrase: Networks.TESTNET, history_latest_ledger: 100, history_elder_ledger: 1 });
    if (path === "/ledgers/100") return Response.json({
      sequence: 100, hash: "a".repeat(64), closed_at: new Date().toISOString(), base_reserve_in_stroops: 5_000_000, base_fee_in_stroops: 100,
    });
    assert.equal(path, `/accounts/${address}`);
    return funded ? Response.json({ account_id: address, thresholds: { med_threshold: 2 },
      signers: [{ key: address, weight, type: "ed25519_public_key" }] }) : new Response(null, { status: 404 });
  });
  assert.equal(await horizon.canAuthenticate(address), false);
  weight = 1;
  assert.equal(await horizon.canAuthenticate(address), false);
  weight = 2;
  assert.equal(await horizon.canAuthenticate(address), true);
  funded = false;
  assert.equal(await horizon.canAuthenticate(address), true);
});
