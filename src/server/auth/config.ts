export function authConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  return url && key ? { url, key } : null;
}

export function workspaceConfigured() {
  return Boolean(authConfig() && process.env.DATABASE_URL && process.env.APP_BASE_URL);
}

export function appOrigin() {
  const base = process.env.APP_BASE_URL;
  if (!base) throw new Error("APP_BASE_URL is required to use the CirclePot workspace.");
  const url = new URL(base);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password ||
      url.pathname !== "/" || url.search || url.hash) {
    throw new Error("APP_BASE_URL must be an HTTP or HTTPS origin.");
  }
  return url.origin;
}
