import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { Suspense } from "react";
import { PayoutVoteActions } from "@/components/payout-vote-actions";
import { StellarPayoutTerms } from "@/components/stellar-payout-terms";
import { WorkspaceEmpty, WorkspaceHeading, WorkspaceTabs } from "@/components/workspace-ui";
import { LoadingSkeleton } from "@/components/loading-skeleton";
import { formatUsdc } from "@/lib/stellar-amount";
import { testnetTransactionUrl } from "@/lib/testnet-links";
import { requirePageUser } from "@/server/auth/session";
import { getWorkspaceApprovals } from "@/server/db/workspace";
import { isWaitingForMyVote } from "@/server/domain/workspace/approvals";

const tabs = [{ id: "waiting", label: "Waiting for me" }, { id: "approved", label: "Approved by me" }, { id: "completed", label: "Completed" }] as const;
const statusLabel = { AWAITING_APPROVAL: "Voting open", APPROVED: "Approved", DECLINED: "Declined", BLOCKED: "Settlement held", SETTLED: "Testnet payout confirmed" };
const number = new Intl.NumberFormat("en");

export default async function ApprovalsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const userId = await requirePageUser("/approvals");
  const { tab: requested } = await searchParams;
  const selected = tabs.find(({ id }) => id === requested)?.id ?? tabs[0].id;
  return (
    <>
      <WorkspaceHeading title="Approvals" description="Review payout terms and record your vote." />
      <WorkspaceTabs path="/approvals" selected={selected} tabs={tabs} />
      <Suspense key={selected} fallback={<LoadingSkeleton label="Loading approvals…" layout="rows" />}>
        <ApprovalList userId={userId} selected={selected} />
      </Suspense>
    </>
  );
}

async function ApprovalList({ userId, selected }: { userId: string; selected: typeof tabs[number]["id"] }) {
  const rows = (await getWorkspaceApprovals(userId)).filter((row) => {
    if (selected === "waiting") return isWaitingForMyVote(row);
    if (selected === "approved") return row.ownVote === "APPROVE";
    return row.status !== "AWAITING_APPROVAL";
  });
  return (
    <>
      {rows.length ? <div className="workspace-stack">
        {rows.map((row) => <article className="desk-panel workspace-approval" key={row.id}>
          <div><h2>{row.circle}</h2><p>Round {row.round} · Recipient in slot {row.winnerSlot}</p></div>
          <div><strong>{formatUsdc(row.amount)} test USDC</strong>{row.mode === "STELLAR" ?
            <StellarPayoutTerms destination={row.destination} issuer={row.issuer} multisig={row.custodyMode === "MEMBER_MULTISIG"} /> :
            <p>Legacy estimate {number.format(row.estimate)} {row.currency}</p>}</div>
          <div><strong>{row.approvals} of {row.threshold} approvals</strong><p>{statusLabel[row.status]}</p></div>
          <div className="workspace-stack">{isWaitingForMyVote(row) && <PayoutVoteActions intentId={row.id} revision={row.revision} />}
            {row.transactionHash && <a className="site-text-link" href={testnetTransactionUrl(row.transactionHash)} target="_blank" rel="noreferrer">View on Stellar Testnet <ArrowUpRight size={15} /></a>}
            <Link className="site-text-link" href={`/circles/${row.circleId}#settlement-title`}>View payout tracker <ArrowUpRight size={15} /></Link></div>
        </article>)}
      </div> : <WorkspaceEmpty title={selected === "waiting" ? "No votes waiting" : "No matching approvals"} message="Payout proposals appear once all round contributions are confirmed." />}
    </>
  );
}
