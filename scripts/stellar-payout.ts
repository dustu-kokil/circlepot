import { openDatabase } from "../src/server/db/runtime.ts";
import { circleIdSchema } from "../src/server/domain/circles/rules.ts";
import { prepareStellarPayout, recordStellarPayout } from "../src/server/domain/payouts/stellar.ts";
import { HorizonTestnet } from "../src/server/integrations/stellar/horizon.ts";

const [command, intentId, hash] = process.argv.slice(2);
if (!circleIdSchema.safeParse(intentId).success ||
    !(command === "prepare" || (command === "record" && /^[a-f0-9]{64}$/.test(hash ?? "")))) {
  throw new Error("Use stellar:payout -- prepare <proposal-id> or stellar:payout -- record <proposal-id> <transaction-hash>.");
}
const horizon = new HorizonTestnet(process.env.STELLAR_HORIZON_URL);
const connection = openDatabase();
try {
  const outcome = command === "prepare"
    ? await prepareStellarPayout(connection.db, horizon, intentId)
    : await recordStellarPayout(connection.db, horizon, intentId, hash);
  console.log(JSON.stringify(outcome, null, 2));
} finally {
  await connection.close();
}
