import { z } from "zod";

const statusSchema = z.object({
  workspace: z.string(),
  stellar: z.object({ mode: z.string(), state: z.string() }),
  scheduler: z.object({ state: z.string() }),
  history: z.object({ available: z.boolean() }),
});

const [address, ...flags] = process.argv.slice(2);
let base: URL | undefined;
try {
  if (address) {
    const url = new URL(address);
    const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if ((url.protocol === "https:" || (loopback && url.protocol === "http:")) &&
      !url.username && !url.password && url.pathname === "/" && !url.search && !url.hash) base = url;
  }
} catch {
  // Report usage below without echoing a malformed URL.
}
if (!base || flags.some((flag) => flag !== "--scheduler")) {
  console.error("Usage: npm run release:smoke -- https://your-project.vercel.app [--scheduler]");
  process.exit(1);
}

const origin = base;
const checkScheduler = flags.includes("--scheduler");
const request = (path: string, method = "GET") => fetch(new URL(path, origin), {
  method, redirect: "manual", signal: AbortSignal.timeout(12_000),
});

const privateResponse = (response: Response) => {
  const cache = response.headers.get("cache-control") ?? "";
  return cache.includes("private") && cache.includes("no-store");
};

const fixtureId = "00000000-0000-4000-8000-000000000000";
const workspaceEndpoints = [
  ["GET", "/api/circles"], ["POST", "/api/circles"],
  ["GET", `/api/circles/${fixtureId}`],
  ...["invite", "join", "start", "wallet", "payment/prepare", "payment/submit"]
    .map((action) => ["POST", `/api/circles/${fixtureId}/${action}`]),
  ["POST", `/api/intents/${fixtureId}/vote`],
  ["POST", "/api/wallet/challenge"], ["POST", "/api/wallet/verify"], ["GET", "/api/wallet/balance"],
  ["GET", "/api/activity/export"],
];

const checks = [
  { label: "Public landing", run: async () => (await request("/")).ok },
  { label: "Sign-in has framing and cache protection", run: async () => {
    const response = await request("/auth");
    return response.ok && privateResponse(response) && response.headers.get("x-frame-options") === "DENY" &&
      response.headers.get("content-security-policy")?.includes("frame-ancestors 'none'") === true;
  } },
  { label: checkScheduler ? "Workspace Postgres, Testnet status, and scheduled tick" : "Workspace Postgres and Testnet status", run: async () => {
    const response = await request("/api/status");
    if (!response.ok) return false;
    const status = statusSchema.safeParse(await response.json());
    return status.success && status.data.workspace === "CONFIGURED" && status.data.stellar.mode === "TESTNET" &&
      status.data.history.available && (!checkScheduler ||
        (status.data.scheduler.state === "OBSERVED" && status.data.stellar.state === "OBSERVED"));
  } },
  { label: "Workspace sign-in redirect", run: async () => {
    const response = await request("/circles");
    const location = response.headers.get("location");
    if (!location || response.status < 300 || response.status >= 400) return false;
    const target = new URL(location, origin);
    return target.origin === origin.origin && target.pathname === "/auth" && privateResponse(response);
  } },
  { label: "Protected workspace endpoints require sign-in", run: async () => {
    const responses = await Promise.all(workspaceEndpoints.map(([method, path]) => request(path, method)));
    return responses.every((response) => response.status === 401 && privateResponse(response) &&
      response.headers.get("referrer-policy") === "no-referrer");
  } },
  { label: "OAuth callback without a code returns to sign-in", run: async () => {
    const response = await request("/auth/callback");
    const location = response.headers.get("location");
    if (!location || response.status < 300 || response.status >= 400 || !privateResponse(response)) return false;
    const target = new URL(location, origin);
    return target.origin === origin.origin && target.pathname === "/auth";
  } },
  { label: "Legacy simulation endpoints are disabled", run: async () => {
    const responses = await Promise.all([request("/api/demo"), request("/api/demo", "POST")]);
    return responses.every((response) => response.status === 404);
  } },
  { label: "Public audit rejects an invalid link or cursor", run: async () => {
    const invalidLink = await request("/api/public/circles/invalid/audit");
    const invalidCursor = await request(`/api/public/circles/${"0".repeat(48)}/audit?before=invalid`);
    return invalidLink.status === 404 && invalidCursor.status === 400;
  } },
  { label: "Live Soroban proof", run: async () => {
    const response = await request("/proof");
    return response.ok && (await response.text()).includes("Approval verified on Testnet");
  } },
  { label: "Scheduler endpoint rejects unauthenticated calls", run: async () => (await request("/api/internal/jobs/tick", "POST")).status === 401 },
];

const results = await Promise.allSettled(checks.map(({ run }) => run()));
for (const [index, result] of results.entries()) {
  const passed = result.status === "fulfilled" && result.value;
  console.log(`${passed ? "PASS" : "BLOCKED"} ${checks[index].label}`);
  if (!passed) process.exitCode = 1;
}
