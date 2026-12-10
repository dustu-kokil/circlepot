import { stroopsPerUnit } from "./stellar-amount.ts";

export function rehearsalPayout(gross: bigint) {
  const fee = gross > 5_000_000n ? 5_000_000n : gross;
  const estimate = (gross - fee) * 25_000n / stroopsPerUnit;
  return { fee, estimate, minimum: estimate * 98n / 100n };
}
