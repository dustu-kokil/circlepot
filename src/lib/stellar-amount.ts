export const stroopsPerUnit = 10_000_000n;
const maxStellarAmount = 9_223_372_036_854_775_807n;

export function parseUsdc(value: string) {
  if (!/^\d{1,12}(?:\.\d{1,7})?$/.test(value)) return null;
  const [whole, decimal = ""] = value.split(".");
  const stroops = BigInt(whole) * stroopsPerUnit + BigInt(decimal.padEnd(7, "0"));
  return stroops > 0n && stroops <= maxStellarAmount ? stroops : null;
}

export function fitsStellarAmount(amount: bigint) {
  return amount > 0n && amount <= maxStellarAmount;
}

export function formatUsdc(stroops: string | bigint) {
  const amount = BigInt(stroops);
  const fractional = (amount % stroopsPerUnit).toString().padStart(7, "0").replace(/0+$/, "").padEnd(2, "0");
  return `${amount / stroopsPerUnit}.${fractional}`;
}
