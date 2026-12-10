import { ArrowLeft, ArrowUpRight, ListChecks } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AppBrand } from "@/components/app-brand";
import { formatUsdc } from "@/lib/stellar-amount";
import { database } from "@/server/db/runtime";
import { auditSlugSchema, publicTestnetAudit, readAuditCursor } from "@/server/domain/audit/public-audit";

export const dynamic = "force-dynamic";
export const metadata = { title: "Stellar Testnet audit · CirclePot", robots: { index: false, follow: false } };
const dateTime = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
const milestoneText = {
  WALLET_READY: "Testnet wallet verified",
  ROUND_LATE: "Contribution grace period started",
  ROUND_HELD: "Round paused after the grace period",
  ROUND_FUNDED: "Round fully funded",
  PAYOUT_PROPOSED: "Payout rehearsal opened",
  PAYOUT_APPROVED: "Payout rehearsal approved",
  PAYOUT_DECLINED: "Payout rehearsal declined",
  PAYOUT_BLOCKED: "Payout held for sandbox settlement",
};

export default async function TestnetAuditPage({ params, searchParams }: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ before?: string }>;
}) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  if (!auditSlugSchema.safeParse(slug).success || !process.env.DATABASE_URL) notFound();
  const before = query.before === undefined ? undefined : readAuditCursor(query.before);
  if (before === null) notFound();
  const audit = await publicTestnetAudit(database(), slug, before);
  if (!audit) notFound();

  return (
    <main className="standalone">
      <div className="standalone-bar"><AppBrand /><Link className="button button-secondary" href="/"><ArrowLeft size={16} /> Dashboard</Link></div>
      <div className="standalone-heading">
        <span className="badge badge-status">Stellar Testnet</span>
        <h1>Public circle audit</h1>
        <p>Confirmed Testnet contributions and payout rehearsal milestones.</p>
      </div>
      <section className="card" aria-labelledby="evidence-title">
        <div className="section-heading"><span className="tile-icon"><ListChecks size={20} /></span><div><h2 id="evidence-title">Activity record</h2><p>Latest events first · Times in UTC</p></div></div>
        {audit.evidence.length === 0 ? <p className="workspace-description">The circle has no public evidence yet.</p> : (
          <ol className="event-list audit-events">
            {audit.evidence.map((entry, index) => (
              <li key={`${entry.at}-${index}`}>
                <span className="event-icon"><ListChecks size={16} /></span>
                <span>
                  <strong>{entry.type === "STELLAR_CONTRIBUTION"
                    ? `Slot ${entry.slot} contributed ${formatUsdc(entry.amount)} USDC` : milestoneText[entry.milestone]}</strong>
                  <small>{entry.type === "STELLAR_CONTRIBUTION" && `Round ${entry.round} · `}
                    <time dateTime={entry.at}>{dateTime.format(new Date(entry.at))}</time>
                  </small>
                </span>
                {entry.type === "STELLAR_CONTRIBUTION" && (
                  <a className="button button-secondary audit-transaction" href={`https://stellar.expert/explorer/testnet/tx/${entry.transactionHash}`}
                    target="_blank" rel="noreferrer">Transaction <ArrowUpRight size={14} /></a>
                )}
              </li>
            ))}
          </ol>
        )}
        {audit.next && <Link className="button button-secondary audit-next" href={`/audit/testnet/${slug}?before=${audit.next}`}>Older activity</Link>}
      </section>
      <Link className="button button-secondary audit-next" href="/proof">View Soroban approval demonstration <ArrowUpRight size={14} /></Link>
    </main>
  );
}
