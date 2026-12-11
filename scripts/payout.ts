import { readFile, stat } from "node:fs/promises";
import { getSandboxVietnamMarket, parseSandboxVietQr, sandboxMarketBlock, verifySandboxQuote } from "../src/server/integrations/gaian/sandbox-quote.ts";
import { inspectPayoutEnvelope, payoutEnvelopeInput } from "../src/server/integrations/stellar/payout-envelope.ts";

const [command, first, second, third] = process.argv.slice(2);
const { GAIAN_API_KEY: apiKey, GAIAN_API_SECRET: secretKey, GAIAN_USER_ID: userId } = process.env;
try {
  if (command === "inspect" && first) {
    if ((await stat(first)).size > 12_288) throw new Error("The envelope inspection file is too large.");
    const fixture = JSON.parse(await readFile(first, "utf8")) as unknown;
    const parsed = payoutEnvelopeInput.safeParse(fixture);
    if (!parsed.success) throw new Error("The envelope inspection file does not match the runbook fields.");
    console.log(inspectPayoutEnvelope(parsed.data));
  } else if (command === "check" || (command === "quote" && first && second && third)) {
    if (!apiKey || !secretKey) throw new Error("Configure GAIAN_API_KEY and GAIAN_API_SECRET from the same sandbox tenant.");
    if (command === "check") {
      const qr = await parseSandboxVietQr({ apiKey, secretKey });
      console.log(`PASS Gaian sandbox decoded the ${qr.sample} sample (${qr.country}).`);
    }
    if (!userId) throw new Error("Set GAIAN_USER_ID to an approved user from this Gaian sandbox tenant to test quoting.");
    const credentials = { apiKey, secretKey, userId };
    if (command === "check") {
      const market = await getSandboxVietnamMarket(credentials);
      console.log(`Gaian sandbox identity KYC is ${market.identity}.`);
      const blocked = sandboxMarketBlock(market);
      if (blocked) throw new Error(blocked);
      console.log("PASS Gaian sandbox Vietnam market is APPROVED. Run payout:quote to verify Stellar routing.");
    } else {
      console.log(await verifySandboxQuote(credentials, { payer: first, localAmount: Number(second), approvedCap: third }));
    }
  } else {
    throw new Error("Use payout:check, payout:inspect with a JSON file, or payout:quote with a payer address, VND amount, and USDC ceiling.");
  }
} catch (error) {
  // JSON errors can include snippets of the private input file.
  console.error(error instanceof SyntaxError ? "The envelope inspection file is not valid JSON."
    : error instanceof Error ? error.message : "The payout diagnostic failed.");
  process.exitCode = 1;
}
