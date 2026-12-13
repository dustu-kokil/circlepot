import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { database } from "@/server/db/runtime";
import { demoStorageMode } from "@/server/db/demo-persistence";
import { runObservedTick } from "@/server/domain/release/observation";
import { HorizonTestnet } from "@/server/integrations/stellar/horizon";
import { pruneWalletAuth } from "@/server/auth/wallet-auth";
import { pruneRateLimits } from "@/server/auth/rate-limit";

export const runtime = "nodejs";
export const maxDuration = 30;
const headers = { "Cache-Control": "no-store" };

function fingerprint(value: string) {
  return createHash("sha256").update(value).digest();
}

export async function POST(request: Request) {
  const key = process.env.JOB_TICK_SECRET;
  if (!key || key.length < 32 || !process.env.DATABASE_URL) return NextResponse.json({ code: "TICK_UNAVAILABLE" }, { status: 503, headers });
  if (!timingSafeEqual(fingerprint(request.headers.get("authorization") ?? ""), fingerprint(`Bearer ${key}`))) {
    return NextResponse.json({ code: "UNAUTHORIZED" }, { status: 401, headers });
  }
  const stellar = new HorizonTestnet(process.env.STELLAR_HORIZON_URL);
  if (process.env.STELLAR_AUTH_SIGNING_SEED) await pruneWalletAuth(database());
  await pruneRateLimits(database());
  return NextResponse.json(await runObservedTick(database(), stellar, "SCHEDULED_TICK", demoStorageMode() === "postgres"), { headers });
}
