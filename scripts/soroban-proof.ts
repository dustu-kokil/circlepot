import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { StrKey } from "@stellar/stellar-sdk";
import { z } from "zod";
import { readTestnetProof, sorobanProofSchema } from "../src/server/integrations/stellar/soroban-proof.ts";

const work = resolve(".circlepot/stellar-hackathon");
const contractRoot = resolve("contracts/circle-registry");
const wasm = resolve(contractRoot, "target/wasm32v1-none/release/circle_registry.wasm");
const fetched = resolve(work, "deployed-circle-registry.wasm");
const proofFile = resolve(contractRoot, "testnet-proof.json");
const checkpointFile = resolve(work, "deployment.json");
const identities = ["cp-organizer", "cp-member-two", "cp-member-three"] as const;
const threshold = 2;
const round = 1;
const hashPattern = /^[a-f0-9]{64}$/;
const roundSchema = z.object({
  approvals: z.number().int().nonnegative(),
  rejections: z.number().int().nonnegative(),
  status: z.union([z.string(), z.tuple([z.string()])]).transform((value) => typeof value === "string" ? value : value[0]),
});

function stellar(args: string[]) {
  const command = spawnSync("stellar", ["--config-dir", work, ...args], {
    encoding: "utf8", windowsHide: true, timeout: 90_000, maxBuffer: 1024 * 1024,
  });
  return {
    ok: command.status === 0,
    output: command.stdout?.trim() ?? "",
    diagnostics: command.stderr ?? "",
  };
}

function requireSuccess(result: ReturnType<typeof stellar>, step: string) {
  if (!result.ok) throw new Error(`${step} failed. ${result.diagnostics.trim()}`);
  return result;
}

function transactionHash(result: ReturnType<typeof stellar>) {
  const hash = /(?:transaction hash is|\/tx\/)[\s:]*([a-f0-9]{64})/i.exec(result.diagnostics)?.[1];
  if (!hash) throw new Error("Stellar CLI did not report the transaction hash.");
  return hash.toLowerCase();
}

function sha256(path: string) {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

function invoke(contractId: string, identity: string, send: "yes" | "no", args: string[]) {
  return stellar(["contract", "invoke", "--network", "testnet", "--id", contractId,
    "--source-account", identity, "--send", send, "--", ...args]);
}

function checkRound(contractId: string, circleId: string, approvals: number, status: "Open" | "Approved") {
  const result = requireSuccess(invoke(contractId, identities[0], "no", [
    "get_round", "--circle_id", circleId, "--round", String(round),
  ]), "Read Testnet round");
  const observed = roundSchema.parse(JSON.parse(result.output));
  if (observed.approvals !== approvals || observed.status !== status) {
    throw new Error("The on-chain result differs from the expected quorum state.");
  }
}

function deploy() {
  if (existsSync(proofFile)) {
    throw new Error("Testnet proof already exists. Run soroban:verify to check it.");
  }

  const members = identities.map((identity) => {
    const result = requireSuccess(stellar(["keys", "address", identity]), `Read Testnet identity ${identity}`);
    if (!StrKey.isValidEd25519PublicKey(result.output)) throw new Error("Expected a Stellar public account.");
    return result.output;
  });
  if (new Set(members).size !== 3) throw new Error("The proof requires three distinct wallets.");

  const localHash = sha256(wasm);
  const checkpoint = existsSync(checkpointFile)
    ? z.object({
      contractId: z.string().refine(StrKey.isValidContract),
      deploymentTransaction: z.string().regex(hashPattern),
      localHash: z.string().regex(hashPattern),
    }).parse(JSON.parse(readFileSync(checkpointFile, "utf8")))
    : null;
  if (checkpoint && checkpoint.localHash !== localHash) {
    throw new Error("The saved Testnet deployment uses a different WASM build.");
  }
  let contractId: string;
  let deploymentTransaction: string;
  if (checkpoint) {
    ({ contractId, deploymentTransaction } = checkpoint);
  } else {
    const deployed = requireSuccess(stellar([
      "contract", "deploy", "--network", "testnet", "--source-account", identities[0], "--wasm", wasm,
    ]), "Deploy CircleRegistry");
    contractId = deployed.output;
    if (!StrKey.isValidContract(contractId)) throw new Error("Stellar CLI did not return a contract ID.");
    deploymentTransaction = transactionHash(deployed);
    writeFileSync(checkpointFile, `${JSON.stringify({ contractId, deploymentTransaction, localHash }, null, 2)}\n`, { flag: "wx" });
  }

  const circleId = randomBytes(32).toString("hex");
  const termsHash = createHash("sha256").update(JSON.stringify(["circlepot-testnet-approval-proof-v1", circleId, round, members, threshold])).digest("hex");
  requireSuccess(invoke(contractId, identities[0], "yes", [
    "register_circle", "--circle_id", circleId, "--organizer", members[0],
    "--members", JSON.stringify(members), "--threshold", String(threshold),
  ]), "Register Testnet circle");
  const proposal = requireSuccess(invoke(contractId, identities[0], "yes", [
    "propose", "--circle_id", circleId, "--round", String(round), "--terms_hash", termsHash,
  ]), "Propose Testnet round");

  function vote(index: number, send: "yes" | "no") {
    return invoke(contractId, identities[index], send, [
      "vote", "--circle_id", circleId, "--round", String(round), "--terms_hash", termsHash,
      "--voter", members[index], "--approve", "true",
    ]);
  }

  checkRound(contractId, circleId, 0, "Open");
  const first = requireSuccess(vote(0, "yes"), "First Testnet vote");
  checkRound(contractId, circleId, 1, "Open");
  const duplicate = vote(0, "no");
  if (duplicate.ok || !/DuplicateVote|Contract[^\n]*#10|ContractError\(10\)/i.test(duplicate.diagnostics)) {
    throw new Error("Replay check did not return the expected duplicate-vote error.");
  }
  checkRound(contractId, circleId, 1, "Open");
  const second = requireSuccess(vote(1, "yes"), "Second Testnet vote");
  checkRound(contractId, circleId, 2, "Approved");
  requireSuccess(stellar(["contract", "fetch", "--network", "testnet", "--id", contractId, "--out-file", fetched]), "Fetch deployed WASM");
  if (sha256(fetched) !== localHash) throw new Error("Fetched WASM does not match the local build.");

  const rust = spawnSync("rustc", ["--version"], { encoding: "utf8", windowsHide: true });
  if (rust.status !== 0) throw new Error("Could not record the Rust compiler version.");
  const proof = {
    network: "testnet",
    contractId,
    deploymentTransaction,
    circleId,
    round,
    threshold,
    members,
    termsHash,
    proposalTransaction: transactionHash(proposal),
    voteTransactions: [transactionHash(first), transactionHash(second)],
    wasmSha256: localHash,
    rustVersion: rust.stdout.trim(),
    sourceSha256: Object.fromEntries(["Cargo.toml", "Cargo.lock", "src/lib.rs", "src/tests.rs"].map((path) => [path, sha256(resolve(contractRoot, path))])),
  };
  writeFileSync(proofFile, `${JSON.stringify(proof, null, 2)}\n`, { flag: "wx" });
  console.log(`Testnet proof written for ${contractId}. Two distinct votes reached quorum. Replay failed and the deployed WASM matched.`);
}

async function verify() {
  const proof = sorobanProofSchema.parse(JSON.parse(readFileSync(proofFile, "utf8")));
  let workingTreeMatches = true;
  for (const [path, hash] of Object.entries(proof.sourceSha256)) {
    if (sha256(resolve(contractRoot, path)) === hash) continue;
    workingTreeMatches = false;
    if (!proof.sourceCommit) throw new Error(`${path} differs from the recorded source.`);
    const archived = spawnSync("git", ["show", `${proof.sourceCommit}:contracts/circle-registry/${path}`], { windowsHide: true });
    if (archived.status !== 0 || createHash("sha256").update(archived.stdout).digest("hex") !== hash) {
      throw new Error(`The recorded source for ${path} could not be verified at ${proof.sourceCommit}.`);
    }
  }
  if (workingTreeMatches && existsSync(wasm) && sha256(wasm) !== proof.wasmSha256) {
    throw new Error("The local WASM differs from the recorded build.");
  }
  requireSuccess(stellar(["contract", "fetch", "--network", "testnet", "--id", proof.contractId, "--out-file", fetched]), "Fetch deployed WASM");
  if (sha256(fetched) !== proof.wasmSha256) throw new Error("The fetched WASM differs from the recorded hash.");
  const { latestLedger } = await readTestnetProof(proof);
  const source = workingTreeMatches ? "working tree" : `archived source ${proof.sourceCommit}`;
  console.log(`PASS ${source}, deployed WASM, and Testnet quorum at ledger ${latestLedger}.`);
}

mkdirSync(work, { recursive: true });
if (process.argv[2] === "deploy") deploy();
else if (process.argv[2] === "verify") await verify();
else throw new Error("Use soroban:deploy or soroban:verify.");
