import { getDemoStore } from "./demo-store.ts";
import { PostgresDemoStore } from "./postgres-demo-store.ts";
import { database } from "./runtime.ts";

export function demoEndpointEnabled() {
  return process.env.NODE_ENV === "development" && process.env.VERCEL !== "1";
}

export function demoStorageMode() {
  const setting = process.env.CIRCLEPOT_DEMO_STORAGE;
  if (setting && setting !== "sqlite" && setting !== "postgres") return "unavailable";
  if (setting === "postgres" || process.env.VERCEL === "1") {
    return process.env.DATABASE_URL ? "postgres" : "unavailable";
  }
  return "sqlite";
}

export function demoPersistence() {
  const mode = demoStorageMode();
  if (mode === "postgres") return new PostgresDemoStore(database());
  if (mode === "sqlite") return getDemoStore();
  return null;
}
