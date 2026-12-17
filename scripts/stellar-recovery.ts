import { openDatabase } from "../src/server/db/runtime.ts";
import { circleIdSchema } from "../src/server/domain/circles/rules.ts";
import {
  circleRecoveryStatus, closeCircleForRecovery, importTerminalPayment, prepareRefund, recordRefund, releaseRefund,
} from "../src/server/domain/payouts/recovery.ts";
import { HorizonTestnet } from "../src/server/integrations/stellar/horizon.ts";

const [command, id, argument, ...extra] = process.argv.slice(2);
const reasons = ["MISSED_CONTRIBUTION", "DECLINED_PAYOUT", "CUSTODY_LOSS"] as const;
const reason = reasons.find((entry) => entry === argument);

if (!circleIdSchema.safeParse(id).success || extra.length || !(
  (["status", "prepare", "release"].includes(command) && argument === undefined) ||
  (command === "close" && reason) ||
  (command === "import" && /^\d{1,20}$/.test(argument ?? "")) ||
  (command === "record" && /^[a-f0-9]{64}$/.test(argument ?? ""))
)) {
  throw new Error("Use status <circle-id>, close <circle-id> <reason>, import <circle-id> <operation-id>, prepare <payment-id>, record <payment-id> <hash>, or release <payment-id>.");
}

const horizon = new HorizonTestnet(process.env.STELLAR_HORIZON_URL);
const { db, close } = openDatabase();
try {
  const actions = {
    status: () => circleRecoveryStatus(db, horizon, id),
    close: () => closeCircleForRecovery(db, horizon, id, reason!),
    import: () => importTerminalPayment(db, horizon, id, argument),
    prepare: () => prepareRefund(db, horizon, id),
    record: () => recordRefund(db, horizon, id, argument),
    release: () => releaseRefund(db, horizon, id),
  };
  console.log(JSON.stringify(await actions[command as keyof typeof actions](), null, 2));
} finally {
  await close();
}
