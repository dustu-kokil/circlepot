import postgres from "postgres";
import { supabaseCa } from "./supabase-ca.ts";

const loopbackHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function databaseTls(hostname: string) {
  if (loopbackHosts.has(hostname)) return undefined;
  if (hostname.endsWith(".pooler.supabase.com") || /^db\.[a-z0-9]+\.supabase\.co$/.test(hostname)) {
    return { ca: supabaseCa, rejectUnauthorized: true };
  }
  return { rejectUnauthorized: true };
}

export function connectPostgres(url: string, options: {
  max: number;
  connect_timeout?: number;
  idle_timeout?: number;
  max_pipeline?: number;
  query_timeout?: number;
  queue_timeout?: number;
}) {
  const target = new URL(url);
  if (!["postgres:", "postgresql:"].includes(target.protocol) || !target.hostname || target.hostname.includes(",") ||
      target.searchParams.has("host")) {
    throw new Error("Use a single-host Postgres connection URL.");
  }
  return postgres(url, { ...options, prepare: false, ssl: databaseTls(target.hostname.toLowerCase()) });
}
