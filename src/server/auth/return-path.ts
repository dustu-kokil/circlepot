import { circleIdSchema, inviteTokenSchema } from "../../lib/circle-identifiers.ts";

export const authReturnCookie = "circlepot_auth_next";
export const authPath = "/auth";

export function workspaceReturnPath(value: unknown): string {
  if (typeof value !== "string" || !value.startsWith("/") || value.includes("\\")) return "/circles";
  const url = URL.parse(value, "https://circlepot.invalid");
  if (url?.origin !== "https://circlepot.invalid") return "/circles";
  if (["/circles", "/circles/new", "/approvals", "/activity", "/explore", "/profile"].includes(url.pathname)) return url.pathname;

  const [, root, id, action, extra] = url.pathname.split("/");
  if (root !== "circles" || !circleIdSchema.safeParse(id).success || extra !== undefined) return "/circles";
  if (action === undefined) return `/circles/${id}`;
  const invite = inviteTokenSchema.safeParse(url.searchParams.get("invite"));
  return action === "join" && invite.success ? invitePath(id, invite.data) : "/circles";
}

export function invitePath(circleId: string, token: string) {
  return `/circles/${circleId}/join?invite=${token}`;
}

export function signInPath(next: unknown) {
  return `${authPath}?${new URLSearchParams({ next: workspaceReturnPath(next) })}`;
}
