import { NextResponse } from "next/server";
import { formatUsdc } from "@/lib/stellar-amount";
import { currentUserId } from "@/server/auth/session";
import { limitHorizonRequest, RateLimitError } from "@/server/auth/rate-limit";
import { database } from "@/server/db/runtime";
import { linkedWallet } from "@/server/domain/workspace/wallet";
import { HorizonTestnet, testnetAssetIssuer } from "@/server/integrations/stellar/horizon";

const headers = { "Cache-Control": "private, no-store" };
const cacheLifetime = 5_000;
const cacheCapacity = 128;
type Balance = Awaited<ReturnType<HorizonTestnet["accountBalances"]>>;
const balances = new Map<string, { value: Balance; expiresAt: number }>();

async function readBalance(address: string, issuer: string, signal: AbortSignal) {
  const key = `${issuer}:${address}`;
  const previous = balances.get(key);
  if (previous && previous.expiresAt > Date.now()) return previous.value;
  const value = await new HorizonTestnet(process.env.STELLAR_HORIZON_URL).accountBalances(address, issuer, signal);
  balances.delete(key);
  if (balances.size >= cacheCapacity) {
    const oldest = balances.keys().next().value;
    if (oldest !== undefined) balances.delete(oldest);
  }
  balances.set(key, { value, expiresAt: Date.now() + cacheLifetime });
  return value;
}

export async function GET(request: Request) {
  try {
    const userId = await currentUserId();
    if (!userId) return NextResponse.json({ status: "sign-in-required" }, { headers, status: 401 });
    const db = database();
    const address = await linkedWallet(db, userId);
    if (!address) return NextResponse.json({ status: "unconnected" }, { headers, status: 404 });
    await limitHorizonRequest(db, "wallet-balance", userId);
    const issuer = testnetAssetIssuer();
    const balance = await readBalance(address, issuer, request.signal);
    return NextResponse.json(balance ? {
      status: "ready",
      xlm: formatUsdc(balance.xlm),
      usdc: balance.usdc === null ? null : formatUsdc(balance.usdc),
      issuer,
    } : { status: "unfunded" }, { headers });
  } catch (error) {
    if (error instanceof RateLimitError) {
      return NextResponse.json({ status: "rate-limited" }, { headers: { ...headers, "Retry-After": String(error.retryAfter) }, status: 429 });
    }
    return NextResponse.json({ status: "unavailable" }, { headers, status: 503 });
  }
}
