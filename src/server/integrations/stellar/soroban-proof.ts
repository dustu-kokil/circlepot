import { Address, Networks, rpc, scValToNative, StrKey, xdr } from "@stellar/stellar-sdk";
import { z } from "zod";

const hashSchema = z.string().regex(/^[a-f0-9]{64}$/);
export const sorobanProofSchema = z.object({
  network: z.literal("testnet"),
  contractId: z.string().refine(StrKey.isValidContract),
  deploymentTransaction: hashSchema,
  circleId: hashSchema,
  round: z.number().int().min(1).max(0xffffffff),
  threshold: z.number().int().min(2),
  members: z.array(z.string().refine(StrKey.isValidEd25519PublicKey)).min(2).max(12),
  termsHash: hashSchema,
  proposalTransaction: hashSchema,
  voteTransactions: z.array(hashSchema),
  wasmSha256: hashSchema,
  rustVersion: z.string().min(1),
  sourceSha256: z.record(z.enum(["Cargo.toml", "Cargo.lock", "src/lib.rs", "src/tests.rs"]), hashSchema),
  sourceCommit: z.string().regex(/^[a-f0-9]{40}$/).optional(),
}).refine(({ members, threshold, deploymentTransaction, proposalTransaction, voteTransactions }) =>
  new Set(members).size === members.length && threshold <= members.length && threshold > members.length / 2 &&
  voteTransactions.length === threshold && new Set([deploymentTransaction, proposalTransaction, ...voteTransactions]).size === threshold + 2,
"Expected distinct members and transaction hashes for a majority quorum.");

type SorobanProof = z.infer<typeof sorobanProofSchema>;
const circleSchema = z.object({ members: z.array(z.string()), threshold: z.number() });
const roundSchema = z.object({
  status: z.tuple([z.literal("Approved")]),
  approvals: z.number().int(),
  terms_hash: z.instanceof(Uint8Array),
});

function readValue(entries: rpc.Api.LedgerEntryResult[], key: xdr.LedgerKey) {
  const entry = entries.find((entry) => entry.key.toXdr("base64") === key.toXdr("base64"));
  return entry?.val.type === "contractData" ? entry.val.contractData.val : undefined;
}

export async function readTestnetProof(proof: SorobanProof, server: Pick<rpc.Server, "getNetwork" | "getLedgerEntries"> =
  new rpc.Server(process.env.SOROBAN_RPC_URL || "https://soroban-testnet.stellar.org", { timeout: 6_000 })) {
  const contract = new Address(proof.contractId).toScAddress();
  const circleId = xdr.ScVal.scvBytes(Buffer.from(proof.circleId, "hex"));
  const key = (data: xdr.ScVal) => xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({
    contract, key: data, durability: xdr.ContractDataDurability.persistent,
  }));
  const instanceKey = key(xdr.ScVal.scvLedgerKeyContractInstance());
  const circleKey = key(xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Circle"), circleId]));
  const roundKey = key(xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Round"), circleId, xdr.ScVal.scvU32(proof.round)]));
  const [network, { entries, latestLedger }] = await Promise.all([
    server.getNetwork(), server.getLedgerEntries(instanceKey, circleKey, roundKey),
  ]);
  if (network.passphrase !== Networks.TESTNET) throw new Error("RPC network differs from Testnet.");

  const instance = readValue(entries, instanceKey);
  const executable = instance?.type === "scvContractInstance" ? instance.value.executable : undefined;
  if (executable?.type !== "contractExecutableWasm" || executable.wasmHash.toXdr("hex") !== proof.wasmSha256) {
    throw new Error("Testnet contract WASM differs from the proof.");
  }

  const circle = readValue(entries, circleKey);
  const decodedCircle = circleSchema.safeParse(circle && scValToNative(circle));
  if (!decodedCircle.success || decodedCircle.data.threshold !== proof.threshold ||
      decodedCircle.data.members.length !== proof.members.length ||
      decodedCircle.data.members.some((member, index) => member !== proof.members[index])) {
    throw new Error("Testnet membership or threshold differs from the proof.");
  }

  const round = readValue(entries, roundKey);
  const decodedRound = roundSchema.safeParse(round && scValToNative(round));
  if (!decodedRound.success || decodedRound.data.approvals !== proof.threshold ||
      Buffer.from(decodedRound.data.terms_hash).toString("hex") !== proof.termsHash) {
    throw new Error("Testnet approval or terms differ from the proof.");
  }

  return { latestLedger, approvals: decodedRound.data.approvals };
}
