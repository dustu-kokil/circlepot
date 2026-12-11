import { z } from "zod";

const statusSchema = z.object({
  workspace: z.string(),
  stellar: z.object({ mode: z.string() }),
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

const checks = [
  { label: "Public landing", run: async () => (await request("/")).ok },
  { label: checkScheduler ? "Workspace Postgres, Testnet status, and scheduled tick" : "Workspace Postgres and Testnet status", run: async () => {
    const response = await request("/api/status");
    if (!response.ok) return false;
    const status = statusSchema.safeParse(await response.json());
    return status.success && status.data.workspace === "CONFIGURED" && status.data.stellar.mode === "TESTNET" &&
      status.data.history.available && (!checkScheduler || status.data.scheduler.state === "OBSERVED");
  } },
  { label: "Workspace sign-in redirect", run: async () => {
    const response = await request("/circles");
    const location = response.headers.get("location");
    if (!location || response.status < 300 || response.status >= 400) return false;
    const target = new URL(location, origin);
    return target.origin === origin.origin && target.pathname === "/sign-in";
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
