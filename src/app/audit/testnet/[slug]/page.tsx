import { TestnetAudit } from "@/components/testnet-audit";

export const dynamic = "force-dynamic";
export const metadata = { title: "Stellar Testnet audit · CirclePot", robots: { index: false, follow: false } };

export default async function TestnetAuditPage({ params, searchParams }: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ before?: string }>;
}) {
  return <TestnetAudit params={params} searchParams={searchParams} />;
}
