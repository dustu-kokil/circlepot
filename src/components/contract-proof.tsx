import { ArrowUpRight, Box, FileText, ShieldAlert, ShieldCheck, Vote } from "lucide-react";
import { Suspense } from "react";
import evidence from "../../contracts/circle-registry/testnet-proof.json";
import { readTestnetProof, sorobanProofSchema } from "@/server/integrations/stellar/soroban-proof";


const proof = sorobanProofSchema.parse(evidence);
const explorer = "https://stellar.expert/explorer/testnet";
const contractUrl = `${explorer}/contract/${proof.contractId}`;
const transactions = [
  { label: "Contract deployment", hash: proof.deploymentTransaction, icon: Box },
  { label: "Round proposal", hash: proof.proposalTransaction, icon: FileText },
  ...proof.voteTransactions.map((hash, index) => ({ label: `Wallet ${index + 1} approval`, hash, icon: Vote })),
];
const number = new Intl.NumberFormat("en");

type LiveProof = Awaited<ReturnType<typeof readTestnetProof>>;

function ProofSummary({ live }: { live?: LiveProof | null }) {
  const StatusIcon = live ? ShieldCheck : ShieldAlert;
  return (
    <section className="proof-summary" aria-labelledby="proof-summary-title" aria-busy={live === undefined}>
        <div className="proof-summary-heading">
          <span className="landing-icon"><StatusIcon size={24} strokeWidth={1.6} /></span>
          <div>
            <h2 id="proof-summary-title">{live ? "Approval verified on Testnet" : live === undefined ? "Checking Testnet…" : "Live verification unavailable"}</h2>
            <p>{live ? `Round ${proof.round} reached quorum with ${live.approvals} wallet approvals on the same terms.` : "The recorded deployment, proposal, and vote receipts are available below."}</p>
          </div>
        </div>
        <dl className="proof-metrics">
          <div><dt>Registered wallets</dt><dd>{proof.members.length}</dd></div>
          <div><dt>Approvals required</dt><dd>{proof.threshold} of {proof.members.length}</dd></div>
          <div><dt>Verified ledger</dt><dd>{live ? number.format(live.latestLedger) : <span aria-label="Unavailable">—</span>}</dd></div>
        </dl>
    </section>
  );
}

async function LiveContractSummary() {
  return <ProofSummary live={await readTestnetProof(proof).catch(() => null)} />;
}

export function ContractProof() {
  return (
    <>
      <div className="site-intro proof-intro">
        <p className="site-network"><span /> Stellar Testnet</p>
        <h1>On-chain approval proof</h1>
        <p>Follow the deployed Soroban contract, the proposed terms, and the wallet votes for a demonstration round.</p>
      </div>
      <Suspense fallback={<ProofSummary />}><LiveContractSummary /></Suspense>

      <div className="proof-grid">
        <section className="proof-panel" aria-labelledby="proof-transaction-title">
          <header className="proof-panel-heading">
            <h2 id="proof-transaction-title">Transaction trail</h2>
            <p>Open each receipt in Stellar Explorer.</p>
          </header>
          <ol className="proof-receipts">
            {transactions.map(({ label, hash, icon: Icon }) => (
              <li key={hash}>
                <a href={`${explorer}/tx/${hash}`} aria-label={`View ${label.toLowerCase()} transaction`}>
                  <span className="landing-icon"><Icon size={19} strokeWidth={1.7} /></span>
                  <span><strong>{label}</strong><code>{hash.slice(0, 10)}…{hash.slice(-6)}</code></span>
                  <ArrowUpRight size={17} aria-hidden="true" />
                </a>
              </li>
            ))}
          </ol>
        </section>

        <section className="proof-panel" aria-labelledby="proof-contract-title">
          <header className="proof-panel-heading">
            <h2 id="proof-contract-title">Contract details</h2>
            <p>Compare the recorded terms and deployed code.</p>
          </header>
          <dl className="proof-data">
            <div><dt>Contract address</dt><dd><code>{proof.contractId}</code></dd></div>
            <div><dt>Terms SHA-256</dt><dd><code>{proof.termsHash}</code></dd></div>
            <div><dt>WASM SHA-256</dt><dd><code>{proof.wasmSha256}</code></dd></div>
          </dl>
          <a className="site-text-link proof-contract-link" href={contractUrl}>View contract in explorer <ArrowUpRight size={16} /></a>
        </section>
      </div>
    </>
  );
}
