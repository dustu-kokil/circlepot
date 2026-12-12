import { ArrowRight, ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { PublicFrame } from "@/components/public-frame";

export const metadata = { title: "Circle walkthrough · CirclePot" };

const steps = [
  { title: "Connect your Stellar wallet", description: "Sign in with Varial or Albedo on Stellar Testnet. If you already have a CirclePot account, use GitHub once to link a sign-in wallet from Profile → Security." },
  { title: "Fill the member slots", description: "Each member joins with a separate GitHub account and verified wallet. When everyone joins, the organizer locks the terms and the operator attaches a dedicated Testnet pot account." },
  { title: "Make a Testnet contribution", description: "Fund your wallet with test XLM for fees and test USDC for contributions. When the pot is ready, select Pay with Stellar wallet and check the amount and destination in Varial before signing." },
  { title: "Approve the payout and check its receipt", description: "Members vote after every contribution is confirmed. After approval, the pot operator signs and submits the payment to the recipient’s locked wallet. Open the receipts on Stellar Testnet from the alerts, Activity, or the public audit." },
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
