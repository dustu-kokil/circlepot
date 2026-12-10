import { GaianClient, GaianError } from "@gaian-network/sdk";
import { z } from "zod";
import { formatUsdc, parseUsdc } from "../../../lib/stellar-amount.ts";
import { isStellarAccount } from "../stellar/horizon.ts";

const sampleVietQr = "00020101021238600010A00000072701300006970407011697040000000000180208QRIBFTTA53037045802VN63047A5B";
const chain = 148;
const sandboxQuote = z.object({
  success: z.literal(true),
  data: z.object({
    chainId: z.literal(chain),
    fiatCurrency: z.literal("VND"),
    fiatAmount: z.number().int().positive(),
    settlementCurrency: z.literal("USDC"),
    settlementAmount: z.string(),
    expiresAt: z.iso.datetime({ offset: true }),
  }),
});

export async function verifySandboxQuote(
  credentials: { apiKey: string; secretKey: string; userId: string },
  request: { payer: string; localAmount: number; approvedCap: string },
  fetcher: typeof fetch = fetch,
) {
  const cap = parseUsdc(request.approvedCap);
  if (!isStellarAccount(request.payer) || !Number.isSafeInteger(request.localAmount) || request.localAmount <= 0 || !cap) {
    throw new Error("Supply a Stellar public account, positive whole VND amount, and a USDC ceiling.");
  }
  const client = new GaianClient({
    environment: "sandbox", apiKey: credentials.apiKey, secretKey: credentials.secretKey,
    fetch: (input, init) => fetcher(input, { ...init, redirect: "error", signal: AbortSignal.timeout(8_000) }),
  });
  const params = {
    chainId: chain, country: "VN", amount: request.localAmount, qrString: sampleVietQr,
    settlementCurrency: "USDC", fromAddress: request.payer, userId: credentials.userId,
  };
  let response;
  try {
    response = await client.quote(params);
  } catch (error) {
    throw new Error(error instanceof GaianError ? `Gaian sandbox quote failed (${error.code}).` : "Gaian sandbox quote could not be reached.");
  }
  const result = sandboxQuote.safeParse(response);
  if (!result.success) throw new Error("Gaian did not return a compatible Stellar sandbox quote.");
  const quote = result.data.data;
  const debit = parseUsdc(quote.settlementAmount);
  if (debit === null || debit > cap || quote.fiatAmount !== request.localAmount || Date.parse(quote.expiresAt) <= Date.now()) {
    throw new Error("The quote exceeds its approved terms or has already expired.");
  }
  return { chainId: chain, localAmount: quote.fiatAmount, currency: quote.fiatCurrency, usdcDebit: formatUsdc(debit), expiresAt: quote.expiresAt };
}
