"use server";

import { revalidatePath } from "next/cache";
import type { Feedback } from "@/lib/action-feedback";
import { requirePageUser } from "@/server/auth/session";
import { circleService } from "@/server/db/circles";
import { database } from "@/server/db/runtime";
import { CircleFailure, circleIdSchema } from "@/server/domain/circles/rules";
import { reopenPayoutVote } from "@/server/domain/payouts/rehearsal";

export async function updateAuditVisibility(id: string, form: FormData): Promise<Feedback> {
  const parsed = circleIdSchema.safeParse(id);
  if (!parsed.success) return { tone: "error", title: "Audit visibility could not be updated", detail: "Open the circle and try again." };
  const circleId = parsed.data;
  const userId = await requirePageUser(`/circles/${circleId}`);
  const shared = form.get("shared") === "on";
  const listed = form.get("listed") === "on";
  try {
    await circleService().setAuditVisibility(userId, circleId, shared, listed);
  } catch {
    return { tone: "error", title: "Audit visibility could not be updated", detail: "Try saving the setting again." };
  }
  revalidatePath(`/circles/${circleId}`);
  revalidatePath("/explore");
  revalidatePath(`/public/circles/${circleId}`);
  return { tone: "success", title: shared ? (listed ? "Audit listed in Explore" : "Audit link enabled") : "Audit sharing disabled" };
}

export async function reopenContributionAction(circleId: string, round: number): Promise<Feedback> {
  if (!circleIdSchema.safeParse(circleId).success || !Number.isSafeInteger(round) || round < 1 || round > 12) {
    return { tone: "error", title: "Invalid round" };
  }
  const path = `/circles/${circleId}`;
  const userId = await requirePageUser(path);
  try {
    await circleService().reopenContributionWindow(userId, circleId, round);
  } catch (error) {
    return { tone: "error", title: "Could not reopen contributions", detail: error instanceof CircleFailure ? error.message : undefined };
  }
  revalidatePath(path);
  return { tone: "success", title: "Contributions reopened for 24 hours" };
}

export async function reopenPayoutVoteAction(circleId: string, intentId: string, revision: number): Promise<Feedback> {
  if (!circleIdSchema.safeParse(circleId).success || !circleIdSchema.safeParse(intentId).success || revision !== 1) {
    return { tone: "error", title: "Invalid proposal" };
  }
  const path = `/circles/${circleId}`;
  const userId = await requirePageUser(path);
  try {
    await reopenPayoutVote(database(), userId, circleId, intentId, revision);
  } catch (error) {
    return { tone: "error", title: "Could not reopen voting", detail: error instanceof CircleFailure ? error.message : undefined };
  }
  revalidatePath(path);
  revalidatePath("/approvals");
  return { tone: "success", title: "A fresh payout vote is open" };
}
