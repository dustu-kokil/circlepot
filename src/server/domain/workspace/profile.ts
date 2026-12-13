import { z } from "zod";

export type EmailReminders = { due: boolean; approval: boolean; payout: boolean };
export const initialReminders: EmailReminders = { due: false, approval: false, payout: false };

export const profileDetailsSchema = z.object({
  displayName: z.string().trim().max(80, "Use 80 characters or fewer for your name.")
    .refine((name) => !/\p{Cc}/u.test(name), "Enter a name on a single line."),
  contactEmail: z.string().trim().max(254, "Use 254 characters or fewer for your email.")
    .refine((email) => email === "" || z.email().safeParse(email).success, "Enter a valid contact email."),
});
