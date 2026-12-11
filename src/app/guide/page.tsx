import { ArrowRight, ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { PublicFrame } from "@/components/public-frame";

export const metadata = { title: "Circle walkthrough · CirclePot" };

const steps = [
  { title: "Create or join a circle", description: "Sign in with GitHub. Create a circle to choose your contribution amount, schedule and approval threshold, or open the invitation from your organizer." },
  { title: "Fill the member slots", description: "Send the invitation to your members. Use a separate GitHub account for each slot. Once everyone joins, the organizer can lock the terms and start wallet setup." },
  { title: "Make a Testnet contribution", description: "When the circle’s wallet is ready, open the circle to find your payment address, amount and memo. Send test USDC from a Stellar Testnet wallet using the exact details shown." },
  { title: "Check the round and its audit", description: "Look for the confirmed contribution in the circle and its public audit. Funded rounds show a settlement status while the sandbox payout provider and signer are verified." },
];

export default function GuidePage() {
  return (
    <PublicFrame>
      <div className="site-intro"><p className="site-network"><span /> Stellar Testnet</p><h1>Your first savings circle.</h1><p>Walk through the workspace as an organizer or a member.</p></div>
      <ol className="site-guide-list">
        {steps.map(({ title, description }, index) => (
          <li key={title}><span className="guide-index">{index + 1}</span><div><h2>{title}</h2><p>{description}</p></div></li>
        ))}
      </ol>
      <div className="site-actions site-page-actions">
        <Link className="site-button site-button-ink" href="/circles">Open workspace <ArrowUpRight size={17} /></Link>
        <Link className="site-button site-button-outline" href="/proof">View on-chain approval <ArrowRight size={17} /></Link>
      </div>
    </PublicFrame>
  );
}
