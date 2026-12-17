import { appOrigin } from "../src/server/auth/config.ts";
import { connectPostgres } from "../src/server/db/connection.ts";

type Check = { label: string; passed: boolean; detail: string };
const production = process.argv.includes("--production");
const afterMigration = production || process.argv.includes("--after-migrate");

function safeCode(error: unknown) {
  if (typeof error === "object" && error !== null && "code" in error &&
      typeof error.code === "string" && /^[A-Z0-9_]{2,32}$/.test(error.code)) return error.code;
  return "unavailable";
}

function projectRef(url: URL) {
  const direct = /^(?:db\.)?([a-z0-9]{20})\.supabase\.co$/i.exec(url.hostname);
  const poolUser = url.searchParams.get("user") ?? url.username;
  const pooled = url.hostname.endsWith(".pooler.supabase.com") ? /^[^.]+\.([a-z0-9]{20})$/i.exec(poolUser) : null;
  return (direct || pooled)?.[1]?.toLowerCase();
}

async function checkDatabase(label: string, connection: string | undefined, expectedProject: string | undefined, requireMigration: boolean, checkRuntimeRole = false): Promise<Check> {
  if (!connection) return { label, passed: false, detail: "environment variable missing" };
  let client: ReturnType<typeof connectPostgres> | undefined;
  try {
    const url = new URL(connection);
    const actualProject = projectRef(url);
    if (expectedProject && actualProject && expectedProject !== actualProject) {
      return { label, passed: false, detail: "connection belongs to a different Supabase project" };
    }
    client = connectPostgres(connection, { max: 1, connect_timeout: 6 });
    const [state] = await client<{ auth_schema: boolean; release_schema: boolean }[]>`
      select exists (select from pg_tables where schemaname = 'auth' and tablename = 'users') as auth_schema,
             (to_regclass('circlepot.runtime_checks') is not null and
              to_regclass('circlepot.runtime_check_hours') is not null and
              to_regclass('circlepot.wallet_identities') is not null and
              to_regclass('circlepot.wallet_login_challenges') is not null and
              to_regclass('circlepot.wallet_sessions') is not null and
              to_regclass('circlepot.request_limits') is not null and
              to_regclass('circlepot.stellar_refunds') is not null and
              (select count(*) = 15 from information_schema.columns where table_schema = 'circlepot' and
               (table_name, column_name) in (('circles', 'audit_listed'), ('profiles', 'email_reminders'), ('profiles', 'passport_slug'),
                 ('profiles', 'testnet_address'), ('profiles', 'wallet_challenge_expires_at'), ('round_members', 'payment_xdr'),
                 ('payout_intents', 'settled_at'), ('profiles', 'display_name'), ('profiles', 'contact_email'),
                 ('circles', 'audit_shared'), ('wallets', 'custody_mode'), ('rounds', 'reopened_at'), ('rounds', 'reopened_until'),
                 ('circles', 'cancelled_at'), ('circles', 'recovery_reason')))) as release_schema
    `;
    if (!state.auth_schema) return { label, passed: false, detail: "Supabase auth schema unavailable" };
    if (requireMigration && !state.release_schema) return { label, passed: false, detail: "CirclePot migrations still need applying" };
    if (checkRuntimeRole) {
      const [access] = await client<{ restricted: boolean; exposed: boolean }[]>`
        select not (current_user in ('postgres', 'service_role', 'supabase_admin') or
                    has_schema_privilege(current_user, 'circlepot', 'CREATE') or
                    exists (select from pg_roles where rolname = current_user and (rolsuper or rolcreaterole or rolbypassrls))) as restricted,
               exists (select from pg_roles where rolname in ('anon', 'authenticated') and
                        has_schema_privilege(oid, 'circlepot', 'USAGE')) as exposed
      `;
      if (access.exposed) return { label, passed: false, detail: "anonymous or authenticated Data API role has workspace schema access" };
      if (!access.restricted) return { label, passed: false, detail: "configure a dedicated runtime role without administrative privileges" };
    }
    return { label, passed: true, detail: state.release_schema ? "connection and release schema reachable" : "connection and auth schema reachable" };
  } catch (error) {
    return { label, passed: false, detail: safeCode(error) };
  } finally {
    await client?.end({ timeout: 1 }).catch(() => {});
  }
}

async function checkAuth(base: URL | undefined, key: string | undefined): Promise<Check> {
  const label = "GitHub OAuth provider";
  if (!base || !key) return { label, passed: false, detail: "Supabase URL or publishable key missing" };
  try {
    const response = await fetch(new URL("/auth/v1/settings", base), {
      headers: { apikey: key }, redirect: "error", signal: AbortSignal.timeout(6_000),
    });
    if (!response.ok) return { label, passed: false, detail: `HTTP ${response.status}` };
    const settings = await response.json() as { external?: { github?: boolean } };
    return settings.external?.github === true
      ? { label, passed: true, detail: "enabled in Supabase" }
      : { label, passed: false, detail: "enable the provider in Supabase Auth" };
  } catch (error) {
    return { label, passed: false, detail: safeCode(error) };
  }
}

const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL;
let base: URL | undefined;
if (supabase) {
  try {
    const parsed = new URL(supabase);
    if (parsed.protocol === "https:" && !parsed.username && !parsed.password && !parsed.search && !parsed.hash) base = parsed;
  } catch {
    // Invalid URLs are reported by the configuration check without printing the value.
  }
}
const expectedProject = base ? projectRef(base) : undefined;
let callback: string | undefined;
try {
  callback = `${appOrigin()}/auth/callback`;
} catch {
  // Keep misconfigured origins out of diagnostic output.
}
const results = await Promise.all([
  checkDatabase("Migration database", process.env.DATABASE_MIGRATION_URL, expectedProject, afterMigration),
  checkDatabase("Runtime database", process.env.DATABASE_URL, expectedProject, afterMigration, production),
  checkAuth(base, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY),
]);
results.push({
  label: "App callback origin",
  passed: Boolean(callback && (!production || callback.startsWith("https://"))),
  detail: production && !callback?.startsWith("https://") ? "set APP_BASE_URL to the stable production HTTPS origin"
    : callback ?? "set APP_BASE_URL to the exact app origin",
});
for (const { label, passed, detail } of results) console.log(`${passed ? "PASS" : "BLOCKED"} ${label} · ${detail}`);
if (base && !results[2].passed) console.log(`Copy the provider callback from Supabase into the GitHub OAuth app. Expected callback: ${new URL("/auth/v1/callback", base)}`);
if (results.some(({ passed }) => !passed)) process.exitCode = 1;
