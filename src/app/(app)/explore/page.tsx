import Link from "next/link";
import { ArrowRight, CircleDot } from "lucide-react";
import { WorkspaceEmpty, WorkspaceHeading } from "@/components/workspace-ui";
import { formatUsdc } from "@/lib/stellar-amount";
import { requirePageUser } from "@/server/auth/session";
import { database } from "@/server/db/runtime";
import { discoverCircles } from "@/server/domain/workspace/discovery";

export default async function ExplorePage() {
  await requirePageUser("/explore");
  const { results, active, moved } = await discoverCircles(database());
  return (
    <>
      <WorkspaceHeading title="Explore circles" description="Browse public Testnet audits shared by circle organizers." />
      <dl className="desk-metrics">
        <div><dt>Verified payouts</dt><dd>0</dd><dd className="metric-note">Settlement is disabled</dd></div>
        <div><dt>Confirmed test USDC</dt><dd>{formatUsdc(moved)} USDC</dd></div>
        <div><dt>Active public circles</dt><dd>{active}</dd></div>
      </dl>
      {results.length ? <div className="workspace-grid">{results.map((circle) => (
        <Link key={circle.id} className="desk-panel workspace-circle-card" href={`/public/circles/${circle.id}`}>
          <span className="landing-icon"><CircleDot size={18} /></span><h3>{circle.name}</h3>
          <p>{circle.members} slots · {formatUsdc(circle.contribution)} test USDC per round</p>
          <div><strong>View public audit</strong><ArrowRight size={16} /></div>
        </Link>
      ))}</div> : <WorkspaceEmpty title="No public circles yet" message="Organizers can list their audit from circle settings. An invitation is required to join a circle." />}
    </>
  );
}
