import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import { Keypair, Networks, Transaction, TransactionBuilder } from "@stellar/stellar-sdk";
import { createServer } from "node:http";
import { chromium, type Page } from "playwright-core";
import { eq, sql } from "drizzle-orm";
import { circles, contributions, events, ledgerPayments, payoutIntents, profiles, requestLimits, stellarRefunds, walletIdentities } from "../../src/server/db/schema.ts";
import { createTestDatabase, listen, startTestApp, startTestAuth, stopHttp, testPerson } from "./local-fixtures.ts";
import { testLedger } from "./test-ledger.ts";

const portProbe = createServer();
const origin = await listen(portProbe);
await stopHttp(portProbe);

const people = ["An", "Linh", "Minh", "Casey"].map(testPerson);
const walletAuthLive = process.env.CIRCLEPOT_E2E_WALLET_LOGIN === "1";
const fixture = await createTestDatabase(people);
const auth = await startTestAuth(origin, people);
let app: Awaited<ReturnType<typeof startTestApp>> | undefined;
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
const browserErrors: string[] = [];

const feedback = (page: Page) => page.getByRole("region", { name: "Action feedback", exact: true });

async function expectAlert(page: Page, title: string, tone: "success" | "error", dismiss = true) {
  const card = feedback(page);
  await card.getByText(title, { exact: true }).waitFor({ timeout: 15_000 });
  assert.equal(await card.getAttribute("data-tone"), tone);
  const bounds = await card.boundingBox();
  const viewport = page.viewportSize();
  assert.ok(bounds && viewport);
  assert.ok(Math.abs(bounds.y - 16) < 2, "Alert is aligned to the top");
  assert.ok(Math.abs(bounds.x + bounds.width - (viewport.width - 16)) < 2, "Alert is aligned to the right");
  if (dismiss) await card.getByRole("button", { name: "Dismiss alert" }).click();
}

async function open(page: Page, path: string) {
  await page.goto(origin + path, { waitUntil: "networkidle" });
}

async function expectThrottled(page: Page, scope: string, subject: string, path: string, data: object) {
  const subjectHash = createHash("sha256").update(`${scope}:${subject}`).digest("hex");
  await fixture.db.insert(requestLimits).values({
    scope, subjectHash, attempts: 500, windowStartedAt: sql`date_trunc('minute', statement_timestamp())`,
  }).onConflictDoUpdate({
    target: [requestLimits.scope, requestLimits.subjectHash],
    set: { attempts: 500, windowStartedAt: sql`date_trunc('minute', statement_timestamp())` },
  });
  try {
    const response = await page.request.post(origin + path, { headers: { Origin: origin }, data });
    assert.equal(response.status(), 429);
    assert.equal(response.headers()["retry-after"], "60");
    assert.equal(response.headers()["referrer-policy"], "no-referrer");
    assert.match(response.headers()["cache-control"], /private.*no-store/);
    assert.equal((await response.json()).code, "RATE_LIMITED");
  } finally {
    await fixture.db.delete(requestLimits).where(eq(requestLimits.subjectHash, subjectHash));
  }
}

async function signIn(page: Page, person: number, path = "/circles") {
  await page.context().addCookies([{ name: "fixture-account", value: people[person].id, url: auth.origin }]);
  await open(page, path);
  await page.getByRole("button", { name: "Continue with GitHub" }).click();
  await page.waitForURL((url) => url.pathname === new URL(path, origin).pathname);
  await expectAlert(page, "Signed in to CirclePot", "success");
}

async function createPage(width = 1440, scheme: "light" | "dark" = "light") {
  assert.ok(browser);
  const context = await browser.newContext({ colorScheme: scheme, reducedMotion: "reduce", viewport: { width, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  page.on("pageerror", (error) => { browserErrors.push(error.message); });
  return page;
}

async function checkTheme(page: Page) {
  const appearance = page.locator(".appearance-trigger");
  const preference = (name: string) => page.getByRole("radio", { name, exact: true });
  await open(page, "/");
  const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const light = await background();
  assert.equal(await appearance.getAttribute("aria-label"), "Appearance: System default");
  await page.emulateMedia({ colorScheme: "dark" });
  const dark = await background();
  assert.notEqual(dark, light);
  await appearance.click();
  assert.ok(await preference("System default").isChecked());
  await preference("Light").check();
  await page.waitForFunction(() => document.documentElement.dataset.theme === "light");
  await preference("Light").press("Escape");
  await preference("Light").waitFor({ state: "hidden" });
  assert.ok(await appearance.evaluate((summary) => document.activeElement === summary));
  await open(page, "/sign-in");
  assert.equal(new URL(page.url()).pathname, "/auth");
  const desktop = await page.locator(".sign-in-panel").boundingBox();
  assert.ok(desktop && Math.abs(desktop.x + desktop.width / 2 - 720) < 2);
  await page.setViewportSize({ width: 320, height: 770 });
  const mobile = await page.locator(".sign-in-panel").boundingBox();
  assert.ok(mobile && Math.abs(mobile.x + mobile.width / 2 - 160) < 2);
  assert.equal(await appearance.getAttribute("aria-label"), "Appearance: Light");
  assert.equal(await background(), light);
  await appearance.click();
  const panel = await page.locator(".appearance-panel").boundingBox();
  assert.ok(panel && panel.x >= 0 && panel.x + panel.width <= 320, `The sign-in appearance menu fits at 320px (${JSON.stringify(panel)}).`);
  await preference("Light").focus();
  await page.keyboard.press("ArrowDown");
  assert.ok(await preference("Dark").isChecked());
  await page.emulateMedia({ colorScheme: "light" });
  assert.equal(await background(), dark);
  await preference("System default").check();
  assert.equal(await background(), light);
  await page.mouse.click(8, 8);
  await preference("System default").waitFor({ state: "hidden" });
  await page.setViewportSize({ width: 1440, height: 900 });
}

async function createCircle(page: Page, name: string) {
  await open(page, "/circles/new");
  await page.getByRole("textbox", { name: "Circle name" }).fill(name);
  await page.getByRole("checkbox", { name: /use my verified Stellar/i }).check();
  await page.locator("[name=contribution]").fill("invalid");
  await page.getByRole("button", { name: "Create circle" }).click();
  await expectAlert(page, "Circle action failed", "error");
  await page.locator("[name=contribution]").fill("20.00");
  await page.getByRole("button", { name: "Create circle" }).click();
  await expectAlert(page, "Circle created", "success");
  return new URL(await page.getByRole("textbox", { name: "Invitation link" }).inputValue());
}

async function verifyTestWallet(page: Page) {
  const key = Keypair.random();
  const address = key.publicKey();
  const issued = await page.request.post(origin + "/api/wallet/challenge", { headers: { Origin: origin }, data: { address } });
  assert.equal(issued.status(), 200);
  const { challenge } = await issued.json();
  const digest = createHash("sha256").update(`Stellar Signed Message:\n${challenge}`).digest();
  const signature = Buffer.from(key.sign(digest)).toString("base64");
  const proof = await page.request.post(origin + "/api/wallet/verify", { headers: { Origin: origin }, data: { address, signature } });
  assert.equal(proof.status(), 200);
  return key;
}

async function checkWalletBanner(page: Page) {
  let releaseBalance: () => void = () => {};
  let usdc: string | null = "42.00";
  const delayed = new Promise<void>((resolve) => { releaseBalance = resolve; });
  await page.route("**/api/wallet/balance", async (route) => {
    await delayed;
    await route.fulfill({ json: { status: "ready", xlm: "10.50", usdc } });
  });
  try {
    await page.goto(origin + "/circles", { waitUntil: "domcontentloaded" });
    await page.getByRole("heading", { name: "My circles" }).waitFor();
    const wallet = page.getByRole("region", { name: "Stellar Testnet wallet", exact: true });
    await wallet.getByRole("heading", { name: "Wallet connected" }).waitFor();
    await wallet.getByText("Checking balances…", { exact: true }).waitFor();
    releaseBalance();
    await wallet.getByText("42.00", { exact: true }).waitFor();
    await wallet.getByText("10.50", { exact: true }).waitFor();
    assert.match(await wallet.getByRole("link", { name: /View Stellar Testnet account/ }).getAttribute("href") ?? "", /\/explorer\/testnet\/account\/G[A-Z2-7]{55}$/);
    usdc = null;
    await wallet.getByRole("button", { name: "Refresh wallet balances" }).click();
    assert.equal(await wallet.getByRole("link", { name: "Set up Testnet USDC" }).getAttribute("href"), "/guide#testnet-usdc");
  } finally {
    releaseBalance();
    await page.unroute("**/api/wallet/balance");
  }
}

async function authenticateWallet(page: Page, key: Keypair, mode: "sign-in" | "link") {
  const endpoint = origin + "/api/auth/stellar";
  const headers = { Origin: origin };
  const started = await page.request.post(endpoint, { headers, data: { phase: "challenge", mode, address: key.publicKey() } });
  assert.equal(started.status(), 200, await started.text());
  const unsigned = TransactionBuilder.fromXDR((await started.json()).xdr, Networks.TESTNET);
  assert.ok(unsigned instanceof Transaction);
  unsigned.sign(key);
  const data = { phase: "verify", xdr: unsigned.toXdr(), next: "/profile" };
  const result = await page.request.post(endpoint, { headers, data });
  assert.equal(result.status(), 200, await result.text());
  assert.equal((await result.json()).next, "/profile");
  const replay = await page.request.post(endpoint, { headers, data });
  assert.equal(replay.status(), 409);
}

function signWalletChallenge(xdr: string, key: Keypair) {
  const unsigned = TransactionBuilder.fromXDR(xdr, Networks.TESTNET);
  assert.ok(unsigned instanceof Transaction && unsigned.sequence === "0");
  unsigned.sign(key);
  return unsigned.toXdr();
}

async function mountVarial(page: Page, key: Keypair, connected = true) {
  const messages: string[] = [];
  await page.exposeFunction("recordFixtureWalletMessage", (type: string) => { messages.push(type); });
  await page.exposeFunction("signFixtureWalletChallenge", (xdr: string) => signWalletChallenge(xdr, key));
  await page.addInitScript(({ address, network, connected }) => {
    const wallet = window as unknown as {
      signFixtureWalletChallenge: (xdr: string) => Promise<string>;
      recordFixtureWalletMessage: (type: string) => Promise<void>;
    };
    window.addEventListener("message", async (event) => {
      if (event.origin !== location.origin || event.data?.source !== "FREIGHTER_EXTERNAL_MSG_REQUEST") return;
      const { type, transactionXdr, messageId } = event.data;
      await wallet.recordFixtureWalletMessage(type);
      const values = type === "REQUEST_CONNECTION_STATUS" ? { isConnected: true }
        : type === "REQUEST_PUBLIC_KEY" ? { publicKey: connected ? address : "" }
        : type === "REQUEST_ACCESS" ? { publicKey: address }
        : type === "REQUEST_NETWORK_DETAILS" ? { networkDetails: { networkPassphrase: network } }
        : { signedTransaction: await wallet.signFixtureWalletChallenge(transactionXdr), signerAddress: address };
      window.postMessage({ source: "FREIGHTER_EXTERNAL_MSG_RESPONSE", messagedId: messageId, ...values }, location.origin);
    });
  }, { address: key.publicKey(), network: Networks.TESTNET, connected });
  return messages;
}

async function mountAlbedo(page: Page, key: Keypair) {
  await page.context().exposeFunction("signFixtureAlbedoChallenge", (xdr: string) => signWalletChallenge(xdr, key));
  await page.context().route("https://albedo.link/confirm", (route) => route.fulfill({ contentType: "text/html", body: `
    <script>
      const origin = ${JSON.stringify(origin)};
      window.addEventListener("message", async (event) => {
        if (event.origin !== origin) return;
        const data = event.data;
        const result = data.intent === "tx"
          ? { signed_envelope_xdr: await signFixtureAlbedoChallenge(data.xdr) }
          : { pubkey: ${JSON.stringify(key.publicKey())} };
        opener.postMessage({ albedoIntentResult: { __reqid: data.__reqid, ...result } }, origin);
      });
      opener.postMessage({ albedo: { protocol: 3 } }, origin);
    </script>`,
  }));
}

async function checkWalletLogin() {
  const oldAccount = await createPage();
  await signIn(oldAccount, 3);
  const wallet = Keypair.random();
  const newConnectionMessages = await mountVarial(oldAccount, wallet, false);
  await open(oldAccount, "/profile?tab=security");
  await oldAccount.getByRole("button", { name: "Continue with Varial" }).click();
  await expectAlert(oldAccount, "Wallet sign-in enabled", "success");
  assert.equal(newConnectionMessages.filter((type) => type === "REQUEST_ACCESS").length, 1);
  assert.equal((await fixture.db.select().from(walletIdentities).where(eq(walletIdentities.address, wallet.publicKey())))[0].userId, people[3].id);
  await fixture.db.update(profiles).set({ testnetAddress: null }).where(eq(profiles.userId, people[3].id));
  await oldAccount.context().close();

  const first = await createPage(390);
  const second = await createPage();
  const existingConnectionMessages = await mountVarial(first, wallet);
  await open(first, "/sign-in");
  await first.getByRole("button", { name: "Continue with Varial" }).waitFor();
  const forbidden = await first.request.post(origin + "/api/auth/stellar", {
    headers: { Origin: "https://other.example" }, data: { phase: "challenge", mode: "sign-in", address: wallet.publicKey() },
  });
  assert.equal(forbidden.status(), 403);
  await first.getByRole("button", { name: "Continue with Varial" }).click();
  await expectAlert(first, "Signed in to CirclePot", "success");
  assert.ok(existingConnectionMessages.includes("REQUEST_PUBLIC_KEY"));
  assert.ok(!existingConnectionMessages.includes("REQUEST_ACCESS"));
  await first.getByRole("link", { name: "View Stellar Testnet account " + wallet.publicKey(), exact: true }).waitFor();
  await authenticateWallet(second, wallet, "sign-in");
  for (const page of [first, second]) assert.equal((await page.request.get(origin + "/api/activity/export")).status(), 200);
  await open(first, "/profile?tab=security");
  await first.getByText("Stellar wallet session", { exact: true }).waitFor();
  await first.getByRole("button", { name: "Sign out all wallet sessions" }).click();
  await expectAlert(first, "Signed out of all wallet sessions", "success");
  for (const page of [first, second]) assert.equal((await page.request.get(origin + "/api/activity/export")).status(), 401);
  await first.context().close();
  await second.context().close();

  const newcomer = await createPage();
  const fresh = Keypair.random();
  await mountAlbedo(newcomer, fresh);
  await open(newcomer, "/sign-in?next=/profile");
  await newcomer.getByRole("button", { name: "Continue with Albedo" }).click();
  await newcomer.getByRole("button", { name: "Sign with Albedo" }).click();
  await expectAlert(newcomer, "Signed in to CirclePot", "success");
  await open(newcomer, "/profile?tab=payout");
  await newcomer.getByRole("region", { name: "Stellar Testnet wallet" }).last().getByText(fresh.publicKey(), { exact: true }).waitFor();
  await newcomer.locator('summary[aria-label="Account menu"]').click();
  await newcomer.getByRole("button", { name: "Sign out", exact: true }).click();
  await expectAlert(newcomer, "Signed out", "success");
  assert.equal((await newcomer.request.get(origin + "/api/activity/export")).status(), 401);
  await expectThrottled(newcomer, "sign-in-challenge-shared", "all", "/api/auth/stellar", {
    phase: "challenge", mode: "sign-in", address: fresh.publicKey(),
  });
  await newcomer.context().close();
  console.log("PASS wallet signup, GitHub account linking, cookie sessions, cross-origin rejection, replay rejection, and local and global revocation");
}

async function checkAuthErrorRecovery() {
  assert.ok(browser);
  const page = await browser.newPage();
  const alias = await page.request.get(origin + "/sign-in?next=%2Fapprovals", { maxRedirects: 0 });
  assert.equal(alias.headers().location, "/auth?next=%2Fapprovals");
  const authPage = await page.request.get(origin + "/auth");
  assert.equal(authPage.status(), 200);
  assert.match(authPage.headers()["cache-control"], /no-store/);
  await open(page, "/auth/callback?error=access_denied");
  assert.equal(new URL(page.url()).pathname, "/auth");
  await expectAlert(page, "GitHub sign-in could not complete", "error");

  // Make the isolated runtime fail during sign-in rendering, then restore it before retrying.
  await page.context().addCookies([{ name: "circlepot-wallet-session", value: "a".repeat(64), url: origin }]);
  await fixture.db.execute(sql`alter table circlepot.wallet_sessions rename to e2e_unavailable_wallet_sessions`);
  try {
    await open(page, "/auth");
    await expectAlert(page, "Sign-in is temporarily unavailable", "error");
    await page.getByRole("button", { name: "Try again" }).waitFor();
  } finally {
    await fixture.db.execute(sql`alter table circlepot.e2e_unavailable_wallet_sessions rename to wallet_sessions`);
  }
  await page.getByRole("button", { name: "Try again" }).click();
  await page.getByRole("heading", { name: "Sign in to CirclePot" }).waitFor();
  const invalidSessionPage = await page.request.get(origin + "/circles", { maxRedirects: 0 });
  assert.match(invalidSessionPage.headers()["cache-control"], /private.*no-store/);
  assert.ok(!(await invalidSessionPage.text()).includes("My circles"));
  assert.equal((await page.request.get(origin + "/api/activity/export")).status(), 401);
  await page.context().close();
  console.log("PASS centered auth page, legacy redirect, GitHub error popup, and retry after a workspace outage");
}

try {
  app = await startTestApp(new URL(origin).port, {
    APP_BASE_URL: origin,
    DATABASE_URL: fixture.url,
    NEXT_PUBLIC_SUPABASE_URL: auth.origin,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "local-e2e-publishable-key",
    ...(walletAuthLive ? { STELLAR_AUTH_SIGNING_SEED: Keypair.random().secret(), STELLAR_HORIZON_URL: "https://horizon-testnet.stellar.org" } : {}),
  });
  browser = await chromium.launch({ executablePath: process.env.CIRCLEPOT_E2E_CHROMIUM, headless: true });
  const admin = await createPage();
  const member = await createPage();
  const third = await createPage(390, "dark");
  const observer = await createPage();
  const stellar = testLedger(fixture.db);

  if (walletAuthLive) await checkWalletLogin();
  await checkAuthErrorRecovery();

  await checkTheme(observer);
  const protectedPage = await observer.request.get(origin + "/approvals", { maxRedirects: 0 });
  assert.equal(protectedPage.status(), 307);
  assert.match(protectedPage.headers().location, /\/auth\?next=%2Fapprovals/);
  assert.equal((await observer.request.get(origin + "/api/activity/export")).status(), 401);
  assert.equal((await observer.request.get(origin + "/api/wallet/balance")).status(), 401);
  await observer.getByRole("button", { name: "Continue with GitHub" }).click();
  await expectAlert(observer, "GitHub sign-in could not complete", "error");
  await signIn(admin, 0);
  await admin.getByRole("heading", { name: "No circles yet" }).waitFor();
  await admin.getByRole("region", { name: "Stellar Testnet wallet", exact: true }).getByRole("link", { name: "Connect wallet", exact: true }).waitFor();
  await open(admin, "/circles/new");
  await admin.getByRole("button", { name: "Connect Stellar wallet" }).waitFor();
  assert.ok(await admin.getByRole("button", { name: "Create circle" }).isDisabled());
  const organizerWallet = await verifyTestWallet(admin);
  await mountVarial(admin, organizerWallet);
  await checkWalletBanner(admin);
  console.log("PASS OAuth redirect and callback, denied sign-in, protected routes, and appearance modes");

  const oldInvite = await createCircle(admin, "E2E savings circle");
  const circlePath = oldInvite.pathname.replace(/\/join$/, "");
  const circleId = circlePath.split("/").at(-1) as string;
  await admin.getByRole("link", { name: "Open circle" }).click();
  await admin.getByRole("button", { name: "Generate invitation" }).click();
  await expectAlert(admin, "Invitation generated", "success");
  const invite = new URL(await admin.getByRole("textbox", { name: "Invitation link" }).inputValue());
  assert.notEqual(invite.search, oldInvite.search);

  await signIn(member, 1, invite.pathname + invite.search);
  await verifyTestWallet(member);
  await expectThrottled(member, "circle-join", people[1].id, `/api/circles/${circleId}/join`, {
    token: invite.searchParams.get("invite"), destination: Keypair.random().publicKey(),
  });
  await open(member, oldInvite.pathname + oldInvite.search);
  await expectAlert(member, "Invitation unavailable", "error");
  await open(member, invite.pathname + invite.search);
  await member.getByRole("checkbox", { name: /use my verified Stellar/i }).check();
  await member.route(`**/api${circlePath}/join`, async (route) => {
    assert.equal((await route.fetch()).status(), 200);
    await route.abort();
  }, { times: 1 });
  await member.route(`**/api${circlePath}?view=progress`, (route) => route.fulfill({ status: 503 }), { times: 1 });
  await member.getByRole("button", { name: "Accept terms and join" }).click();
  await expectAlert(member, "Circle action failed", "error");
  await member.getByRole("button", { name: "Check status", exact: true }).click();
  await expectAlert(member, "Joined the circle", "success");
  await member.waitForURL(origin + circlePath);
  await signIn(third, 2, invite.pathname + invite.search);
  await verifyTestWallet(third);
  await open(third, invite.pathname + invite.search);
  await third.getByRole("checkbox", { name: /use my verified Stellar/i }).check();
  await third.getByRole("button", { name: "Accept terms and join" }).click();
  await expectAlert(third, "Joined the circle", "success");
  await third.waitForURL(origin + circlePath);
  await signIn(observer, 3);
  assert.equal((await observer.request.get(origin + "/api/circles/" + circleId)).status(), 404);
  assert.equal((await observer.request.get(origin + "/api" + circlePath + "?view=progress")).status(), 404);
  assert.equal((await member.request.post(origin + "/api/circles/" + circleId + "/start", { data: {}, headers: { Origin: origin } })).status(), 404);
  await open(admin, circlePath);
  await admin.route(`**/api${circlePath}/start`, async (route) => {
    assert.equal((await route.fetch()).status(), 202);
    await route.abort();
  }, { times: 1 });
  await admin.getByRole("button", { name: "Start circle" }).click();
  await expectAlert(admin, "Circle started", "success");
  await admin.getByRole("heading", { name: "Testnet wallet setup" }).waitFor();
  assert.equal(await admin.getByRole("link", { name: /open testnet pot setup instructions/i }).getAttribute("href"), "/guide#testnet-pot-setup");
  console.log("PASS invalid circle inputs, invites and rotation, three member sessions, and organizer permissions");

  await stellar.attach(circleId);
  await admin.getByRole("button", { name: "Refresh status" }).click();
  await admin.getByRole("heading", { name: "Round 1 contributions" }).waitFor();
  await admin.getByRole("button", { name: "Pay with Stellar wallet" }).waitFor();
  await expectThrottled(admin, "payment-prepare", people[0].id, `/api/circles/${circleId}/payment/prepare`, {});
  await expectThrottled(admin, "horizon-shared", "all", `/api/circles/${circleId}/payment/submit`, { xdr: "AAAA" });
  const recoveryHash = "f".repeat(64);
  const prepareRoute = `**/api/circles/${circleId}/payment/prepare`;
  const submitRoute = `**/api/circles/${circleId}/payment/submit`;
  let submittedAgain = false;
  await admin.route(prepareRoute, (route) => route.fulfill({ json: { state: "CONFIRMED", hash: recoveryHash } }));
  await admin.route(submitRoute, (route) => {
    submittedAgain = true;
    return route.abort();
  });
  await admin.getByRole("button", { name: "Pay with Stellar wallet" }).click();
  await expectAlert(admin, "Payment confirmed on Testnet", "success", false);
  assert.equal(await feedback(admin).getByRole("link", { name: "View on Stellar Testnet" }).getAttribute("href"),
    "https://stellar.expert/explorer/testnet/tx/" + recoveryHash);
  assert.equal(submittedAgain, false);
  await admin.unroute(prepareRoute);
  await admin.unroute(submitRoute);
  await open(admin, circlePath);
  await admin.getByText("Payment details", { exact: true }).click();
  await admin.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin });
  await admin.getByRole("button", { name: "Copy your text memo" }).click();
  await expectAlert(admin, "Your text memo copied", "success", false);
  await feedback(admin).waitFor({ state: "hidden", timeout: 7_000 });
  await stellar.pay(circleId, 0, { amount: 1n });
  await admin.getByRole("button", { name: "Refresh status" }).click();
  await expectAlert(admin, "Payment needs review", "error", false);
  assert.match(await feedback(admin).getByRole("link", { name: "View on Stellar Testnet" }).getAttribute("href") ?? "", /\/explorer\/testnet\/tx\/[a-f0-9]{64}$/);
  await feedback(admin).getByRole("button", { name: "Dismiss alert" }).click();
  await admin.getByText("Wrong amount", { exact: true }).waitFor();
  await open(member, circlePath);
  assert.equal(await member.getByText("Wrong amount", { exact: true }).count(), 0);
  await member.getByText("Payment details", { exact: true }).click();

  // Use the browser's own member memo to apply the transfer to the active account.
  const memo = await admin.getByRole("textbox", { name: "Your text memo" }).inputValue();
  await stellar.pay(circleId, 0, { memo });
  await admin.getByRole("button", { name: "Refresh status" }).click();
  await expectAlert(admin, "Contribution confirmed", "success");
  await admin.getByRole("link", { name: /View your confirmed payment/ }).waitFor();
  await stellar.pay(circleId, 1, { memo: await member.getByRole("textbox", { name: "Your text memo" }).inputValue() });
  await open(third, circlePath);
  await third.getByText("Payment details", { exact: true }).click();
  await stellar.pay(circleId, 2, { memo: await third.getByRole("textbox", { name: "Your text memo" }).inputValue() });
  await stellar.tick();
  assert.equal((await fixture.db.select().from(contributions)).length, 3);
  await stellar.tick();
  assert.equal((await fixture.db.select().from(contributions)).length, 3);

  for (const page of [admin, member, third]) await open(page, "/approvals");
  const [votingIntent] = await fixture.db.select().from(payoutIntents);
  await expectThrottled(admin, "payout-vote", people[0].id, `/api/intents/${votingIntent.id}/vote`, {
    revision: votingIntent.activeRevision, decision: "APPROVE",
  });
  const pendingBadge = admin.getByRole("navigation", { name: "Workspace", exact: true }).getByLabel("1 payouts waiting for your vote");
  await pendingBadge.waitFor();
  await admin.getByRole("button", { name: "Approve payout" }).click();
  await expectAlert(admin, "Approval recorded", "success");
  await admin.getByRole("heading", { name: "No votes waiting" }).waitFor();
  assert.equal(await pendingBadge.count(), 0);
  await member.getByRole("button", { name: "Approve payout" }).click();
  await expectAlert(member, "Approval recorded", "success");
  await third.getByRole("button", { name: "Reject payout" }).click();
  await expectAlert(third, "Vote could not be recorded", "error");
  await open(admin, circlePath);
  await admin.getByText("2 of 2 member approvals recorded.").waitFor();
  await stellar.tick();
  await admin.getByRole("button", { name: "Refresh status" }).click();
  await admin.getByRole("heading", { name: "Settlement pending" }).waitFor();
  await admin.getByText("Approved. The Testnet payout is ready for signing.").waitFor();
  const payoutHash = await stellar.settle(circleId);
  await admin.getByRole("button", { name: "Refresh status" }).click();
  await expectAlert(admin, "Payout confirmed on Testnet", "success", false);
  assert.equal(await feedback(admin).getByRole("link", { name: "View on Stellar Testnet" }).getAttribute("href"), "https://stellar.expert/explorer/testnet/tx/" + payoutHash);
  await feedback(admin).getByRole("button", { name: "Dismiss alert" }).click();
  await admin.getByRole("heading", { name: "Round 2 contributions" }).waitFor();
  await admin.getByRole("link", { name: "View payout on Stellar Testnet" }).waitFor();
  await admin.getByRole("link", { name: "Back to My circles", exact: true }).click();
  await admin.getByRole("heading", { name: "My circles", exact: true }).waitFor();
  await admin.getByRole("link", { name: /E2E savings circle/ }).click();
  await admin.getByRole("heading", { name: "Round 2 contributions" }).waitFor();
  await fixture.db.transaction(async (tx) => {
    await tx.execute(sql`lock table circlepot.stellar_refunds in access exclusive mode`);
    await admin.goto(origin + circlePath, { waitUntil: "commit" });
    await admin.getByRole("heading", { name: "E2E savings circle", exact: true }).waitFor();
    await admin.getByRole("heading", { name: "Circle terms", exact: true }).waitFor();
    await admin.getByText("Loading rounds, members, and activity…", { exact: true }).waitFor();
  });
  await admin.getByRole("heading", { name: "Round 2 contributions" }).waitFor();
  console.log("PASS verified wallets, invalid and confirmed transfers, receipt links, reconciliation replay, quorum, and payout settlement");

  await open(admin, "/activity");
  await admin.locator("select[name=type]").selectOption("Contribution");
  await admin.getByRole("button", { name: "Apply filters" }).click();
  await admin.waitForURL(/type=Contribution/);
  await admin.locator("tbody tr").nth(2).waitFor();
  assert.equal(await admin.locator("tbody tr").count(), 3);
  const file = admin.waitForEvent("download");
  await admin.getByRole("button", { name: "Export CSV" }).click();
  await expectAlert(admin, "Activity CSV ready", "success");
  const download = await file;
  assert.equal(download.suggestedFilename(), "circlepot-activity.csv");
  const csv = await readFile(await download.path(), "utf8");
  assert.match(csv, /^Date \(UTC\),Circle,Type,Amount \(USDC\),Status,Proof/);
  assert.equal(csv.match(/https:\/\/stellar\.expert\/explorer\/testnet\/tx\/[a-f0-9]{64}/g)?.length, 3);
  assert.ok(!csv.includes(memo));
  await admin.route("**/api/activity/export?*", (route) => route.fulfill({ status: 413, body: "Narrow the date range." }));
  await admin.getByRole("button", { name: "Export CSV" }).click();
  await expectAlert(admin, "Activity export failed", "error");
  await admin.unroute("**/api/activity/export?*");
  await open(admin, "/activity?type=Refund");
  await admin.getByRole("heading", { name: "No activity found" }).waitFor();
  const [unmatched] = await fixture.db.select().from(ledgerPayments).where(eq(ledgerPayments.outcome, "WRONG_AMOUNT"));
  const refundHash = "e".repeat(64);
  const now = new Date();
  await fixture.db.insert(stellarRefunds).values({
    id: randomUUID(), paymentId: unmatched.id, walletId: unmatched.walletId, status: "SETTLED", transactionHash: refundHash,
    paymentXdr: "fixture", createdAt: now, settledAt: now, expiresAt: new Date(now.getTime() + 60_000),
  });
  await open(admin, "/activity?type=Refund");
  await admin.getByRole("row").filter({ hasText: "Confirmed" }).getByRole("link", { name: "Stellar transaction" }).waitFor();
  assert.equal(await admin.locator("tbody tr").count(), 1);
  const refundExport = await admin.request.get(origin + "/api/activity/export?type=Refund");
  assert.equal(refundExport.status(), 200);
  assert.ok((await refundExport.text()).includes(`https://stellar.expert/explorer/testnet/tx/${refundHash}`));
  assert.ok(!(await (await observer.request.get(origin + "/api/activity/export?type=Refund")).text()).includes(refundHash));
  await fixture.db.insert(events).values(Array.from({ length: 16 }, (_, index) => ({
    id: randomUUID(), circleId, type: "PAYOUT_DECLINED" as const, createdAt: new Date(Date.now() - index * 1_000),
  })));
  await open(admin, "/activity?type=Payout&status=Declined");
  await admin.locator("tbody tr").nth(14).waitFor();
  await admin.getByRole("link", { name: "Next", exact: true }).click();
  await admin.waitForURL(/page=2/);
  await admin.getByText("Page 2", { exact: true }).waitFor();
  assert.equal(await admin.locator("tbody tr").count(), 1);
  await open(admin, "/activity?type=Payout&from=2000-01-01&to=2000-01-02");
  await admin.getByRole("heading", { name: "No activity found" }).waitFor();

  const publicPath = "/public/circles/" + circleId;
  assert.equal((await observer.request.get(origin + publicPath)).status(), 404);
  await open(admin, circlePath);
  await admin.getByRole("checkbox", { name: "Enable audit link" }).check();
  await admin.getByRole("checkbox", { name: "List in Explore" }).check();
  await admin.getByRole("button", { name: "Save visibility" }).click();
  await expectAlert(admin, "Audit listed in Explore", "success");
  assert.equal((await fixture.db.select().from(circles).where(eq(circles.id, circleId)))[0].auditListed, true);
  await open(observer, "/explore");
  await observer.getByRole("link", { name: /E2E savings circle/ }).click();
  await observer.getByRole("heading", { name: "Public circle audit" }).waitFor();
  assert.ok(!(await observer.locator("main").innerText()).includes(memo));
  const sharedAudit = await admin.getByRole("link", { name: "Public audit", exact: true }).getAttribute("href");
  assert.ok(sharedAudit);
  await admin.getByRole("checkbox", { name: "List in Explore" }).uncheck();
  await admin.getByRole("button", { name: "Save visibility" }).click();
  await expectAlert(admin, "Audit link enabled", "success");
  assert.equal((await observer.request.get(origin + publicPath)).status(), 404);
  assert.equal((await observer.request.get(origin + sharedAudit)).status(), 200);
  await admin.getByRole("checkbox", { name: "Enable audit link" }).uncheck();
  await admin.getByRole("button", { name: "Save visibility" }).click();
  await expectAlert(admin, "Audit sharing disabled", "success");
  assert.equal((await observer.request.get(origin + sharedAudit)).status(), 404);
  console.log("PASS Activity export, audit listing, unlisting, and link revocation");

  await open(admin, "/profile");
  const name = admin.getByLabel("Full name");
  const email = admin.getByLabel("Contact email");
  await email.waitFor();
  assert.equal(await email.inputValue(), people[0].email);
  await admin.getByRole("heading", { name: "Identity verification" }).waitFor();
  await admin.getByText("Coming later", { exact: true }).waitFor();
  assert.equal(await admin.locator(".workspace-tabs").count(), 0);
  await admin.getByRole("heading", { name: "Stellar Testnet wallet" }).waitFor();
  await admin.getByRole("button", { name: "Change wallet" }).waitFor();
  await fixture.db.execute(sql`alter table circlepot.profiles add constraint e2e_name_disabled check (display_name is null)`);
  await name.fill("Circle Organizer");
  await email.fill("circle-organizer@example.com");
  await admin.getByRole("button", { name: "Save profile" }).click();
  await expectAlert(admin, "Profile could not be saved", "error");
  assert.equal(await name.inputValue(), "Circle Organizer");
  assert.equal(await email.inputValue(), "circle-organizer@example.com");
  await fixture.db.execute(sql`alter table circlepot.profiles drop constraint e2e_name_disabled`);
  await admin.getByRole("button", { name: "Save profile" }).click();
  await expectAlert(admin, "Profile saved", "success");
  await open(admin, "/profile");
  assert.equal(await name.inputValue(), "Circle Organizer");
  assert.equal(await email.inputValue(), "circle-organizer@example.com");
  await fixture.db.execute(sql`alter table circlepot.profiles add constraint e2e_due_disabled check (not (email_reminders->>'due')::boolean)`);
  const due = admin.getByRole("checkbox", { name: "A contribution is due" });
  await due.check();
  await admin.getByRole("button", { name: "Save preferences" }).click();
  await expectAlert(admin, "Preferences could not be saved", "error");
  await fixture.db.execute(sql`alter table circlepot.profiles drop constraint e2e_due_disabled`);
  await due.check();
  await admin.getByRole("button", { name: "Save preferences" }).click();
  await expectAlert(admin, "Preferences saved", "success");
  assert.equal((await fixture.db.select().from(profiles).where(eq(profiles.userId, people[0].id)))[0].emailReminders.due, true);
  await open(admin, "/profile?tab=passport");
  await admin.getByRole("button", { name: "Create shareable link" }).click();
  await expectAlert(admin, "Passport link ready", "success");
  const shared = await admin.getByRole("link", { name: "Open shareable passport" }).getAttribute("href");
  assert.ok(shared);
  const passport = await observer.request.get(shared);
  assert.equal(passport.status(), 200);
  const passportPage = await passport.text();
  assert.ok(!passportPage.includes("Circle Organizer") && !passportPage.includes("circle-organizer@example.com"));
  await admin.getByRole("button", { name: "Disable sharing" }).click();
  await expectAlert(admin, "Passport sharing disabled", "success");
  assert.equal((await observer.request.get(shared)).status(), 404);

  for (const [alias, location] of [["/contract-proof", "/proof"], ["/system-status", "/proof?tab=status"]]) {
    const response = await observer.request.get(origin + alias, { maxRedirects: 0 });
    assert.equal(response.status(), 308);
    assert.ok(response.headers().location.endsWith(location));
  }
  await open(observer, "/proof");
  await observer.getByRole("heading", { name: "On-chain approval proof" }).waitFor();
  await observer.getByRole("link", { name: "System status", exact: true }).first().click();
  await observer.getByRole("heading", { name: "System status." }).waitFor();
  await open(observer, "/walkthrough");
  await observer.getByRole("heading", { name: "Your first savings circle." }).waitFor();
  assert.equal(await observer.getByRole("link", { name: "Get Varial" }).getAttribute("href"), "https://varialwallet.com/");
  assert.equal(await observer.getByRole("link", { name: "Open Albedo" }).getAttribute("href"), "https://albedo.link/");
  await observer.getByRole("link", { name: "Set up test tokens" }).click();
  await observer.waitForURL(/#testnet-usdc$/);
  const observerViewport = observer.viewportSize();
  assert.ok(observerViewport);
  await observer.setViewportSize({ width: 320, height: 760 });
  assert.equal(await observer.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  await observer.setViewportSize(observerViewport);
  for (const [path, title] of [["/circles", "My circles"], ["/approvals", "Approvals"], ["/activity", "Activity"], ["/explore", "Explore circles"], ["/profile", "Profile"]]) {
    await open(third, path);
    await third.getByRole("heading", { name: title, level: 1, exact: true }).waitFor();
    await third.getByRole("navigation", { name: "Mobile workspace" }).locator('[aria-current="page"]').waitFor();
    assert.equal(await third.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  }
  await third.locator(".appearance-trigger").click();
  const menu = await third.locator(".appearance-panel").boundingBox();
  assert.ok(menu && menu.x >= 0 && menu.x + menu.width <= 390, `The dashboard appearance menu fits at 390px (${JSON.stringify(menu)}).`);
  await third.getByRole("radio", { name: "Light", exact: true }).check();
  await third.locator('summary[aria-label="Account menu"]').click();
  await third.getByRole("radio", { name: "Light", exact: true }).waitFor({ state: "hidden" });
  await third.reload();
  assert.equal(await third.locator(".appearance-trigger").getAttribute("aria-label"), "Appearance: Light");
  await third.setViewportSize({ width: 320, height: 770 });
  await third.getByLabel("Full name").waitFor();
  const mobileCards = await third.locator(".profile-card").evaluateAll((cards) =>
    cards.map((card) => ({ x: card.getBoundingClientRect().x, right: card.getBoundingClientRect().right })));
  assert.ok(mobileCards.length === 6 && mobileCards.every(({ x, right }) => x >= 0 && right <= 320));
  assert.equal(await third.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);

  await open(admin, "/circles/new");
  const retryName = "Interrupted creation";
  await admin.getByRole("textbox", { name: "Circle name" }).fill(retryName);
  await admin.getByRole("checkbox", { name: /use my verified Stellar/i }).check();
  await admin.route("**/api/circles/*?view=progress", (route) => route.fulfill({ status: 503 }), { times: 1 });
  await admin.route("**/api/circles", async (route) => {
    assert.equal((await route.fetch()).status(), 201);
    await route.abort();
  }, { times: 1 });
  await admin.getByRole("button", { name: "Create circle" }).click();
  await expectAlert(admin, "Circle action failed", "error");
  await admin.getByRole("button", { name: "Create circle" }).click();
  await expectAlert(admin, "Circle created", "success");
  await admin.getByText("Open your circle to generate an invitation for the remaining slots.").waitFor();
  assert.equal((await fixture.db.select().from(circles).where(eq(circles.name, retryName))).length, 1);

  await open(admin, "/profile?tab=security");
  auth.failLogout(true);
  await admin.getByRole("button", { name: "Sign out all devices" }).click();
  await expectAlert(admin, "Could not sign out all devices", "error");
  auth.failLogout(false);
  await admin.getByRole("button", { name: "Sign out all devices" }).click();
  await expectAlert(admin, "Signed out on all devices", "success");
  assert.equal((await admin.request.get(origin + "/api/activity/export")).status(), 401);
  await open(observer, "/circles");
  await observer.locator('summary[aria-label="Account menu"]').click();
  await observer.getByRole("button", { name: "Sign out", exact: true }).click();
  await expectAlert(observer, "Signed out", "success");
  assert.equal((await observer.request.get(origin + "/api/activity/export")).status(), 401);
  assert.deepEqual(browserErrors, []);
  console.log("PASS profile save failure and retry, passport revocation, proof and status, mobile navigation, and sign-out");
} catch (error) {
  console.error(app?.logs());
  throw error;
} finally {
  await browser?.close();
  await app?.close();
  await auth.close();
  await fixture.close();
}
