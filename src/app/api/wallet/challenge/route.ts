import { appOrigin } from "@/server/auth/config";
import { database } from "@/server/db/runtime";
import { circleCommand } from "@/server/domain/circles/http";
import { issueWalletChallenge, walletChallengeInput } from "@/server/domain/workspace/wallet";

export function POST(request: Request) {
  return circleCommand(request, walletChallengeInput, (_, userId, input) => issueWalletChallenge(database(), userId, input.address, appOrigin()), 200, "wallet-challenge");
}
