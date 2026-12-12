import { and, gte, lte } from "drizzle-orm";
import { workspaceConfigured } from "../../auth/config.ts";
import { demoEndpointEnabled, demoStorageMode } from "../../db/demo-persistence.ts";
import { database } from "../../db/runtime.ts";
import { runtimeCheckHours, runtimeChecks } from "../../db/schema.ts";
import { hourlyTimeline } from "./history.ts";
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
    demo: {
      mode: "SIMULATION", storage,
      available: demoEndpointEnabled() && (storage === "sqlite" || (storage === "postgres" && storageAvailable)),
    },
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
export async function publicCheckHistory(now = new Date()) {
  const hours = hourlyTimeline([], now);
  let entries: (typeof runtimeCheckHours.$inferSelect)[] = [];
  let available = false;
  if (process.env.DATABASE_URL) {
    try {
      entries = await database().select().from(runtimeCheckHours).where(and(
        gte(runtimeCheckHours.hour, new Date(hours[0].hour)), lte(runtimeCheckHours.hour, new Date(hours[hours.length - 1].hour)),
      ));
      available = true;
    } catch {
      // The status page can still show the latest checks while history storage is unavailable.
    }
  }
  return {
    available,
    stellar: hourlyTimeline(entries.filter(({ service }) => service === "STELLAR"), now),
    scheduler: hourlyTimeline(entries.filter(({ service }) => service === "SCHEDULED_TICK"), now),
  };
}
