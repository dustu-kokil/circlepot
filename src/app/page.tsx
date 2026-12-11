import { ArrowRight, ArrowUpRight, CircleCheck, Coins, Fingerprint, UsersRound } from "lucide-react";
import Link from "next/link";
import { PublicFrame } from "@/components/public-frame";

const steps = [
  { icon: UsersRound, title: "Set the terms", description: "Choose the contribution amount and schedule, then invite the people you save with." },
  { icon: Coins, title: "Track contributions", description: "Each member sends test USDC using a unique memo. CirclePot matches confirmed payments to the round." },
  { icon: CircleCheck, title: "Verify what happened", description: "Follow the circle’s audit and explore how two wallets can approve the same terms on Stellar." },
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
        <div className="hero-art" aria-hidden="true">
          <div className="hero-art-grid" />
          <div className="art-orbit art-orbit-outer" />
          <div className="art-orbit art-orbit-inner" />
          <div className="hero-coin hero-coin-back" />
          <div className="hero-coin hero-coin-face"><span /><span /><span /><span /></div>
          <i className="hero-art-spark spark-one" /><i className="hero-art-spark spark-two" /><i className="hero-art-spark spark-three" />
          <span className="hero-art-corner corner-top" /><span className="hero-art-corner corner-bottom" />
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
      <section className="landing-proof" aria-labelledby="landing-proof-title">
        <span className="landing-icon"><Fingerprint size={27} strokeWidth={1.6} /></span>
        <div><h2 id="landing-proof-title">Inspect the approval on-chain.</h2><p>See the deployed Soroban contract and the two Testnet vote transactions that reached quorum.</p></div>
        <Link className="site-button" href="/proof">View contract proof <ArrowUpRight size={17} /></Link>
      </section>
    </PublicFrame>
  );
}
