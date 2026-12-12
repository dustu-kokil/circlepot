"use server";

import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { authClient, requirePageUser } from "@/server/auth/session";
import { database } from "@/server/db/runtime";
import { profiles } from "@/server/db/schema";

export async function saveReminders(form: FormData) {
  const userId = await requirePageUser("/profile");
  const emailReminders = { due: form.get("due") === "on", approval: form.get("approval") === "on", payout: form.get("payout") === "on" };
  await database().insert(profiles).values({ userId, createdAt: new Date(), emailReminders }).onConflictDoUpdate({
    target: profiles.userId, set: { emailReminders },
  });
  revalidatePath("/profile");
  redirect("/profile?tab=notifications&saved=1");
}

export async function changePassport(form: FormData) {
  const userId = await requirePageUser("/profile");
  const passportSlug = form.get("share") === "on" ? randomBytes(24).toString("hex") : null;
  await database().insert(profiles).values({ userId, createdAt: new Date(), passportSlug }).onConflictDoUpdate({
    target: profiles.userId, set: { passportSlug: passportSlug ? sql`coalesce(${profiles.passportSlug}, ${passportSlug})` : null },
  });
  revalidatePath("/profile");
  redirect("/profile?tab=passport");
}

export async function signOutAllDevices() {
  await requirePageUser("/profile");
  const client = await authClient();
  const result = await client?.auth.signOut({ scope: "global" });
  if (!result || result.error) redirect("/profile?tab=security&error=1");
  redirect("/sign-in");
}
