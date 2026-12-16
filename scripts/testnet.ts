import { openDatabase } from "../src/server/db/runtime.ts";
import { circleIdSchema } from "../src/server/domain/circles/rules.ts";
import { attachWallet } from "../src/server/domain/contributions/ledger.ts";
import { runObservedTick } from "../src/server/domain/release/observation.ts";
import { HorizonTestnet, isStellarAccount, testnetAssetIssuer } from "../src/server/integrations/stellar/horizon.ts";

const [command, circleId, address, reference, ...options] = process.argv.slice(2);
if (command === "probe") {
  const horizon = new HorizonTestnet(process.env.STELLAR_HORIZON_URL);
  const head = await horizon.head();
  console.log(`Stellar Testnet Horizon verified at ledger ${head.ledger}.`);
} else if (command === "tick" || command === "attach") {
  const connection = openDatabase();
  try {
    if (command === "attach") {
      if (!circleIdSchema.safeParse(circleId).success || !address || !isStellarAccount(address) || !reference ||
          options.some((option) => !["--member-multisig", "--replace-unverified"].includes(option)) || new Set(options).size !== options.length) {
        throw new Error("Usage: npm run testnet:attach -- <circle-id> <stellar-address> <custody-reference> [--member-multisig] [--replace-unverified]");
      }
      const custody = options.includes("--member-multisig") ? "MEMBER_MULTISIG" : "SUPERVISED";
      const id = await attachWallet(connection.db, circleId, address, testnetAssetIssuer(), reference, custody, options.includes("--replace-unverified"));
      console.log(`Wallet ${id} registered for testnet verification.`);
    } else {
      console.log(await runObservedTick(connection.db, new HorizonTestnet(process.env.STELLAR_HORIZON_URL), "MANUAL_TICK"));
    }
  } finally {
    await connection.close();
  }
} else {
  throw new Error("Choose probe, attach or tick.");
}
