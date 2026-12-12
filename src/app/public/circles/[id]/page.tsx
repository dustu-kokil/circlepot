import { and, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { TestnetAudit } from "@/components/testnet-audit";
import { database } from "@/server/db/runtime";
import { circles } from "@/server/db/schema";
import { circleIdSchema } from "@/server/domain/circles/rules";

export const dynamic = "force-dynamic";
export const metadata = { title: "Public circle audit · CirclePot", robots: { index: false, follow: false } };

export default async function ListedAuditPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ before?: string }> }) {
  const { id } = await params;
  if (!circleIdSchema.safeParse(id).success || !process.env.DATABASE_URL) notFound();
  const [circle] = await database().select({ slug: circles.auditSlug }).from(circles)
    .where(and(eq(circles.id, id), eq(circles.auditListed, true), eq(circles.mode, "TESTNET")));
  if (!circle) notFound();
  return <TestnetAudit params={Promise.resolve({ slug: circle.slug })} searchParams={searchParams} listedPath={`/public/circles/${id}`} />;
}
