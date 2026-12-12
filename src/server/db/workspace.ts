import { cache } from "react";
import { database } from "./runtime.ts";
import { isWaitingForMyVote, workspaceApprovals } from "../domain/workspace/approvals.ts";
import { workspaceOverview } from "../domain/workspace/overview.ts";

export const getWorkspaceApprovals = cache((userId: string) => workspaceApprovals(database(), userId));
export const getWorkspaceOverview = cache((userId: string) => workspaceOverview(database(), userId));

export async function getPendingApprovalsCount(userId: string) {
  return (await getWorkspaceApprovals(userId)).filter(isWaitingForMyVote).length;
}
