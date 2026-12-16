import { ArrowUpRight, Fingerprint, LockKeyhole, ReceiptText, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { PublicFrame } from "@/components/public-frame";

export const metadata = { title: "Security · CirclePot" };

const controls = [
  { icon: LockKeyhole, title: "Member access", description: "Members sign in using a Stellar wallet or GitHub. CirclePot checks membership before returning private circle details and checks the organizer role before locking terms." },
  { icon: Fingerprint, title: "Approval evidence", description: "The Testnet Soroban contract records a fixed proposal hash and requires each voting wallet to authorize its vote. The proof page links the contract and vote transactions." },
  { icon: ShieldCheck, title: "Payments and custody", description: "CirclePot verifies test USDC transfers on Stellar Testnet. An operator signs supervised payouts. Member multisig pots require a majority of the locked member wallets to sign." },
  { icon: ReceiptText, title: "Audit sharing", description: "The organizer can enable or revoke a public audit link. The linked Stellar receipts can reveal the wallets involved. Stellar transactions remain visible on the network." },
];

export default function SecurityPage() {
  return (
    <PublicFrame>
      <div className="site-intro"><h1>Security and verification.</h1><p>How CirclePot protects circle access and records activity you can independently verify.</p></div>
      <div className="landing-step-grid security-grid">
        {controls.map(({ icon: Icon, title, description }) => (
          <section className="landing-step" key={title}>
            <span className="landing-icon"><Icon size={23} strokeWidth={1.65} /></span>
            <h2>{title}</h2><p>{description}</p>
          </section>
        ))}
      </div>
      <div className="site-actions site-page-actions">
        <Link className="site-button site-button-ink" href="/proof">Inspect the Testnet proof <ArrowUpRight size={17} /></Link>
        <Link className="site-button site-button-outline" href="/status">Check system status <ArrowUpRight size={17} /></Link>
      </div>
    </PublicFrame>
  );
}
