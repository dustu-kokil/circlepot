import { ArrowUpRight, Clock4, Database, Fingerprint, Globe2, Landmark, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { PublicFrame } from "@/components/public-frame";
import { publicCheckHistory, publicRuntimeStatus } from "@/server/domain/release/status";

export const dynamic = "force-dynamic";
export const metadata = { title: "System status · CirclePot" };
const timestamp = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
const stateLabels = {
  UNVERIFIED: "Awaiting first check", STALE: "Check is stale", OBSERVED: "Check passed", UNAVAILABLE: "Check failed",
};
const hourLabels = { OK: "Passed", ERROR: "Failure recorded", UNOBSERVED: "No check" };

function CheckTimeline({ name, entries, available }: { name: string; entries: Awaited<ReturnType<typeof publicCheckHistory>>["stellar"]; available: boolean }) {
  const passed = entries.filter(({ state }) => state === "OK").length;
  const failed = entries.filter(({ state }) => state === "ERROR").length;
  const unobserved = entries.length - passed - failed;
  const summary = !available ? "History storage is unavailable."
    : passed + failed === 0 ? "No observations in this window."
    : `${passed} passed, ${failed} with failures, ${unobserved} without a check.`;
  return (
    <article className="health-panel">
      <h3>{name}</h3>
      <p className="health-timeline-summary">{summary}</p>
      <div className="health-timeline" role="img" aria-label={`${name}, last 24 UTC hours. ${summary}`}>
        {entries.map(({ hour, state }) => (
          <span key={hour} aria-hidden="true" data-state={state} title={`${timestamp.format(new Date(hour))} UTC · ${hourLabels[state]}`} />
        ))}
      </div>
      <div className="health-axis" aria-hidden="true"><span>24 hourly slots</span><span>Current hour</span></div>
    </article>
  );
}

export default async function StatusPage() {
  const [status, history] = await Promise.all([publicRuntimeStatus(), publicCheckHistory()]);
  const time = (at: string | null) => at ? `Last checked ${timestamp.format(new Date(at))} UTC.` : "No check recorded yet.";
  const systems = [
    { name: "Circle workspace", description: "Sign-in and circle records use the configured Supabase project.", icon: Database, badge: status.workspace === "CONFIGURED" ? "Configured" : status.workspace === "UNCONFIGURED" ? "Setup required" : "Unavailable", good: status.workspace === "CONFIGURED" },
    { name: "Stellar Testnet", description: time(status.stellar.checkedAt), icon: Globe2, badge: stateLabels[status.stellar.state], good: status.stellar.state === "OBSERVED" },
    { name: "Scheduled jobs", description: time(status.scheduler.checkedAt), icon: Clock4, badge: stateLabels[status.scheduler.state], good: status.scheduler.state === "OBSERVED" },
    { name: "Soroban contract", description: "Open the proof page to verify the deployed contract and recorded Testnet approvals.", icon: Fingerprint, badge: "Testnet proof" },
    { name: "Fystack", description: "Circle operators can register a wallet. Provider signing still needs sandbox verification.", icon: ShieldCheck, badge: "Verification pending" },
    { name: "Gaian", description: "VietQR settlement needs an approved sandbox user and a verified quote.", icon: Landmark, badge: "Settlement disabled" },
  ];
  return (
    <PublicFrame>
      <div className="site-intro health-intro">
        <p className="site-network"><span /> Stellar Testnet</p>
        <h1>System status.</h1>
        <p>Check the workspace, Stellar infrastructure, and payout provider readiness.</p>
      </div>
      <section className="health-section" aria-labelledby="health-history">
        <div className="landing-section-heading"><h2 id="health-history">Check history</h2><p>Last 24 UTC hours</p></div>
        <div className="health-history-grid">
          <CheckTimeline name="Stellar Horizon" entries={history.stellar} available={history.available} />
          <CheckTimeline name="Scheduled jobs" entries={history.scheduler} available={history.available} />
        </div>
        <ul className="health-legend" aria-label="Chart legend">
          {Object.entries(hourLabels).map(([state, label]) => <li key={state}><span data-state={state} />{label}</li>)}
        </ul>
        <p className="health-chart-note">An hour shows a failure if any check failed in that hour. Gray slots indicate no recorded check.</p>
      </section>
      <section className="health-section" aria-labelledby="health-service-list">
        <div className="landing-section-heading"><h2 id="health-service-list">Services and integrations</h2><a className="site-text-link" href="/api/status">Status JSON <ArrowUpRight size={16} /></a></div>
        <ul className="health-service-grid">
          {systems.map(({ name, description, icon: Icon, badge, good }) => (
            <li key={name} className="health-panel health-service">
              <span className="landing-icon"><Icon size={19} strokeWidth={1.7} /></span>
              <div><h3>{name}</h3><p>{description}</p></div>
              {name === "Soroban contract" ? <Link className="site-text-link" href="/proof">View proof <ArrowUpRight size={14} /></Link> : <span className={`badge ${good ? "badge-paid" : "badge-waiting"}`}>{badge}</span>}
            </li>
          ))}
        </ul>
      </section>
    </PublicFrame>
  );
}
