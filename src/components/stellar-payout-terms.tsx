export function StellarPayoutTerms({ destination, issuer, multisig }: {
  destination: string;
  issuer: string | null;
  multisig: boolean;
}) {
  return (
    <dl className="workspace-stack stellar-payout-terms">
      <div><dt>Locked recipient wallet</dt><dd><code>{destination}</code></dd></div>
      {issuer && <div><dt>Test USDC issuer</dt><dd><code>{issuer}</code></dd></div>}
      <div><dt>Stellar Testnet settlement</dt><dd>{multisig ? "Member wallets sign the payout transaction." : "The pot operator signs the payout transaction."}</dd></div>
    </dl>
  );
}
