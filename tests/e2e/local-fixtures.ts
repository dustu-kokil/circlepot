import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { setTimeout } from "node:timers/promises";
import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { connectPostgres } from "../../src/server/db/connection.ts";
import { openDatabase } from "../../src/server/db/runtime.ts";

export function listen(server: Server) {
  server.listen(0, "127.0.0.1");
  return once(server, "listening").then(() => {
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Expected a local TCP port.");
    return `http://127.0.0.1:${address.port}`;
  });
}

export async function stopHttp(server: Server) {
  server.closeAllConnections();
  await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
}

export function testPerson(name: string) {
  return {
    id: randomUUID(), aud: "authenticated", role: "authenticated", email: `${name.toLowerCase()}@example.test`,
    app_metadata: { provider: "github" }, user_metadata: { full_name: name },
  };
}

type Person = ReturnType<typeof testPerson>;
const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

export async function startTestAuth(appOrigin: string, people: Person[]) {
  const key = randomBytes(32);
  const codes = new Map<string, { person: Person; challenge: string }>();
  const sessions = new Map<string, Person>();
  let rejectLogout = false;
  let origin = "";

  function reply(response: ServerResponse, body: unknown, status = 200) {
    response.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(body));
  }

  async function handle(request: IncomingMessage, response: ServerResponse) {
    const url = new URL(request.url ?? "/", origin);
    if (url.pathname === "/auth/v1/authorize") {
      const target = new URL(url.searchParams.get("redirect_to") ?? "/", appOrigin);
      if (target.origin !== appOrigin || target.pathname !== "/auth/callback" || url.searchParams.get("provider") !== "github") {
        return reply(response, { error: "Unexpected OAuth settings in the test." }, 400);
      }
      const choice = request.headers.cookie?.match(/(?:^|; )fixture-account=([^;]+)/)?.[1];
      const person = people.find(({ id }) => id === choice);
      const challenge = url.searchParams.get("code_challenge");
      if (person && challenge) {
        const code = randomUUID();
        codes.set(code, { person, challenge });
        target.searchParams.set("code", code);
      } else {
        target.searchParams.set("error", "access_denied");
      }
      response.writeHead(302, { Location: target.href }).end();
      return;
    }

    if (url.pathname === "/auth/v1/token" && url.searchParams.get("grant_type") === "pkce") {
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      const body = JSON.parse(Buffer.concat(chunks).toString()) as { auth_code: string; code_verifier: string };
      const code = codes.get(body.auth_code);
      codes.delete(body.auth_code);
      if (!code || createHash("sha256").update(body.code_verifier).digest("base64url") !== code.challenge) {
        return reply(response, { message: "The fixture authorization could not be verified." }, 400);
      }
      const expiresAt = Math.floor(Date.now() / 1000) + 3600;
      const claims = encode({ sub: code.person.id, aud: "authenticated", iss: `${origin}/auth/v1`, exp: expiresAt, session_id: randomUUID() });
      const unsigned = `${encode({ alg: "HS256", typ: "JWT" })}.${claims}`;
      const accessToken = `${unsigned}.${createHmac("sha256", key).update(unsigned).digest("base64url")}`;
      sessions.set(accessToken, code.person);
      return reply(response, { access_token: accessToken, refresh_token: randomUUID(), token_type: "bearer", expires_in: 3600, user: code.person });
    }

    const token = request.headers.authorization?.replace(/^Bearer /, "") ?? "";
    const user = sessions.get(token);
    if (!user) return reply(response, { message: "Fixture session is unavailable." }, 401);
    if (url.pathname === "/auth/v1/user") return reply(response, user);
    if (url.pathname === "/auth/v1/logout") {
      if (rejectLogout) return reply(response, { message: "Fixture logout was rejected." }, 400);
      if (url.searchParams.get("scope") === "global") {
        for (const [session, person] of sessions) if (person.id === user.id) sessions.delete(session);
      } else {
        sessions.delete(token);
      }
      return reply(response, {});
    }
    return reply(response, { message: "Unknown fixture route." }, 404);
  }

  const server = createServer((request, response) => { void handle(request, response).catch(() => reply(response, { message: "OAuth fixture failed." }, 500)); });
  origin = await listen(server);
  return { origin, failLogout: (value: boolean) => { rejectLogout = value; }, close: () => stopHttp(server) };
}

export async function createTestDatabase(people: Person[]) {
  const address = process.env.CIRCLEPOT_E2E_DATABASE_URL;
  if (!address) throw new Error("Set CIRCLEPOT_E2E_DATABASE_URL to an isolated local PostgreSQL instance.");
  const target = new URL(address);
  if (!["127.0.0.1", "[::1]"].includes(target.hostname) || target.search || target.hash) {
    throw new Error("The end-to-end PostgreSQL URL must use a loopback IP and no connection overrides.");
  }
  const name = "circlepot_e2e_" + randomBytes(8).toString("hex");
  const admin = connectPostgres(address, { max: 1, connect_timeout: 5 });
  const drop = async () => {
    try { await admin`drop database ${admin(name)} with (force)`; }
    finally { await admin.end({ timeout: 1 }); }
  };
  try {
    await admin`create database ${admin(name)}`;
  } catch (error) {
    await admin.end({ timeout: 1 });
    throw error;
  }
  target.pathname = "/" + name;
  const database = openDatabase(target.href);
  try {
    await database.db.execute(sql`create schema auth`);
    await database.db.execute(sql`create table auth.users (id uuid primary key)`);
    await migrate(database.db, { migrationsFolder: "./drizzle" });
    for (const { id } of people) await database.db.execute(sql`insert into auth.users(id) values (${id})`);
  } catch (error) {
    await database.close();
    await drop();
    throw error;
  }
  return { db: database.db, url: target.href, close: async () => { await database.close(); await drop(); } };
}

export async function startTestApp(port: string, environment: Record<string, string>) {
  const app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", port], {
    env: { ...process.env, ...environment, NEXT_TELEMETRY_DISABLED: "1", NODE_ENV: "production" },
    windowsHide: true, stdio: ["ignore", "pipe", "pipe"],
  });
  const stopped = once(app, "exit");
  function stop() {
    if (app.exitCode !== null || !app.pid) return;
    if (process.platform === "win32") spawnSync("taskkill.exe", ["/PID", String(app.pid), "/T", "/F"], { windowsHide: true });
    else app.kill();
  }
  let output = "";
  function collect(chunk: Buffer) { output = (output + chunk.toString()).slice(-10_000); }
  app.stdout.on("data", collect);
  app.stderr.on("data", collect);
  try {
    for (let attempt = 0; attempt < 80 && app.exitCode === null; attempt++) {
      try {
        const response = await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(1_000) });
        if (response.ok) return { close: async () => { stop(); await stopped; }, logs: () => output };
      } catch { /* Keep waiting while Next starts. */ }
      await setTimeout(250);
    }
    assert.fail("The test app did not start.\n" + output);
  } catch (error) {
    stop();
    await stopped;
    throw error;
  }
}
