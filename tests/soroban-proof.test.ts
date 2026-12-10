import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { Address, Networks, xdr } from "@stellar/stellar-sdk";
import { readTestnetProof, sorobanProofSchema } from "../src/server/integrations/stellar/soroban-proof.ts";

const proof = sorobanProofSchema.parse(JSON.parse(readFileSync(new URL("../contracts/circle-registry/testnet-proof.json", import.meta.url), "utf8")));

function map(fields: Record<string, xdr.ScVal>) {
  return xdr.ScVal.scvMap(Object.entries(fields).map(([key, val]) => new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(key), val })));
}

function ledger({ network = Networks.TESTNET, wasm = proof.wasmSha256, contractId = proof.contractId,
  threshold = proof.threshold, approvals = proof.threshold, terms = proof.termsHash, status = "Approved" } = {}) {
  return {
    getNetwork: async () => ({ passphrase: network, protocolVersion: "25" }),
    getLedgerEntries: async (...keys: xdr.LedgerKey[]) => {
      const values = [
        xdr.ScVal.scvContractInstance(new xdr.ScContractInstance({
          executable: xdr.ContractExecutable.contractExecutableWasm(Buffer.from(wasm, "hex")), storage: null,
        })),
        map({ members: xdr.ScVal.scvVec(proof.members.map((member) => new Address(member).toScVal())), threshold: xdr.ScVal.scvU32(threshold) }),
        map({ approvals: xdr.ScVal.scvU32(approvals), status: xdr.ScVal.scvVec([xdr.ScVal.scvSymbol(status)]), terms_hash: xdr.ScVal.scvBytes(Buffer.from(terms, "hex")) }),
      ];
      return {
        latestLedger: 100,
        entries: keys.map((key, index) => {
          assert.equal(key.type, "contractData");
          const data = { ...key.value, contract: new Address(contractId).toScAddress() };
          return {
            key: xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData(data)),
            val: xdr.LedgerEntryData.contractData(new xdr.ContractDataEntry({ ...data, ext: xdr.ExtensionPoint.v0(), val: values[index] })),
          };
        }),
      };
    },
  };
}

test("Soroban proof confirms the committed contract, membership, terms, and quorum", async () => {
  assert.deepEqual(await readTestnetProof(proof, ledger()), { latestLedger: 100, approvals: 2 });
  assert.equal(sorobanProofSchema.safeParse({ ...proof, voteTransactions: [proof.voteTransactions[0], proof.voteTransactions[0]] }).success, false);
});

test("Soroban proof rejects another network, contract address, or code hash", async () => {
  await assert.rejects(readTestnetProof(proof, ledger({ network: Networks.PUBLIC })), /network differs/);
  await assert.rejects(readTestnetProof(proof, ledger({ contractId: Address.contract(Buffer.alloc(32, 1)).toString() })), /WASM differs/);
  await assert.rejects(readTestnetProof(proof, ledger({ wasm: "f".repeat(64) })), /WASM differs/);
});

test("Soroban proof rejects altered terms, a mismatched threshold, and a round without quorum", async () => {
  await assert.rejects(readTestnetProof(proof, ledger({ terms: "f".repeat(64) })), /approval or terms differ/);
  await assert.rejects(readTestnetProof(proof, ledger({ threshold: 3 })), /membership or threshold differs/);
  await assert.rejects(readTestnetProof(proof, ledger({ approvals: 1 })), /approval or terms differ/);
  await assert.rejects(readTestnetProof(proof, ledger({ status: "Open" })), /approval or terms differ/);
});
