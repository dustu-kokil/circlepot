function isHttpOrigin(url: URL) {
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  return (url.protocol === "https:" || (url.protocol === "http:" && loopback)) &&
    !url.username && !url.password && url.pathname === "/" && !url.search && !url.hash;
}

export function authConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const target = url ? URL.parse(url) : null;
  return target && key && isHttpOrigin(target) ? { url: target.origin, key } : null;
}

export function hasAuthSessionCookies(config: { url: string }, cookies: readonly { name: string }[]) {
  const name = `sb-${new URL(config.url).hostname.split(".")[0]}-auth-token`;
  return cookies.some((cookie) => cookie.name === name || cookie.name.startsWith(name + "."));
}

export function workspaceConfigured() {
  return Boolean(authConfig() && process.env.DATABASE_URL && process.env.APP_BASE_URL);
}

export function authCookieOptions() {
  return {
    httpOnly: true,
    secure: Boolean(process.env.APP_BASE_URL && appOrigin().startsWith("https://")),
    sameSite: "lax" as const,
  };
}

export function appOrigin() {
  const base = process.env.APP_BASE_URL;
  if (!base) throw new Error("APP_BASE_URL is required to use the CirclePot workspace.");
  const url = new URL(base);
  if (!isHttpOrigin(url)) {
    throw new Error("APP_BASE_URL must be an HTTPS origin or a local loopback origin.");
  }
  return url.origin;
}
