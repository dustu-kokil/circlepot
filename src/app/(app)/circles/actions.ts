"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { requirePageUser } from "@/server/auth/session";
import { database } from "@/server/db/runtime";
import { circles } from "@/server/db/schema";
import { circleIdSchema } from "@/server/domain/circles/rules";

export async function updateAuditListing(id: string, form: FormData) {
  const circleId = circleIdSchema.parse(id);
  const userId = await requirePageUser(`/circles/${circleId}`);
  await database().update(circles).set({ auditListed: form.get("listed") === "on" })
    .where(and(eq(circles.id, circleId), eq(circles.organizerId, userId)));
  revalidatePath(`/circles/${circleId}`);
  revalidatePath("/explore");
  revalidatePath(`/public/circles/${circleId}`);
}
