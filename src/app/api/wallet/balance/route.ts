import { NextResponse } from "next/server";
import { formatUsdc } from "@/lib/stellar-amount";
import { currentUserId } from "@/server/auth/session";
import { database } from "@/server/db/runtime";
import { linkedWallet } from "@/server/domain/workspace/wallet";
import { HorizonTestnet, testnetAssetIssuer } from "@/server/integrations/stellar/horizon";

const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  try {
    const userId = await currentUserId();
    if (!userId) return NextResponse.json({ status: "sign-in-required" }, { headers, status: 401 });
    const address = await linkedWallet(database(), userId);
    if (!address) return NextResponse.json({ status: "unconnected" }, { headers, status: 404 });
    const balance = await new HorizonTestnet(process.env.STELLAR_HORIZON_URL).accountBalances(address, testnetAssetIssuer(), request.signal);
    return NextResponse.json(balance ? {
      status: "ready",
      xlm: formatUsdc(balance.xlm),
      usdc: balance.usdc === null ? null : formatUsdc(balance.usdc),
    } : { status: "unfunded" }, { headers });
  } catch {
    return NextResponse.json({ status: "unavailable" }, { headers, status: 503 });
  }
}
