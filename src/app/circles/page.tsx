import { ArrowRight, Plus, Users } from "lucide-react";
import Link from "next/link";
import { formatUsdc } from "@/lib/stellar-amount";
import { requirePageUser } from "@/server/auth/session";
import { circleService } from "@/server/db/circles";

export default async function CirclesPage() {
  const userId = await requirePageUser("/circles");
  const circles = await circleService().list(userId);
  return (
    <>
      <div className="standalone-heading workspace-heading">
        <div><h1>My circles</h1><p>Set up a circle and invite your members.</p></div>
        <Link className="button button-primary" href="/circles/new"><Plus size={17} /> Create circle</Link>
      </div>
      {circles.length ? (
        <ul className="workspace-list">
          {circles.map((circle) => (
            <li key={circle.id} className="card">
              <Link className="circle-list-link" href={`/circles/${circle.id}`}>
                <div className="section-heading">
                  <span className="tile-icon"><Users size={19} /></span>
                  <div><h2>{circle.name}</h2><p>{formatUsdc(circle.contribution)} USDC · {circle.memberCount} member slots · {circle.isOrganizer ? "Organizer" : "Member"}</p></div>
                </div>
                <ArrowRight size={17} />
              </Link>
            </li>
          ))}
        </ul>
      ) : <section className="card"><h2>You don’t have any circles yet</h2><p className="workspace-description">Create a circle or open an invitation from your organizer.</p></section>}
    </>
  );
}
