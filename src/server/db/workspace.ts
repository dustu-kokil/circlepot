import { cache } from "react";
import { database } from "./runtime.ts";
import { pendingApprovalsCount, workspaceApprovals } from "../domain/workspace/approvals.ts";
import { workspaceOverview } from "../domain/workspace/overview.ts";
import { linkedWallet } from "../domain/workspace/wallet.ts";

export const getWorkspaceApprovals = cache((userId: string) => workspaceApprovals(database(), userId));
export const getWorkspaceOverview = cache((userId: string) => workspaceOverview(database(), userId));
export const getLinkedWallet = cache((userId: string) => linkedWallet(database(), userId));

export const getPendingApprovalsCount = cache((userId: string) => pendingApprovalsCount(database(), userId));
