import { ArrowRight, ArrowUpRight, CircleCheck, Coins, Fingerprint, LockKeyhole, ReceiptText, ScanLine, UsersRound } from "lucide-react";
import Link from "next/link";
import { CircleFlowArt } from "@/components/circle-flow-art";
import { PublicFrame } from "@/components/public-frame";

const steps = [
  { icon: UsersRound, title: "Set the terms", description: "Choose the contribution amount and schedule, then invite the people you save with." },
  { icon: Coins, title: "Track contributions", description: "Each member sends test USDC using a unique memo. CirclePot matches confirmed payments to the round." },
  { icon: CircleCheck, title: "Verify what happened", description: "Follow the circle’s audit and explore how two wallets can approve the same terms on Stellar." },
];

const features = [
  { icon: LockKeyhole, title: "Private circle membership", description: "Invite members with a time-limited link. GitHub sign-in keeps your circle’s workspace limited to its members." },
  { icon: ScanLine, title: "Matched Testnet payments", description: "CirclePot checks the amount, asset, and memo against confirmed Stellar USDC transfers before crediting a contribution." },
  { icon: ReceiptText, title: "A public audit trail", description: "Share a link that lets people check confirmed contributions and follow round milestones without a workspace account." },
  { icon: Fingerprint, title: "Wallet-signed approval proof", description: "Inspect the Testnet Soroban example to see how two registered wallets approve the same round terms." },
];

export default function HomePage() {
  return (
    <PublicFrame>
      <section className="site-hero" aria-labelledby="landing-title">
        <div className="hero-copy">
          <p className="site-network"><span /> Stellar Testnet</p>
          <h1 id="landing-title">Save together.<br /><em>Take your turn.</em></h1>
          <p className="hero-summary">Run a rotating savings circle with people you trust. Set the terms, track everyone’s contributions, and see what’s been confirmed on Stellar.</p>
          <div className="site-actions">
            <Link className="site-button site-button-ink" href="/circles">Open workspace <ArrowUpRight size={18} /></Link>
            <Link className="site-button site-button-outline" href="/guide">Take the walkthrough <ArrowRight size={17} /></Link>
          </div>
        </div>
        <CircleFlowArt />
      </section>
      <section id="about" className="landing-about" aria-labelledby="about-title">
        <h2 id="about-title">What is CirclePot?</h2>
        <div>
          <p>CirclePot helps a group run a rotating savings circle. In each round, everyone contributes the same agreed amount to a shared pot. The scheduled member receives the pot once the round meets its approval requirements, then the turn passes to the next member.</p>
          <p>The current workspace tracks contributions in test USDC on Stellar Testnet. You can check payments and inspect the approval demonstration while sandbox payout verification is pending.</p>
        </div>
      </section>
      <section className="landing-flow" aria-labelledby="flow-title">
        <div className="landing-section-heading">
          <h2 id="flow-title">One circle, a shared plan.</h2>
          <Link className="site-text-link" href="/guide">Walk through a round <ArrowRight size={16} /></Link>
        </div>
        <div className="landing-step-grid">
          {steps.map(({ icon: Icon, title, description }) => (
            <article className="landing-step" key={title}>
              <span className="landing-icon"><Icon size={23} strokeWidth={1.65} /></span>
              <h3>{title}</h3><p>{description}</p>
            </article>
          ))}
        </div>
      </section>
      <section id="features" className="landing-features" aria-labelledby="features-title">
        <div className="landing-section-heading"><h2 id="features-title">CirclePot features</h2><Link className="site-text-link" href="/security">How access and verification work <ArrowRight size={16} /></Link></div>
        <div className="landing-feature-grid">
          {features.map(({ icon: Icon, title, description }) => (
            <article className="landing-feature" key={title}>
              <span className="landing-icon"><Icon size={22} strokeWidth={1.65} /></span>
              <div><h3>{title}</h3><p>{description}</p></div>
            </article>
          ))}
        </div>
      </section>
      <section className="landing-proof" aria-labelledby="landing-proof-title">
        <span className="landing-icon"><Fingerprint size={27} strokeWidth={1.6} /></span>
        <div><h2 id="landing-proof-title">Inspect the approval on-chain.</h2><p>See the deployed Soroban contract and the two Testnet vote transactions that reached quorum.</p></div>
        <Link className="site-button" href="/proof">View contract proof <ArrowUpRight size={17} /></Link>
      </section>
    </PublicFrame>
  );
}
