import { Suspense } from "react";
import { PublicFrame } from "@/components/public-frame";
import { ContractProof } from "@/components/contract-proof";
import { SystemStatus } from "@/components/system-status";
import { WorkspaceTabs } from "@/components/workspace-ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Proof & status · CirclePot" };
const tabs = [{ id: "contract", label: "Contract proof" }, { id: "status", label: "System status" }] as const;

export default async function ProofAndStatusPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  const selected = tab === "status" ? "status" : "contract";
  return (
    <PublicFrame>
      <div className="proof-tabs"><WorkspaceTabs path="/proof" selected={selected} tabs={tabs} /></div>
      {selected === "status" ? (
        <Suspense fallback={<div className="site-intro" role="status"><h1>System status.</h1><p>Checking services…</p></div>}>
          <SystemStatus />
        </Suspense>
      ) : <ContractProof />}
    </PublicFrame>
  );
}
