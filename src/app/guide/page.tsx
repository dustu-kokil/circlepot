import { ArrowRight, ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { PublicFrame } from "@/components/public-frame";
import { circleTestnetIssuer } from "@/server/integrations/stellar/horizon";

export const metadata = { title: "Circle walkthrough · CirclePot" };

const steps = [
  { title: "Connect your Stellar wallet", description: "Sign in with Varial or Albedo on Stellar Testnet. Use Varial for the wallet payment button. If you already have a CirclePot account, use GitHub once to link a sign-in wallet from Profile → Security.",
    links: [{ href: "https://varialwallet.com/", label: "Get Varial" }, { href: "https://albedo.link/", label: "Open Albedo" }] },
  { title: "Fill the member slots", description: "Each member joins with their own verified Stellar wallet. When everyone joins, the organizer locks the terms and the operator attaches a dedicated Testnet pot account." },
  { title: "Make a Testnet contribution", description: "Fund your wallet with test XLM for fees and test USDC for contributions. When the pot is ready, select Pay with Stellar wallet and check the amount and destination in Varial before signing.",
    links: [{ href: "#testnet-usdc", label: "Set up test tokens" }] },
  { title: "Approve the payout and check its receipt", description: "Review the locked wallet and amount, then vote. In a supervised circle the operator signs. In a multisig circle the required number of members sign the same transaction. Open the confirmed receipt from Activity." },
];

export default function GuidePage() {
  return (
    <PublicFrame>
      <div className="site-intro"><p className="site-network"><span /> Stellar Testnet</p><h1>Your first savings circle.</h1><p>Walk through the workspace as an organizer or a member.</p></div>
      <ol className="site-guide-list">
        {steps.map(({ title, description, links }, index) => (
          <li key={title}><span className="guide-index">{index + 1}</span><div><h2>{title}</h2><p>{description}</p>
            {links && <div className="site-actions">{links.map(({ href, label }) => (
              <Link className="site-text-link" key={href} href={href}>{label} <ArrowUpRight size={14} aria-hidden="true" /></Link>
            ))}</div>}
          </div></li>
        ))}
      </ol>
      <section id="testnet-usdc" className="site-guide-list testnet-guide-section" aria-labelledby="testnet-usdc-title">
        <h2 id="testnet-usdc-title">Set up Testnet USDC</h2>
        <p>A trustline lets your wallet hold and receive a token from a specific issuer. CirclePot shows the setup link when your wallet lacks a trustline for the USDC issuer this workspace checks.</p>
        <ol>
          <li>Switch to Stellar Testnet. In Stellar Lab, use the Testnet account funding tool to get test XLM for the wallet’s reserve and fees.</li>
          <li>Add USDC in Varial or use the Change Trust operation in Stellar Lab. Check the issuer against your circle’s payment details before signing. Circle’s default Testnet issuer is <code>{circleTestnetIssuer}</code>.</li>
          <li>For Circle-issued test USDC, choose Stellar Testnet in Circle’s faucet and enter your public wallet address. For a circle using its own test issuer, ask its operator for the test tokens. Refresh your balance in CirclePot.</li>
        </ol>
        <div className="site-actions">
          <a className="site-text-link" href="https://lab.stellar.org/">Open Stellar Lab <ArrowUpRight size={14} aria-hidden="true" /></a>
          <a className="site-text-link" href="https://faucet.circle.com/">Open Circle’s Testnet faucet <ArrowUpRight size={14} aria-hidden="true" /></a>
        </div>
      </section>
      <section id="testnet-pot-setup" className="site-guide-list testnet-guide-section" aria-labelledby="testnet-pot-setup-title">
        <h2 id="testnet-pot-setup-title">Register the Testnet pot</h2>
        <p>The organizer shares the circle ID from the wallet setup card. The operator prepares a dedicated Stellar Testnet account with test XLM for reserves and fees and an authorized test USDC trustline, then registers its public address.</p>
        <p>From a configured CirclePot checkout, run <code>npm run testnet:attach -- CIRCLE_ID POT_PUBLIC_ADDRESS CUSTODY_REFERENCE</code>. Use a custody reference that identifies the account for your records. Add <code>--member-multisig</code> if the pot already uses the locked member signers and threshold.</p>
        <p>Refresh the circle after registration. Once the scheduler verifies the pot, Round 1 opens. Keep private keys in the wallet used for signing.</p>
      </section>
      <div className="site-actions site-page-actions">
        <Link className="site-button site-button-ink" href="/circles">Open workspace <ArrowUpRight size={17} /></Link>
        <Link className="site-button site-button-outline" href="/proof">View on-chain approval <ArrowRight size={17} /></Link>
      </div>
    </PublicFrame>
  );
}
