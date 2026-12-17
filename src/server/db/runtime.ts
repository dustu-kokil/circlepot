import { drizzle } from "drizzle-orm/postgres-js";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { connectPostgres } from "./connection.ts";
import * as schema from "./schema.ts";

export type CircleDatabase = PgDatabase<PgQueryResultHKT, typeof schema>;
export type CircleTransaction = Parameters<Parameters<CircleDatabase["transaction"]>[0]>[0];

export function openDatabase(url = process.env.DATABASE_URL) {
  if (!url) throw new Error("DATABASE_URL is required.");
  // Keep queries concurrent across connections without pipelining them through the transaction pooler.
  const connection = connectPostgres(url, {
    max: 3, max_pipeline: 1, connect_timeout: 5, idle_timeout: 20, query_timeout: 8, queue_timeout: 5,
  });
  return { db: drizzle(connection, { schema }), close: () => connection.end() };
}

export type RuntimeDatabase = ReturnType<typeof openDatabase>["db"];

let runtime: ReturnType<typeof openDatabase> | undefined;

export function database() {
  runtime ??= openDatabase();
  return runtime.db;
}
