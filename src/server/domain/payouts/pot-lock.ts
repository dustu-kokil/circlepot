import { and, eq } from "drizzle-orm";
import type { CircleTransaction } from "../../db/runtime.ts";
import { stellarRefunds, wallets } from "../../db/schema.ts";

export async function lockPot(tx: CircleTransaction, walletId: string) {
  const [wallet] = await tx.select({ id: wallets.id }).from(wallets).where(eq(wallets.id, walletId)).for("update");
  if (!wallet) throw new Error("The circle's pot could not be found.");
}

export async function requireNoPreparedRefund(tx: CircleTransaction, walletId: string) {
  const [refund] = await tx.select({ hash: stellarRefunds.transactionHash }).from(stellarRefunds)
    .where(and(eq(stellarRefunds.walletId, walletId), eq(stellarRefunds.status, "PREPARED")));
  if (refund) throw new Error(`Reconcile the prepared refund ${refund.hash} before preparing a payout.`);
}
