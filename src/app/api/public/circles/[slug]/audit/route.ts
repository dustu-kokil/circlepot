import { NextResponse } from "next/server";
import { database } from "@/server/db/runtime";
import { auditSlugSchema, publicTestnetAudit, readAuditCursor } from "@/server/domain/audit/public-audit";

const headers = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" };

export async function GET(request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  if (!auditSlugSchema.safeParse(slug).success || !process.env.DATABASE_URL) {
    return NextResponse.json({ code: "NOT_FOUND" }, { status: 404, headers });
  }
  const value = new URL(request.url).searchParams.get("before");
  const before = value === null ? undefined : readAuditCursor(value);
  if (before === null) return NextResponse.json({ code: "INVALID_CURSOR" }, { status: 400, headers });
  const audit = await publicTestnetAudit(database(), slug, before);
  return audit ? NextResponse.json(audit, { headers }) : NextResponse.json({ code: "NOT_FOUND" }, { status: 404, headers });
}
