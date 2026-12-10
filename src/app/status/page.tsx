import { ArrowLeft, Clock4, Database, FlaskConical, Globe2, Landmark, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { AppBrand } from "@/components/app-brand";
import { publicRuntimeStatus } from "@/server/domain/release/status";

export const dynamic = "force-dynamic";
const timestamp = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
const stateLabels = {
  UNVERIFIED: "Awaiting first check", STALE: "Check is stale", OBSERVED: "Recently verified", UNAVAILABLE: "Check failed",
};

export default async function StatusPage() {
  const status = await publicRuntimeStatus();
  const time = (at: string | null) => at ? `Last checked ${timestamp.format(new Date(at))} UTC.` : "No check recorded yet.";
  const systems = [
    { name: "Demo", description: "The demo uses simulated funds, signatures, and payouts.", icon: FlaskConical, badge: status.demo.available ? "Simulation" : "Storage unavailable" },
    { name: "Circle workspace", description: "Sign-in and circle records use the configured Supabase project.", icon: Database, badge: status.workspace === "CONFIGURED" ? "Configured" : status.workspace === "UNCONFIGURED" ? "Setup required" : "Unavailable" },
    { name: "Stellar Testnet", description: time(status.stellar.checkedAt), icon: Globe2, badge: stateLabels[status.stellar.state], good: status.stellar.state === "OBSERVED" },
    { name: "Scheduled jobs", description: time(status.scheduler.checkedAt), icon: Clock4, badge: stateLabels[status.scheduler.state], good: status.scheduler.state === "OBSERVED" },
    { name: "Fystack", description: "Circle operators can register a wallet. Provider signing still needs sandbox verification.", icon: ShieldCheck, badge: "Verification pending" },
    { name: "Gaian", description: "Workspace payout votes run as a rehearsal.", icon: Landmark, badge: "Settlement disabled" },
  ];
  return (
    <main className="standalone">
      <div className="standalone-bar"><AppBrand /><Link className="button button-secondary" href="/"><ArrowLeft size={16} /> Dashboard</Link></div>
      <div className="standalone-heading">
        <h1>System status</h1>
        <p>Workspace configuration and recent integration observations.</p>
      </div>
      <ul className="status-list">
        {systems.map(({ name, description, icon: Icon, badge, good }) => (
          <li key={name} className="card">
            <div className="section-heading"><span className="tile-icon"><Icon size={20} /></span><div><h2>{name}</h2><p>{description}</p></div></div>
            <span className={`badge ${good ? "badge-paid" : "badge-waiting"}`}>{badge}</span>
          </li>
        ))}
      </ul>
    </main>
  );
}
