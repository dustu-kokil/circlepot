import { workspaceConfigured } from "../../auth/config.ts";
import { demoStorageMode } from "../../db/demo-persistence.ts";
import { database } from "../../db/runtime.ts";
import { runtimeChecks } from "../../db/schema.ts";
import { checkFreshness } from "./observation.ts";

type Check = typeof runtimeChecks.$inferSelect;

export function observedState(check?: Check, now = new Date()) {
  const state = !check ? "UNVERIFIED"
    : now.getTime() - check.checkedAt.getTime() > checkFreshness ? "STALE"
    : check.outcome === "OK" ? "OBSERVED" : "UNAVAILABLE";
  return {
    state,
    checkedAt: check?.checkedAt.toISOString() ?? null,
    lastSuccessAt: check?.lastSuccessAt?.toISOString() ?? null,
  } as const;
}

export async function publicRuntimeStatus() {
  let checks: Check[] = [];
  let storageAvailable = false;
  if (process.env.DATABASE_URL) {
    try {
      checks = await database().select().from(runtimeChecks);
      storageAvailable = true;
    } catch {
      // Public status uses coarse states. Connection and migration details stay private.
    }
  }
  const storage = demoStorageMode();
  return {
    demo: { mode: "SIMULATION", storage, available: storage === "sqlite" || (storage === "postgres" && storageAvailable) },
    workspace: workspaceConfigured() ? storageAvailable ? "CONFIGURED" : "UNAVAILABLE" : "UNCONFIGURED",
    stellar: { mode: "TESTNET", ...observedState(checks.find((check) => check.service === "STELLAR")) },
    scheduler: {
      ...observedState(checks.find((check) => check.service === "SCHEDULED_TICK")),
      lastManualTickAt: checks.find((check) => check.service === "MANUAL_TICK")?.checkedAt.toISOString() ?? null,
    },
    fystack: { mode: "CUSTODY_VERIFICATION_PENDING" },
    gaian: { mode: "SETTLEMENT_DISABLED" },
  } as const;
}
