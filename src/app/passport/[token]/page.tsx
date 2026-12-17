import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PublicFrame } from "@/components/public-frame";
import { LoadingSkeleton } from "@/components/loading-skeleton";
import { formatUsdc } from "@/lib/stellar-amount";
import { database } from "@/server/db/runtime";
import { profiles } from "@/server/db/schema";
import { workspaceOverview, workspaceTotals } from "@/server/domain/workspace/overview";

export const dynamic = "force-dynamic";
export const metadata = { title: "Shared savings passport · CirclePot", robots: { index: false, follow: false } };

export default async function PassportPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[a-f0-9]{48}$/.test(token) || !process.env.DATABASE_URL) notFound();
  const db = database();
  const [profile] = await db.select({ userId: profiles.userId }).from(profiles).where(eq(profiles.passportSlug, token));
  if (!profile) notFound();
  return (
    <PublicFrame>
      <div className="site-intro"><p className="site-network"><span /> Stellar Testnet</p><h1>Savings passport</h1><p>A member-shared summary of confirmed Testnet contributions.</p></div>
      <Suspense fallback={<LoadingSkeleton label="Loading savings totals…" layout="grid" />}>
        <PassportMetrics userId={profile.userId} />
      </Suspense>
    </PublicFrame>
  );
}

async function PassportMetrics({ userId }: { userId: string }) {
  const totals = workspaceTotals(await workspaceOverview(database(), userId));
  return (
      <dl className="desk-metrics">
        <div><dt>Circles completed</dt><dd>{totals.completed}</dd></div>
        <div><dt>On-time payments</dt><dd>{totals.contributions > 0 ? `${Math.round(totals.onTime * 100 / totals.contributions)}%` : "—"}</dd></div>
        <div><dt>Total saved</dt><dd>{formatUsdc(totals.saved)} USDC</dd></div>
      </dl>
  );
}
