import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

const url = process.env.DATABASE_MIGRATION_URL;
if (!url) throw new Error("Set DATABASE_MIGRATION_URL to the direct or session-mode connection first.");
const sql = postgres(url, { max: 1, prepare: false });
try {
  await migrate(drizzle(sql), { migrationsFolder: "./drizzle" });
  console.log("CirclePot migrations are up to date.");
} finally {
  await sql.end();
}
