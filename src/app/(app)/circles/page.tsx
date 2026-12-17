import { ArrowRight, CalendarDays, CircleDot, Clock3, Plus, SquareCheck, Wallet } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { WorkspaceEmpty, WorkspaceHeading } from "@/components/workspace-ui";
import { WorkspaceLinkIcon } from "@/components/workspace-link-icon";
import { LoadingSkeleton } from "@/components/loading-skeleton";
import { formatUsdc } from "@/lib/stellar-amount";
import { requirePageUser } from "@/server/auth/session";
import { getPendingApprovalsCount, getWorkspaceOverview } from "@/server/db/workspace";
import { workspaceTotals } from "@/server/domain/workspace/overview";

const statusLabels = {
  FORMING: "Inviting members", PROVISIONING: "Wallet setup", ACTIVE: "Active", COMPLETED: "Completed", CANCELLED: "Cancelled",
};
const date = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });
const createLink = <Link className="site-button site-button-ink" href="/circles/new"><Plus size={17} /> Create circle</Link>;

async function PendingMetric({ pending }: { pending: Promise<number | null> }) {
  return (await pending) ?? "Unavailable";
}

type Circle = Awaited<ReturnType<typeof getWorkspaceOverview>>[number];

function CircleActions({ count, due }: { count: number; due: Circle[] }) {
  if (count === 0 && !due.length) return null;
  return (
    <section className="workspace-section" aria-labelledby="action-title">
      <h2 id="action-title">Needs your action</h2>
      <ul className="desk-panel action-list">
        {count > 0 && <li><span><strong>Review {count} {count === 1 ? "payout proposal" : "payout proposals"}</strong><small>Your vote is needed</small></span><Link className="site-button site-button-outline" href="/approvals">Review <ArrowRight size={15} /></Link></li>}
        {due.map((circle) => <li key={circle.id}><span><strong>Contribute {formatUsdc(circle.contribution)} USDC</strong><small>{circle.name}{circle.due_at && ` · Due ${date.format(new Date(circle.due_at))} UTC`}</small></span><Link className="site-button site-button-outline" href={`/circles/${circle.id}`}>View round <ArrowRight size={15} /></Link></li>)}
      </ul>
    </section>
  );
}

async function PendingActions({ pending, due }: { pending: Promise<number | null>; due: Circle[] }) {
  return <CircleActions count={(await pending) ?? 0} due={due} />;
}

export default async function CirclesPage() {
  const userId = await requirePageUser("/circles");
  const pending = getPendingApprovalsCount(userId).catch(() => null);
  return (
    <>
      <WorkspaceHeading title="My circles" description="Track your contributions, approvals, and active rounds." action={createLink} />
      <Suspense fallback={<LoadingSkeleton label="Loading your circles…" layout="grid" />}>
        <CircleOverview userId={userId} pending={pending} />
      </Suspense>
    </>
  );
}

async function CircleOverview({ userId, pending }: { userId: string; pending: Promise<number | null> }) {
  const circles = await getWorkspaceOverview(userId);
  const { saved, contributions, onTime } = workspaceTotals(circles);
  const due = circles.filter((circle) => ["OPEN", "LATE"].includes(circle.round_status ?? "") && !circle.my_payment);
  const metrics = [
    { icon: Wallet, label: "Total saved", value: `${formatUsdc(saved)} USDC` },
    { icon: CalendarDays, label: "Payout timing", value: "After approval", note: "The pot operator signs and submits to Testnet" },
    { icon: SquareCheck, label: "Approvals waiting", value: <Suspense fallback="Checking…"><PendingMetric pending={pending} /></Suspense> },
    { icon: Clock3, label: "On-time rate", value: contributions ? `${Math.round(onTime * 100 / contributions)}%` : "—" },
  ];
  return (
    <>
      <dl className="desk-metrics">
        {metrics.map(({ icon: Icon, label, value, note }) => (
          <div key={label}><dt><Icon size={17} aria-hidden="true" /> {label}</dt><dd>{value}</dd>{note && <dd className="metric-note">{note}</dd>}</div>
        ))}
      </dl>
      <Suspense fallback={<CircleActions count={0} due={due} />}><PendingActions pending={pending} due={due} /></Suspense>
      <section className="workspace-section" aria-labelledby="circle-list-title">
        <h2 id="circle-list-title">Your circles</h2>
        {circles.length ? <div className="workspace-grid">
          {circles.map((circle) => <Link key={circle.id} className="desk-panel workspace-circle-card" href={`/circles/${circle.id}`}>
            <div><span className="landing-icon"><CircleDot size={18} /></span><span className={`badge ${circle.status === "ACTIVE" ? "badge-paid" : "badge-waiting"}`}>{statusLabels[circle.status]}</span></div>
            <h3>{circle.name}</h3>
            <p>{circle.round ? `Round ${circle.round} of ${circle.slots}` : `${circle.slots} member slots`} · {formatUsdc(circle.contribution)} USDC per round</p>
            {circle.round && <>
              <progress value={circle.paid} max={circle.slots} aria-label="Paid members" />
              <p>{circle.paid} of {circle.slots} paid · Slot {circle.winner} receives this round</p>
            </>}
            <div><strong>{formatUsdc(circle.total)} USDC contributed this round</strong><WorkspaceLinkIcon><ArrowRight size={16} aria-hidden="true" /></WorkspaceLinkIcon></div>
          </Link>)}
        </div> : <WorkspaceEmpty title="No circles yet" message="Create a circle or open an invitation from your organizer." action={createLink} />}
      </section>
    </>
  );
}
