import { readFile, stat } from "node:fs/promises";
import { verifySandboxQuote } from "../src/server/integrations/gaian/sandbox-quote.ts";
import { inspectPayoutEnvelope, payoutEnvelopeInput } from "../src/server/integrations/stellar/payout-envelope.ts";

const [command, first, second, third] = process.argv.slice(2);
try {
  if (command === "inspect" && first) {
    if ((await stat(first)).size > 12_288) throw new Error("The envelope inspection file is too large.");
    const fixture = JSON.parse(await readFile(first, "utf8")) as unknown;
    const parsed = payoutEnvelopeInput.safeParse(fixture);
    if (!parsed.success) throw new Error("The envelope inspection file does not match the runbook fields.");
    console.log(inspectPayoutEnvelope(parsed.data));
  } else if (command === "quote" && first && second && third) {
    const { GAIAN_API_KEY: apiKey, GAIAN_API_SECRET: secretKey, GAIAN_USER_ID: userId } = process.env;
    if (!apiKey || !secretKey || !userId) throw new Error("Configure the Gaian sandbox API key, secret and user ID before running a quote.");
    console.log(await verifySandboxQuote({ apiKey, secretKey, userId }, { payer: first, localAmount: Number(second), approvedCap: third }));
  } else {
    throw new Error("Use payout:inspect with a JSON file or payout:quote with a payer address, VND amount, and USDC ceiling.");
  }
} catch (error) {
  // JSON errors can include snippets of the private input file.
  console.error(error instanceof SyntaxError ? "The envelope inspection file is not valid JSON."
    : error instanceof Error ? error.message : "The payout diagnostic failed.");
  process.exitCode = 1;
}
