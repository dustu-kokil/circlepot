import { database } from "@/server/db/runtime";
import { circleCommand } from "@/server/domain/circles/http";
import { verifyWalletChallenge, walletProofInput } from "@/server/domain/workspace/wallet";

export function POST(request: Request) {
  return circleCommand(request, walletProofInput, (_, userId, input) => verifyWalletChallenge(database(), userId, input.address, input.signature), 200, "wallet-verify");
}
