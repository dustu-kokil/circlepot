import { NextResponse } from "next/server";
import { publicCheckHistory, publicRuntimeStatus } from "@/server/domain/release/status";

export const dynamic = "force-dynamic";

export async function GET() {
  const [status, history] = await Promise.all([publicRuntimeStatus(), publicCheckHistory()]);
  return NextResponse.json({ ...status, history }, { headers: { "Cache-Control": "no-store" } });
}
