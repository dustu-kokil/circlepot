import { Keypair, StrKey } from "@stellar/stellar-sdk";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { appOrigin, authCookieOptions, workspaceConfigured } from "@/server/auth/config";
import { limitWalletSignIn, RateLimitError } from "@/server/auth/rate-limit";
import { workspaceReturnPath } from "@/server/auth/return-path";
import { currentIdentity } from "@/server/auth/session";
import { completeSignInChallenge, issueSignInChallenge, newWalletToken, walletAuthSigner, WalletAuthError } from "@/server/auth/wallet-auth";
import { walletChallengeCookie, walletChallengeLifetime, walletSessionCookie, walletSessionLifetime, walletTokenPattern } from "@/server/auth/wallet-session-cookie";
import { database } from "@/server/db/runtime";
import { readBody, RequestError } from "@/server/domain/circles/http";
import { HorizonTestnet } from "@/server/integrations/stellar/horizon";

const input = z.discriminatedUnion("phase", [
  z.strictObject({ phase: z.literal("challenge"), mode: z.enum(["sign-in", "link"]),
    address: z.string().refine(StrKey.isValidEd25519PublicKey, "Choose a Stellar wallet address.") }),
  z.strictObject({ phase: z.literal("verify"), xdr: z.string().min(1).max(3_000).regex(/^[A-Za-z0-9+/]+={0,2}$/), next: z.string().max(800).optional() }),
]);
const headers = { "Cache-Control": "private, no-store" };
const challengePath = "/api/auth/stellar";

export async function POST(request: Request) {
  try {
    const signer = workspaceConfigured() ? walletAuthSigner() : null;
    if (!signer) throw new WalletAuthError("Wallet sign-in has not been enabled for this deployment.", 503);
    const origin = appOrigin();
    if (request.headers.get("origin") !== origin) throw new WalletAuthError("Open CirclePot to continue.", 403);
    const parsed = input.safeParse(await readBody(request));
    if (!parsed.success) throw new WalletAuthError("The wallet request is invalid.", 400);
    await limitWalletSignIn(database(), request, parsed.data.phase);
    return await walletRequest(signer, new URL(origin).host, parsed.data);
  } catch (error) {
    if (error instanceof RateLimitError) {
      return NextResponse.json({ code: "RATE_LIMITED", message: error.message }, {
        status: 429, headers: { ...headers, "Retry-After": String(error.retryAfter) },
      });
    }
    if (error instanceof RequestError || error instanceof WalletAuthError) {
      return NextResponse.json({ message: error.message }, { status: error.status, headers });
    }
    console.error("Stellar sign-in could not complete", error instanceof Error ? error.name : "UnknownError");
    return NextResponse.json({ message: "Wallet sign-in is temporarily unavailable. Try again." }, { status: 503, headers });
  }
}

async function walletRequest(signer: Keypair, domain: string, body: z.infer<typeof input>) {
  const store = await cookies();
  const identity = await currentIdentity();
  const previous = store.get(walletChallengeCookie)?.value ?? "";
  const cookieOptions = authCookieOptions();
  if (body.phase === "challenge") {
    const linkUserId = body.mode === "link" && identity?.method === "github" ? identity.userId : null;
    if (body.mode === "link" && !linkUserId) throw new WalletAuthError("Sign in with your existing GitHub account before linking a sign-in wallet.", 401);
    if (body.mode === "sign-in" && identity) throw new WalletAuthError("You are already signed in.");
    const browserToken = walletTokenPattern.test(previous) ? previous : newWalletToken();
    const challenge = await issueSignInChallenge(database(), signer, domain, browserToken, body.address, linkUserId);
    store.set(walletChallengeCookie, browserToken, { ...cookieOptions, path: challengePath, maxAge: walletChallengeLifetime, sameSite: "strict" });
    return NextResponse.json(challenge, { headers });
  }
  if (!walletTokenPattern.test(previous) || identity?.method === "wallet") {
    throw new WalletAuthError("Start a new wallet verification from this browser.");
  }
  const horizon = new HorizonTestnet(process.env.STELLAR_HORIZON_URL);
  const verified = await completeSignInChallenge(database(), {
    signer, domain, browserToken: previous, xdr: body.xdr, currentUserId: identity?.userId ?? null,
    canSignIn: (address) => horizon.canAuthenticate(address),
  });
  store.set(walletChallengeCookie, "", { ...cookieOptions, path: challengePath, maxAge: 0, sameSite: "strict" });
  if (verified.token) store.set(walletSessionCookie, verified.token, { ...cookieOptions, path: "/", maxAge: walletSessionLifetime });
  return NextResponse.json({ next: workspaceReturnPath(body.next) }, { headers });
}
