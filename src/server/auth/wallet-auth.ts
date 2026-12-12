import { createHash, randomBytes, randomUUID } from "node:crypto";
import { Keypair, Networks, StrKey, Transaction, TransactionBuilder, WebAuth } from "@stellar/stellar-sdk";
import { and, eq, gt, isNull, lt, ne, sql } from "drizzle-orm";
import type { CircleDatabase, CircleTransaction } from "../db/runtime.ts";
import { profiles, walletIdentities, walletLoginChallenges, walletSessions } from "../db/schema.ts";
import { walletChallengeLifetime, walletSessionLifetime, walletTokenPattern } from "./wallet-session-cookie.ts";

export class WalletAuthError extends Error {
  readonly status: number;

  constructor(message: string, status = 409) {
    super(message);
    this.status = status;
  }
}

export function walletAuthSigner() {
  const seed = process.env.STELLAR_AUTH_SIGNING_SEED;
  return seed && StrKey.isValidEd25519SecretSeed(seed) ? Keypair.fromSecret(seed) : null;
}

const hash = (value: string) => createHash("sha256").update(value).digest("hex");
export const newWalletToken = () => randomBytes(32).toString("hex");
const digest = (transaction: Transaction) => Buffer.from(transaction.hash()).toString("hex");

export async function issueSignInChallenge(
  db: CircleDatabase, signer: Keypair, domain: string, browserToken: string, address: string, linkUserId: string | null,
) {
  if (address === signer.publicKey()) throw new WalletAuthError("Choose your own Stellar wallet.", 400);
  const xdr = WebAuth.buildChallengeTx(signer, address, domain, walletChallengeLifetime, Networks.TESTNET, domain);
  const challenge = TransactionBuilder.fromXDR(xdr, Networks.TESTNET);
  if (!(challenge instanceof Transaction) || !challenge.timeBounds) throw new Error("Could not build the wallet challenge.");
  const state = {
    transactionHash: digest(challenge), address, linkUserId,
    expiresAt: new Date(Number(challenge.timeBounds.maxTime) * 1_000),
  };
  await db.insert(walletLoginChallenges).values({ browserHash: hash(browserToken), ...state })
    .onConflictDoUpdate({ target: walletLoginChallenges.browserHash, set: state });
  return { xdr };
}

async function resolveWalletUser(tx: CircleTransaction, address: string, linkUserId: string | null) {
  // Serialize attempts to claim the same address, including the first sign-in.
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${address}, 0))`);
  const [identity] = await tx.select({ userId: walletIdentities.userId }).from(walletIdentities).where(eq(walletIdentities.address, address)).for("update");
  if (identity) {
    if (linkUserId && linkUserId !== identity.userId) throw new WalletAuthError("This wallet already signs in to a different CirclePot account.");
    return identity.userId;
  }
  const [legacy] = await tx.select({ userId: profiles.userId }).from(profiles).where(and(
    eq(profiles.testnetAddress, address), linkUserId ? ne(profiles.userId, linkUserId) : undefined,
  )).limit(1);
  if (legacy) throw new WalletAuthError(linkUserId ? "This wallet is already associated with another profile." : "Sign in with GitHub first, then enable wallet sign-in from Profile.");

  const userId = linkUserId ?? randomUUID();
  const now = new Date();
  await tx.insert(profiles).values({ userId, createdAt: now, testnetAddress: address }).onConflictDoNothing();
  if (linkUserId) {
    // Lock the profile before replacing its sign-in address. The payout address stays separate.
    await tx.select({ userId: profiles.userId }).from(profiles).where(eq(profiles.userId, userId)).for("update");
    const [replaced] = await tx.update(walletIdentities).set({ address, createdAt: now })
      .where(eq(walletIdentities.userId, userId)).returning({ userId: walletIdentities.userId });
    if (replaced) {
      await tx.update(walletSessions).set({ revokedAt: now })
        .where(and(eq(walletSessions.userId, userId), isNull(walletSessions.revokedAt)));
      return userId;
    }
  }
  const [linked] = await tx.insert(walletIdentities).values({ address, userId, createdAt: now }).onConflictDoNothing().returning({ userId: walletIdentities.userId });
  if (!linked) throw new WalletAuthError("This CirclePot account already has a sign-in wallet.");
  return userId;
}

export async function completeSignInChallenge(db: CircleDatabase, input: {
  signer: Keypair; domain: string; browserToken: string; xdr: string; currentUserId: string | null;
  canSignIn: (address: string) => Promise<boolean>;
}) {
  const browserHash = hash(input.browserToken);
  const [state] = await db.select().from(walletLoginChallenges)
    .where(and(eq(walletLoginChallenges.browserHash, browserHash), gt(walletLoginChallenges.expiresAt, new Date())));
  if (!state || state.linkUserId !== input.currentUserId) throw new WalletAuthError("Start a new wallet verification from this browser.");
  try {
    const tx = TransactionBuilder.fromXDR(input.xdr, Networks.TESTNET);
    if (!(tx instanceof Transaction) || digest(tx) !== state.transactionHash) throw new Error("Challenge mismatch");
    WebAuth.verifyChallengeTxSigners(input.xdr, input.signer.publicKey(), Networks.TESTNET, [state.address], input.domain, input.domain);
  } catch {
    throw new WalletAuthError("This signature does not match the Stellar Testnet sign-in request.", 401);
  }
  if (!await input.canSignIn(state.address)) throw new WalletAuthError("This account requires a different signing configuration to sign in.");

  return db.transaction(async (tx) => {
    const [consumed] = await tx.delete(walletLoginChallenges).where(and(eq(walletLoginChallenges.browserHash, browserHash),
      eq(walletLoginChallenges.transactionHash, state.transactionHash), gt(walletLoginChallenges.expiresAt, new Date())))
      .returning({ browserHash: walletLoginChallenges.browserHash });
    if (!consumed) throw new WalletAuthError("This sign-in request has expired or already completed.");
    const userId = await resolveWalletUser(tx, state.address, state.linkUserId);
    const token = state.linkUserId ? null : newWalletToken();
    if (token) await tx.insert(walletSessions).values({ tokenHash: hash(token), userId, expiresAt: new Date(Date.now() + walletSessionLifetime * 1_000) });
    return { userId, token };
  });
}

export async function findWalletSession(db: CircleDatabase, token: string | undefined) {
  if (!token || !walletTokenPattern.test(token)) return null;
  const [session] = await db.select({ userId: walletSessions.userId }).from(walletSessions).where(and(
    eq(walletSessions.tokenHash, hash(token)), isNull(walletSessions.revokedAt), gt(walletSessions.expiresAt, new Date()),
  ));
  return session?.userId ?? null;
}

export async function revokeWalletSessions(db: CircleDatabase, identity: { token: string } | { userId: string }) {
  await db.update(walletSessions).set({ revokedAt: new Date() }).where(and(isNull(walletSessions.revokedAt),
    "token" in identity ? eq(walletSessions.tokenHash, hash(identity.token)) : eq(walletSessions.userId, identity.userId),
  ));
}

export async function pruneWalletAuth(db: CircleDatabase, now = new Date()) {
  await db.delete(walletLoginChallenges).where(lt(walletLoginChallenges.expiresAt, now));
  await db.delete(walletSessions).where(lt(walletSessions.expiresAt, now));
}
