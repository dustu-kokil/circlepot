"use server";

import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { Feedback } from "@/lib/action-feedback";
import { endWorkspaceSession, requirePageUser } from "@/server/auth/session";
import { authPath } from "@/server/auth/return-path";
import { database } from "@/server/db/runtime";
import { profiles } from "@/server/db/schema";
import { profileDetailsSchema } from "@/server/domain/workspace/profile";

export async function saveProfileDetails(form: FormData): Promise<Feedback> {
  const userId = await requirePageUser("/profile");
  const details = profileDetailsSchema.safeParse({
    displayName: form.get("displayName"),
    contactEmail: form.get("contactEmail"),
  });
  if (!details.success) return { tone: "error", title: "Check your profile details", detail: details.error.issues[0].message };
  try {
    await database().insert(profiles).values({ userId, createdAt: new Date(), ...details.data }).onConflictDoUpdate({
      target: profiles.userId, set: details.data,
    });
  } catch {
    return { tone: "error", title: "Profile could not be saved", detail: "Try saving your details again." };
  }
  revalidatePath("/profile");
  return { tone: "success", title: "Profile saved" };
}

export async function saveReminders(form: FormData): Promise<Feedback> {
  const userId = await requirePageUser("/profile");
  const emailReminders = { due: form.get("due") === "on", approval: form.get("approval") === "on", payout: form.get("payout") === "on" };
  try {
    await database().insert(profiles).values({ userId, createdAt: new Date(), emailReminders }).onConflictDoUpdate({
      target: profiles.userId, set: { emailReminders },
    });
  } catch {
    return { tone: "error", title: "Preferences could not be saved", detail: "Try saving your email preferences again." };
  }
  revalidatePath("/profile");
  return { tone: "success", title: "Preferences saved" };
}

export async function changePassport(form: FormData): Promise<Feedback> {
  const userId = await requirePageUser("/profile");
  const passportSlug = form.get("share") === "on" ? randomBytes(24).toString("hex") : null;
  try {
    await database().insert(profiles).values({ userId, createdAt: new Date(), passportSlug }).onConflictDoUpdate({
      target: profiles.userId, set: { passportSlug: passportSlug ? sql`coalesce(${profiles.passportSlug}, ${passportSlug})` : null },
    });
  } catch {
    return { tone: "error", title: "Passport sharing could not be updated", detail: "Try changing sharing again." };
  }
  revalidatePath("/profile");
  return { tone: "success", title: passportSlug ? "Passport link ready" : "Passport sharing disabled" };
}

export async function signOutAllDevices(): Promise<Feedback> {
  await requirePageUser("/profile");
  const method = await endWorkspaceSession(true).catch(() => false);
  if (!method) {
    return { tone: "error", title: "Could not sign out all devices", detail: "Try again in a moment." };
  }
  redirect(authPath + (method === "wallet" ? "?auth=signed-out-wallets" : "?auth=signed-out-all"));
}
