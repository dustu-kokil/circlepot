import { Networks, StrKey } from "@stellar/stellar-sdk";
import { z } from "zod";
import { stroopsPerUnit } from "../../../lib/stellar-amount.ts";

export const stellarTestnetHorizon = "https://horizon-testnet.stellar.org";
export const circleTestnetIssuer = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";
export const paymentPageSize = 12;

const cursorSchema = z.string().regex(/^\d{1,20}$/);
const hashSchema = z.string().regex(/^[a-f0-9]{64}$/);
const dateSchema = z.iso.datetime({ offset: true }).transform((value) => new Date(value));
const ledgerNumber = z.number().int().positive();
const amountSchema = z.string().regex(/^\d{1,12}(?:\.\d{1,7})?$/).transform((value) => {
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * stroopsPerUnit + BigInt(fraction.padEnd(7, "0"));
});

const rootSchema = z.object({
  network_passphrase: z.string(),
  history_latest_ledger: ledgerNumber,
  history_elder_ledger: ledgerNumber,
});
const ledgerSchema = z.object({
  sequence: ledgerNumber, hash: hashSchema, closed_at: dateSchema,
  base_reserve_in_stroops: z.number().int().positive(), base_fee_in_stroops: z.number().int().positive(),
});
const accountSchema = z.object({
  account_id: z.string(), sequence: z.string().regex(/^\d{1,20}$/).optional(),
  subentry_count: z.number().int().nonnegative(),
  num_sponsoring: z.number().int().nonnegative(),
  num_sponsored: z.number().int().nonnegative(),
  balances: z.array(z.object({
    asset_type: z.string(),
    asset_code: z.string().optional(),
    asset_issuer: z.string().optional(),
    balance: amountSchema,
    limit: amountSchema.optional(),
    buying_liabilities: amountSchema.optional(),
    selling_liabilities: amountSchema.optional(),
    is_authorized: z.boolean().optional(),
  })),
});
const accountAuthSchema = z.object({
  account_id: z.string(),
  thresholds: z.object({ med_threshold: z.number().int().min(0).max(255) }),
  signers: z.array(z.object({ key: z.string(), type: z.string(), weight: z.number().int().min(0).max(255) })),
});
const potAuthSchema = accountAuthSchema.extend({
  thresholds: accountAuthSchema.shape.thresholds.extend({
    low_threshold: z.number().int().min(0).max(255),
    high_threshold: z.number().int().min(0).max(255),
  }),
});
const operationSchema = z.object({
  id: cursorSchema, paging_token: cursorSchema, type: z.string(), transaction_successful: z.boolean(),
  transaction_hash: hashSchema, created_at: dateSchema,
  from: z.string().optional(), to: z.string().optional(), amount: amountSchema.optional(),
  from_muxed: z.string().optional(), to_muxed: z.string().optional(),
  asset_code: z.string().max(12).optional(), asset_issuer: z.string().optional(),
});
const paymentsSchema = z.object({ _embedded: z.object({ records: z.array(operationSchema) }) });
const transactionSchema = z.object({
  hash: hashSchema, successful: z.boolean(), memo_type: z.string(), memo: z.string().optional(),
  created_at: dateSchema.optional(),
});

export type StellarHead = { ledger: number; hash: string; oldestLedger: number; closedAt: Date };
export type StellarCheckpoint = Pick<StellarHead, "ledger" | "hash">;
export type IncomingStellarPayment = {
  id: string; hash: string; amount: bigint; assetCode: string | null; assetIssuer: string | null; closedAt: Date; memo: string | null;
  from?: string;
};
export type StellarPage = { entries: { cursor: string; payment: IncomingStellarPayment | null }[]; drained: boolean };
export type WalletInspection =
  | ({ ready: true; cursor: string } & StellarCheckpoint)
  | { ready: false; code: "ACCOUNT_MISSING" | "LOW_XLM" | "TRUSTLINE_NOT_READY" };
export interface StellarReader {
  inspectWallet(address: string, issuer: string, target: bigint, signal?: AbortSignal): Promise<WalletInspection>;
  head(signal?: AbortSignal, checkpoint?: StellarCheckpoint): Promise<StellarHead>;
  payments(address: string, cursor: string, signal?: AbortSignal): Promise<StellarPage>;
  hasMemberQuorum?(address: string, members: readonly string[], threshold: number, signal?: AbortSignal): Promise<boolean>;
}

export class HorizonFailure extends Error {
  readonly code: string;
  constructor(code: string) {
    super(code);
    this.code = code;
  }
}

export function isStellarAccount(address: string) {
  return StrKey.isValidEd25519PublicKey(address);
}

export function testnetAssetIssuer() {
  const issuer = process.env.USDC_ISSUER || circleTestnetIssuer;
  if (!isStellarAccount(issuer)) throw new Error("USDC_ISSUER must be a Stellar account address.");
  return issuer;
}

export class HorizonTestnet implements StellarReader {
  private readonly base: URL;
  private readonly fetcher: typeof fetch;

  constructor(baseUrl = stellarTestnetHorizon, fetcher = fetch) {
    this.base = new URL(baseUrl);
    if (this.base.protocol !== "https:" || this.base.username || this.base.password ||
        this.base.pathname !== "/" || this.base.search || this.base.hash) {
      throw new Error("STELLAR_HORIZON_URL must be an HTTPS origin.");
    }
    this.fetcher = fetcher;
  }

  private async read<T>(path: string, schema: z.ZodType<T>, signal?: AbortSignal, allowNotFound = false): Promise<T | null> {
    const timeout = AbortSignal.timeout(5_000);
    let response: Response;
    try {
      response = await this.fetcher(new URL(path, this.base), {
        cache: "no-store", redirect: "error", signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
    } catch {
      throw new HorizonFailure("HORIZON_UNAVAILABLE");
    }
    if (response.status === 410) throw new HorizonFailure("LEDGER_HISTORY_GAP");
    if (allowNotFound && response.status === 404) return null;
    if (!response.ok) throw new HorizonFailure("HORIZON_UNAVAILABLE");
    const body = await response.json().catch(() => null);
    const parsed = schema.safeParse(body);
    if (!parsed.success) throw new HorizonFailure("HORIZON_INVALID_RESPONSE");
    return parsed.data;
  }

  private async headWithReserve(signal?: AbortSignal) {
    const root = await this.read("/", rootSchema, signal);
    if (!root || root.network_passphrase !== Networks.TESTNET) throw new HorizonFailure("HORIZON_WRONG_NETWORK");
    const ledger = await this.read(`/ledgers/${root.history_latest_ledger}`, ledgerSchema, signal);
    if (!ledger || ledger.sequence !== root.history_latest_ledger) throw new HorizonFailure("HORIZON_INVALID_RESPONSE");
    return { root, ledger };
  }

  async accountBalances(address: string, issuer: string, signal?: AbortSignal) {
    if (!isStellarAccount(address) || !isStellarAccount(issuer)) throw new HorizonFailure("INVALID_WALLET_ADDRESS");
    const account = await this.readTestnetAccount(address, accountSchema, signal);
    if (!account) return null;
    if (account.account_id !== address) throw new HorizonFailure("HORIZON_INVALID_RESPONSE");
    const xlm = account.balances.find((line) => line.asset_type === "native");
    if (!xlm) throw new HorizonFailure("HORIZON_INVALID_RESPONSE");
    const usdc = account.balances.find((line) => line.asset_code === "USDC" && line.asset_issuer === issuer);
    return { xlm: xlm.balance, usdc: usdc?.balance ?? null };
  }

  private async readTestnetAccount<T>(address: string, schema: z.ZodType<T>, signal?: AbortSignal) {
    const [root, account] = await Promise.all([
      this.read("/", rootSchema, signal),
      this.read(`/accounts/${address}`, schema, signal, true),
    ]);
    if (root?.network_passphrase !== Networks.TESTNET) throw new HorizonFailure("HORIZON_WRONG_NETWORK");
    return account;
  }

  async head(signal?: AbortSignal, checkpoint?: StellarCheckpoint): Promise<StellarHead> {
    const { root, ledger } = await this.headWithReserve(signal);
    if (checkpoint) {
      if (checkpoint.ledger < root.history_elder_ledger || checkpoint.ledger > ledger.sequence) {
        throw new HorizonFailure("LEDGER_HISTORY_GAP");
      }
      const previous = checkpoint.ledger === ledger.sequence ? ledger
        : await this.read(`/ledgers/${checkpoint.ledger}`, ledgerSchema, signal, true);
      if (!previous || previous.sequence !== checkpoint.ledger || previous.hash !== checkpoint.hash) {
        throw new HorizonFailure("LEDGER_HISTORY_GAP");
      }
    }
    return { ledger: ledger.sequence, hash: ledger.hash, oldestLedger: root.history_elder_ledger, closedAt: ledger.closed_at };
  }

  async inspectWallet(address: string, issuer: string, target: bigint, signal?: AbortSignal): Promise<WalletInspection> {
    if (!isStellarAccount(address) || !isStellarAccount(issuer) || address === issuer) {
      throw new HorizonFailure("INVALID_WALLET_ADDRESS");
    }
    const { ledger } = await this.headWithReserve(signal);
    const account = await this.read(`/accounts/${address}`, accountSchema, signal, true);
    if (!account) return { ready: false, code: "ACCOUNT_MISSING" };
    if (account.account_id !== address) throw new HorizonFailure("HORIZON_INVALID_RESPONSE");
    const xlm = account.balances.find((balance) => balance.asset_type === "native");
    const reserveCount = BigInt(2 + account.subentry_count + account.num_sponsoring - account.num_sponsored);
    if (reserveCount < 0n) throw new HorizonFailure("HORIZON_INVALID_RESPONSE");
    const xlmRequired = reserveCount * BigInt(ledger.base_reserve_in_stroops) + BigInt(ledger.base_fee_in_stroops);
    if (!xlm || xlm.balance - (xlm.selling_liabilities ?? 0n) < xlmRequired) return { ready: false, code: "LOW_XLM" };
    if (!hasReceivingCapacity(account, issuer, target)) return { ready: false, code: "TRUSTLINE_NOT_READY" };
    const history = await this.read(`/accounts/${address}/payments?order=desc&limit=1`, paymentsSchema, signal);
    if (!history || history._embedded.records.length > 1) throw new HorizonFailure("HORIZON_INVALID_RESPONSE");
    return { ready: true, cursor: history._embedded.records[0]?.paging_token ?? "0", ledger: ledger.sequence, hash: ledger.hash };
  }

  async canReceivePayment(address: string, issuer: string, amount: bigint) {
    if (!isStellarAccount(address) || !isStellarAccount(issuer) || address === issuer) return false;
    const account = await this.readTestnetAccount(address, accountSchema);
    return account?.account_id === address && hasReceivingCapacity(account, issuer, amount);
  }

  async paymentSource(address: string, issuer: string, amount: bigint) {
    const { ledger } = await this.headWithReserve();
    const account = await this.read(`/accounts/${address}`, accountSchema, undefined, true);
    if (!account?.sequence || account.account_id !== address) return null;
    const trustline = account.balances.find((balance) => balance.asset_code === "USDC" && balance.asset_issuer === issuer);
    if (!trustline?.is_authorized || trustline.balance - (trustline.selling_liabilities ?? 0n) < amount) return null;
    const xlm = account.balances.find((balance) => balance.asset_type === "native");
    const reserve = BigInt(2 + account.subentry_count + account.num_sponsoring - account.num_sponsored) * BigInt(ledger.base_reserve_in_stroops);
    if (!xlm || reserve < 0n || xlm.balance - (xlm.selling_liabilities ?? 0n) < reserve + BigInt(ledger.base_fee_in_stroops)) return null;
    return { sequence: account.sequence, fee: ledger.base_fee_in_stroops.toString(), closedAt: ledger.closed_at };
  }

  async transaction(hash: string) {
    if (!hashSchema.safeParse(hash).success) throw new HorizonFailure("HORIZON_INVALID_HASH");
    const transaction = await this.read(`/transactions/${hash}`, transactionSchema, undefined, true);
    if (transaction && transaction.hash !== hash) throw new HorizonFailure("HORIZON_INVALID_RESPONSE");
    return transaction;
  }

  async incomingRefundOriginal(operationId: string, pot: string, issuer: string) {
    if (!cursorSchema.safeParse(operationId).success) throw new HorizonFailure("HORIZON_INVALID_OPERATION");
    const op = await this.read(`/operations/${operationId}`, operationSchema);
    if (!op || op.id !== operationId || op.type !== "payment" || !op.transaction_successful ||
        op.to !== pot || !op.from || op.from === pot || !isStellarAccount(op.from) || op.from_muxed || op.to_muxed ||
        op.asset_code !== "USDC" || op.asset_issuer !== issuer || !op.amount || op.amount <= 0n) {
      throw new Error("The ledger operation is not a supported Testnet USDC payment from a classic account into this pot.");
    }
    return { sender: op.from, amount: op.amount, hash: op.transaction_hash, closedAt: op.created_at, cursor: op.paging_token };
  }

  async coversTransactionWindow(head: StellarHead, startedAt: Date) {
    const oldest = await this.read(`/ledgers/${head.oldestLedger}`, ledgerSchema);
    return Boolean(oldest && oldest.sequence === head.oldestLedger && oldest.closed_at <= startedAt);
  }

  async hasMemberQuorum(address: string, members: readonly string[], threshold: number, signal?: AbortSignal) {
    const expected = new Set(members);
    if (!isStellarAccount(address) || expected.has(address) || expected.size !== members.length ||
        threshold < 2 || threshold <= members.length / 2 || threshold > members.length) return false;
    const account = await this.readTestnetAccount(address, potAuthSchema, signal);
    if (account?.account_id !== address) return false;
    const { low_threshold, med_threshold, high_threshold } = account.thresholds;
    if ([low_threshold, med_threshold, high_threshold].some((level) => level !== threshold)) return false;
    const active = account.signers.filter(({ weight }) => weight > 0);
    return active.length === expected.size && active.every(({ key, type, weight }) =>
      type === "ed25519_public_key" && weight === 1 && expected.delete(key));
  }

  async canAuthenticate(address: string) {
    if (!isStellarAccount(address)) return false;
    const account = await this.readTestnetAccount(address, accountAuthSchema);
    if (!account) return true; // Unfunded accounts authenticate with their own key.
    return account.account_id === address && account.signers.some((signer) =>
      signer.key === address && signer.type === "ed25519_public_key" &&
      signer.weight >= Math.max(1, account.thresholds.med_threshold));
  }

  async submit(xdr: string) {
    await this.headWithReserve();
    const response = await this.fetcher(new URL("/transactions", this.base), {
      method: "POST", body: new URLSearchParams({ tx: xdr }), redirect: "error",
      cache: "no-store", signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) return null;
    return transactionSchema.parse(await response.json());
  }

  async payments(address: string, cursor: string, signal?: AbortSignal): Promise<StellarPage> {
    if (!isStellarAccount(address) || !cursorSchema.safeParse(cursor).success) throw new HorizonFailure("INVALID_LEDGER_CURSOR");
    const result = await this.read(
      `/accounts/${address}/payments?order=asc&limit=${paymentPageSize}&cursor=${cursor}`, paymentsSchema, signal,
    );
    if (!result || result._embedded.records.length > paymentPageSize) throw new HorizonFailure("HORIZON_INVALID_RESPONSE");
    const operations = result._embedded.records;
    const supported = new Set(["payment", "path_payment_strict_send", "path_payment_strict_receive"]);
    const incoming = operations.filter((op) => op.transaction_successful && op.to === address && supported.has(op.type));
    const selected = new Set(incoming.map((op) => op.id));
    const hashes = new Set(incoming.map((op) => op.transaction_hash));
    const memos = new Map(await Promise.all([...hashes].map(async (hash) => {
      const transaction = await this.read(`/transactions/${hash}`, transactionSchema, signal);
      if (!transaction?.successful || transaction.hash !== hash) throw new HorizonFailure("HORIZON_INVALID_RESPONSE");
      return [hash, transaction.memo_type === "text" ? transaction.memo ?? null : null] as const;
    })));

    let last = BigInt(cursor);
    const entries = operations.map((op) => {
      const next = BigInt(op.paging_token);
      if (next <= last) throw new HorizonFailure("HORIZON_INVALID_RESPONSE");
      last = next;
      if (!selected.has(op.id)) return { cursor: op.paging_token, payment: null };
      if (op.amount === undefined || op.amount <= 0n) throw new HorizonFailure("HORIZON_INVALID_RESPONSE");
      return { cursor: op.paging_token, payment: {
        id: op.id, hash: op.transaction_hash, amount: op.amount, from: op.from,
        assetCode: op.asset_code ?? null, assetIssuer: op.asset_issuer ?? null,
        closedAt: op.created_at, memo: memos.get(op.transaction_hash) ?? null,
      } };
    });
    return { entries, drained: entries.length < paymentPageSize };
  }
}

function hasReceivingCapacity(account: z.infer<typeof accountSchema>, issuer: string, amount: bigint) {
  const trustline = account.balances.find((balance) => balance.asset_code === "USDC" && balance.asset_issuer === issuer);
  return Boolean(trustline?.is_authorized && trustline.limit !== undefined &&
    trustline.limit - trustline.balance - (trustline.buying_liabilities ?? 0n) >= amount);
}
