import { NextResponse } from "next/server";
import { publicRuntimeStatus } from "@/server/domain/release/status";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(await publicRuntimeStatus(), { headers: { "Cache-Control": "no-store" } });
}
