import { Activity, ArrowRight, BookOpen, CircleDot, Plus, UsersRound } from "lucide-react";
import Link from "next/link";
import { formatUsdc } from "@/lib/stellar-amount";
import { requirePageUser } from "@/server/auth/session";
import { circleService } from "@/server/db/circles";

const statusLabels = {
  FORMING: "Inviting members",
  PROVISIONING: "Wallet setup",
  ACTIVE: "Active",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};

export default async function CirclesPage() {
  const userId = await requirePageUser("/circles");
  const circles = await circleService().list(userId);
  const metrics = [
    { icon: CircleDot, label: "Joined circles", value: circles.length },
    { icon: Activity, label: "Active circles", value: circles.filter((circle) => circle.status === "ACTIVE").length },
    { icon: UsersRound, label: "You organize", value: circles.filter((circle) => circle.isOrganizer).length },
  ];
  return (
    <>
      <div className="desk-heading">
        <div><h1>My circles</h1><p>Manage your savings circles and see which rounds are active.</p></div>
        <Link className="site-button site-button-ink" href="/circles/new"><Plus size={17} /> Create circle</Link>
      </div>
      <dl className="desk-metrics">
        {metrics.map(({ icon: Icon, label, value }) => (
          <div key={label}><dt><Icon size={18} strokeWidth={1.6} /> {label}</dt><dd>{value}</dd></div>
        ))}
      </dl>
      <div className="desk-overview-grid">
        <section className="desk-panel" aria-labelledby="circle-list-title">
          <div className="desk-panel-heading"><h2 id="circle-list-title">Your circles</h2></div>
          {circles.length ? (
            <ul className="desk-circle-list">
              {circles.map((circle) => (
                <li key={circle.id}>
                  <Link href={`/circles/${circle.id}`}>
                    <span className="desk-circle-name"><strong>{circle.name}</strong><small>{circle.isOrganizer ? "Organizer" : "Member"} · {circle.memberCount} slots</small></span>
                    <span className="desk-amount">{formatUsdc(circle.contribution)} <small>USDC</small></span>
                    <span className={`desk-circle-status${circle.status === "ACTIVE" ? " desk-circle-active" : ""}`}>{statusLabels[circle.status]}</span>
                    <ArrowRight size={16} aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          ) : <div className="desk-empty"><span className="landing-icon"><UsersRound size={22} /></span><h3>No circles yet</h3><p>Create a circle or open an invitation from your organizer.</p></div>}
        </section>
        <aside className="desk-panel desk-next" aria-labelledby="next-step-title">
          <span className="landing-icon"><BookOpen size={21} strokeWidth={1.7} /></span>
          <h2 id="next-step-title">{circles.length ? "Run a round" : "Set up your first circle"}</h2>
          <p>{circles.length ? "Find the next steps for member invites, Testnet contributions, and the audit." : "Learn how to pick the terms, invite members, and make a Testnet contribution."}</p>
          <Link className="site-text-link" href="/guide">Open the walkthrough <ArrowRight size={16} /></Link>
        </aside>
      </div>
    </>
  );
}
