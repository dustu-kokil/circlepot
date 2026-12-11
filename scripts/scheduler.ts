import { connectPostgres } from "../src/server/db/connection.ts";

const connectionUrl = process.env.DATABASE_MIGRATION_URL;
const secret = process.env.JOB_TICK_SECRET;
const base = process.env.APP_BASE_URL;
if (!connectionUrl || !base || !secret || secret.length < 32) {
  throw new Error("Configure DATABASE_MIGRATION_URL, APP_BASE_URL and a JOB_TICK_SECRET of at least 32 characters.");
}
const origin = new URL(base);
if (origin.protocol !== "https:" || origin.username || origin.password || origin.pathname !== "/" || origin.search || origin.hash) {
  throw new Error("APP_BASE_URL must be the stable HTTPS origin for this deployment.");
}

const tickCommand = `
  select net.http_post(
    url := origin.decrypted_secret || '/api/internal/jobs/tick',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'Authorization', 'Bearer ' || token.decrypted_secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  )
  from vault.decrypted_secrets AS origin
  cross join vault.decrypted_secrets AS token
  where origin.name = 'circlepot_app_origin' and token.name = 'circlepot_job_tick_secret';
`;

const connection = connectPostgres(connectionUrl, { max: 1, connect_timeout: 8 });
try {
  await connection.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtext('circlepot.scheduler'))`;
    for (const [name, value] of [["circlepot_app_origin", origin.origin], ["circlepot_job_tick_secret", secret]]) {
      const [stored] = await tx<{ id: string }[]>`select id from vault.secrets where name = ${name}`;
      if (stored) await tx`select vault.update_secret(${stored.id}::uuid, ${value}::text)`;
      else await tx`select vault.create_secret(${value}::text, ${name}::text)`;
    }
    await tx`select cron.schedule('circlepot-testnet-tick', '* * * * *', ${tickCommand})`;
  });
  console.log("The CirclePot testnet tick is scheduled once per minute.");
} catch {
  console.error("Scheduler setup failed. Check Supabase Cron, pg_net, Vault, and the migration connection permissions.");
  process.exitCode = 1;
} finally {
  await connection.end();
}
