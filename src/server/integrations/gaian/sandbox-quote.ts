import { GaianClient, GaianError } from "@gaian-network/sdk";
import { z } from "zod";
import { formatUsdc, parseUsdc } from "../../../lib/stellar-amount.ts";
import { isStellarAccount } from "../stellar/horizon.ts";

const sampleVietQr = "00020101021238600010A00000072701300006970407011697040000000000180208QRIBFTTA53037045802VN63047A5B";
const chain = 148;
const country = "VN";
type SandboxKeys = { apiKey: string; secretKey: string };
const vnMarket = z.object({
  status: z.enum(["APPROVED", "NOT_STARTED", "PENDING", "REJECTED"]),
  action: z.string().nullish(),
});
const identityStatus = z.enum(["APPROVED", "VERIFIED", "NOT_STARTED", "PENDING", "REJECTED"]);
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

function sandboxClient({ apiKey, secretKey }: SandboxKeys, fetcher: typeof fetch) {
  return new GaianClient({
    apiKey, secretKey, environment: "sandbox",
    fetch: (input, init) => fetcher(input, { ...init, redirect: "error", signal: AbortSignal.timeout(8_000) }),
  });
}

export async function parseSandboxVietQr(credentials: SandboxKeys, fetcher: typeof fetch = fetch) {
  let response;
  try {
    response = await sandboxClient(credentials, fetcher).parseQr({ qrString: sampleVietQr, country });
  } catch (error) {
    throw new Error(error instanceof GaianError ? `Gaian sandbox QR parsing failed (${error.code}).` : "Gaian sandbox QR parsing could not be reached.");
  }
  if (!response.success || response.data?.isValid !== true || response.data.country !== country) {
    throw new Error("Gaian did not validate its sandbox VietQR sample.");
  }
  return { country, sample: "VietQR" };
}

async function getVietnamMarket(client: GaianClient, userId: string) {
  let user;
  try {
    user = await client.getUserById({ userId });
  } catch (error) {
    if (error instanceof GaianError && error.code === "NOT_FOUND") {
      throw new Error("GAIAN_USER_ID was not found under this sandbox tenant. Use a user from the same sandbox tenant as the API keys.");
    }
    throw new Error(error instanceof GaianError ? `Gaian sandbox user lookup failed (${error.code}).` : "Gaian sandbox user lookup could not be reached.");
  }
  if (user.data?.id !== userId) throw new Error("Gaian sandbox returned an unexpected user record for GAIAN_USER_ID.");

  let result;
  try {
    result = await client.getMarkets({ userId });
  } catch (error) {
    throw new Error(error instanceof GaianError ? `Gaian sandbox market lookup failed (${error.code}).` : "Gaian sandbox market lookup could not be reached.");
  }
  const market = vnMarket.safeParse(result.data?.markets[country]);
  if (!market.success) throw new Error("Gaian sandbox did not return a recognized Vietnam market status.");
  const identity = identityStatus.safeParse(typeof user.data.kycStatus === "string" ? user.data.kycStatus.toUpperCase() : undefined);
  return {
    status: market.data.status,
    identity: identity.success ? identity.data : "UNKNOWN" as const,
    contactSupport: market.data.action === "contact_support",
  };
}

export function getSandboxVietnamMarket(credentials: SandboxKeys & { userId: string }, fetcher: typeof fetch = fetch) {
  return getVietnamMarket(sandboxClient(credentials, fetcher), credentials.userId);
}

export function sandboxMarketBlock({ status, identity, contactSupport }: Awaited<ReturnType<typeof getSandboxVietnamMarket>>) {
  if (status === "APPROVED") return null;
  const identityApproved = identity === "APPROVED" || identity === "VERIFIED";
  const next = contactSupport || status === "REJECTED" || (status === "NOT_STARTED" && identityApproved)
    ? "Ask Gaian to review this sandbox user's Vietnam market access."
    : status === "PENDING" ? "Wait for Vietnam sandbox verification to finish."
      : "Ask Gaian for a Vietnam-approved sandbox user or instructions for its hosted sandbox KYC flow.";
  return `Gaian sandbox Vietnam market is ${status}. ${next}`;
}

export async function verifySandboxQuote(
  credentials: SandboxKeys & { userId: string },
  request: { payer: string; localAmount: number; approvedCap: string },
  fetcher: typeof fetch = fetch,
) {
  const cap = parseUsdc(request.approvedCap);
  if (!isStellarAccount(request.payer) || !Number.isSafeInteger(request.localAmount) || request.localAmount <= 0 || !cap) {
    throw new Error("Supply a Stellar public account, positive whole VND amount, and a USDC ceiling.");
  }
  const client = sandboxClient(credentials, fetcher);
  const blocked = sandboxMarketBlock(await getVietnamMarket(client, credentials.userId));
  if (blocked) throw new Error(blocked);
  const params = {
    chainId: chain, country, amount: request.localAmount, qrString: sampleVietQr,
    settlementCurrency: "USDC", fromAddress: request.payer, userId: credentials.userId,
  };
  let response;
  try {
    response = await client.quote(params);
  } catch (error) {
    if (error instanceof GaianError && (error.code === "FORBIDDEN" || error.code === "NOT_FOUND")) {
      throw new Error(`Gaian sandbox quote failed (${error.code}) with an approved Vietnam user. Ask Gaian to verify the tenant's Vietnam QR route for Stellar chain 148.`);
    }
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
