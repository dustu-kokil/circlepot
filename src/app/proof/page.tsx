import { ArrowLeft, ArrowUpRight, ShieldCheck } from "lucide-react";
import Link from "next/link";
import evidence from "../../../contracts/circle-registry/testnet-proof.json";
import { AppBrand } from "@/components/app-brand";
import { readTestnetProof, sorobanProofSchema } from "@/server/integrations/stellar/soroban-proof";

export const dynamic = "force-dynamic";
export const metadata = { title: "Testnet contract proof · CirclePot" };

const proof = sorobanProofSchema.parse(evidence);
const explorer = "https://stellar.expert/explorer/testnet";
const transactions = [
  { label: "Contract deployment", hash: proof.deploymentTransaction },
  { label: "Round proposal", hash: proof.proposalTransaction },
  ...proof.voteTransactions.map((hash, index) => ({ label: `Wallet ${index + 1} approval`, hash })),
];

export default async function ProofPage() {
  const live = await readTestnetProof(proof).catch(() => null);

  return (
    <main className="standalone">
      <div className="standalone-bar"><AppBrand /><Link className="button button-secondary" href="/"><ArrowLeft size={16} /> Dashboard</Link></div>
      <div className="standalone-heading">
        <span className="badge badge-status">Stellar Testnet</span>
        <h1>On-chain approval proof</h1>
        <p>Three test wallets registered a demonstration circle. The contract approved the round after two wallets voted on the same terms.</p>
      </div>
      <section className="card" aria-labelledby="proof-heading">
        <div className="section-heading">
          <span className="tile-icon"><ShieldCheck size={20} /></span>
          <div><h2 id="proof-heading">Soroban round {proof.round}</h2>
            {live ? <p>{live.approvals} approvals · Verified at ledger {live.latestLedger}</p> : <p>Live verification is unavailable. The deployment and vote links are below.</p>}
          </div>
        </div>
        <dl className="proof-identifiers">
          <div><dt>Contract address</dt><dd><a href={`${explorer}/contract/${proof.contractId}`}><code>{proof.contractId}</code></a></dd></div>
          <div><dt>Terms SHA-256</dt><dd><code>{proof.termsHash}</code></dd></div>
          <div><dt>WASM SHA-256</dt><dd><code>{proof.wasmSha256}</code></dd></div>
        </dl>
        <ul className="event-list audit-events">
          {transactions.map(({ label, hash }) => (
            <li key={hash}>
              <span className="event-icon"><ArrowUpRight size={16} /></span>
              <span><strong>{label}</strong></span>
              <a className="button button-secondary audit-transaction" href={`${explorer}/tx/${hash}`} aria-label={`View ${label.toLowerCase()} transaction`}>Transaction <ArrowUpRight size={14} /></a>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
