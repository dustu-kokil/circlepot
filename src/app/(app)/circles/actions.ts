"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import type { Feedback } from "@/lib/action-feedback";
import { requirePageUser } from "@/server/auth/session";
import { database } from "@/server/db/runtime";
import { circles } from "@/server/db/schema";
import { circleIdSchema } from "@/server/domain/circles/rules";

export async function updateAuditListing(id: string, form: FormData): Promise<Feedback> {
  const parsed = circleIdSchema.safeParse(id);
  if (!parsed.success) return { tone: "error", title: "Audit visibility could not be updated", detail: "Open the circle and try again." };
  const circleId = parsed.data;
  const userId = await requirePageUser(`/circles/${circleId}`);
  const listed = form.get("listed") === "on";
  try {
    const [updated] = await database().update(circles).set({ auditListed: listed })
      .where(and(eq(circles.id, circleId), eq(circles.organizerId, userId)))
      .returning({ id: circles.id });
    if (!updated) return { tone: "error", title: "Audit visibility could not be updated", detail: "Only the circle organizer can change this setting." };
  } catch {
    return { tone: "error", title: "Audit visibility could not be updated", detail: "Try saving the setting again." };
  }
  revalidatePath(`/circles/${circleId}`);
  revalidatePath("/explore");
  revalidatePath(`/public/circles/${circleId}`);
  return { tone: "success", title: listed ? "Audit listed in Explore" : "Audit removed from Explore" };
}
