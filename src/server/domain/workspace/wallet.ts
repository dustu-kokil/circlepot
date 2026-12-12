import { randomBytes } from "node:crypto";
import { Keypair, StrKey } from "@stellar/stellar-sdk";
import { and, eq, gt } from "drizzle-orm";
import { z } from "zod";
import type { CircleDatabase } from "../../db/runtime.ts";
import { profiles, walletIdentities } from "../../db/schema.ts";
import { CircleFailure } from "../circles/rules.ts";

const addressSchema = z.string().refine(StrKey.isValidEd25519PublicKey, "Select a Stellar account.");
export const walletChallengeInput = z.strictObject({ address: addressSchema });
export const walletProofInput = walletChallengeInput.extend({ signature: z.string().regex(/^[A-Za-z0-9+/]{86}==$/) });

export async function issueWalletChallenge(db: CircleDatabase, userId: string, address: string, origin: string) {
  const now = new Date();
  const expires = new Date(now.getTime() + 5 * 60_000);
  const challenge = [
    "CirclePot Stellar Testnet wallet verification",
    origin,
    `Account: ${address}`,
    `User: ${userId}`,
    `Expires: ${expires.toISOString()}`,
    `Nonce: ${randomBytes(32).toString("hex")}`,
  ].join("\n");
  const state = { walletChallenge: challenge, walletChallengeExpiresAt: expires };
  await db.insert(profiles).values({ userId, createdAt: now, ...state }).onConflictDoUpdate({ target: profiles.userId, set: state });
  return { challenge };
}

export async function verifyWalletChallenge(db: CircleDatabase, userId: string, address: string, signature: string) {
  const [profile] = await db.select({ challenge: profiles.walletChallenge }).from(profiles).where(eq(profiles.userId, userId));
  const challenge = profile?.challenge;
  if (!challenge || challenge.split("\n")[2] !== `Account: ${address}`) {
    throw new CircleFailure("WALLET_PROOF_INVALID", "Start a new wallet verification and sign its request.");
  }
  if (!Keypair.fromPublicKey(address).verifyMessage(challenge, Buffer.from(signature, "base64"))) {
    throw new CircleFailure("WALLET_PROOF_INVALID", "This signature does not match the selected wallet.");
  }
  const [linked] = await db.update(profiles)
    .set({ testnetAddress: address, walletChallenge: null, walletChallengeExpiresAt: null })
    .where(and(eq(profiles.userId, userId), eq(profiles.walletChallenge, challenge), gt(profiles.walletChallengeExpiresAt, new Date())))
    .returning({ address: profiles.testnetAddress });
  if (!linked) throw new CircleFailure("WALLET_PROOF_INVALID", "The verification expired. Start a new request.");
  return { address };
}

export async function linkedWallet(db: Pick<CircleDatabase, "select">, userId: string) {
  const [profile] = await db.select({ address: profiles.testnetAddress, signInAddress: walletIdentities.address })
    .from(profiles).leftJoin(walletIdentities, eq(walletIdentities.userId, profiles.userId)).where(eq(profiles.userId, userId));
  return profile?.address ?? profile?.signInAddress ?? null;
}
