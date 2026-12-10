import { ArrowLeft, FlaskConical, ListChecks } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AppBrand } from "@/components/app-brand";
import { demoPersistence } from "@/server/db/demo-persistence";
import { isDemoId } from "@/server/db/demo-store";
import { demoTerms, describeEvent } from "@/server/domain/demo";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const metadata = { robots: { index: false, follow: false } };

const timestamp = new Intl.DateTimeFormat("en", {
  dateStyle: "medium", timeStyle: "short", timeZone: "UTC",
});

export default async function AuditPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const snapshot = isDemoId(id) ? await demoPersistence()?.readAudit(id) : null;
  if (!snapshot) notFound();

  return (
    <main className="standalone">
      <div className="standalone-bar"><AppBrand /><Link className="button button-secondary" href="/"><ArrowLeft size={16} /> Dashboard</Link></div>
      <div className="standalone-heading">
        <span className="badge badge-demo"><FlaskConical size={14} /> Simulation</span>
        <h1>Public audit</h1>
        <p>{demoTerms.title} · Simulated contributions, votes, and payouts.</p>
      </div>
      <section className="card" aria-labelledby="audit-title">
        <div className="section-heading"><span className="tile-icon"><ListChecks size={20} /></span><div><h2 id="audit-title">Activity record</h2><p>Latest events first · Times in UTC</p></div></div>
        <ol className="event-list audit-events">
          {[...snapshot.events].reverse().map((event) => (
            <li key={event.id}>
              <span className="event-icon"><ListChecks size={16} /></span>
              <span><strong>{describeEvent(event, true)}</strong><small>Round {event.round} · <time dateTime={event.at}>{timestamp.format(new Date(event.at))}</time></small></span>
            </li>
          ))}
        </ol>
      </section>
    </main>
  );
}
