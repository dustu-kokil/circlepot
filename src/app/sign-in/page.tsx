import { redirect } from "next/navigation";
import { signInPath } from "@/server/auth/return-path";

export default async function LegacySignInPage({ searchParams }: {
  searchParams: Promise<{ next?: string; error?: string; auth?: string }>;
}) {
  const { next, error, auth } = await searchParams;
  const target = new URL(signInPath(next), "https://circlepot.invalid");
  if (typeof error === "string") target.searchParams.set("error", error);
  if (typeof auth === "string") target.searchParams.set("auth", auth);
  redirect(target.pathname + target.search);
}
