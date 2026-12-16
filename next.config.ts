import type { NextConfig } from "next";

const config: NextConfig = {
  ...(process.env.NEXT_OUTPUT === "standalone" ? { output: "standalone" as const } : {}),
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
        ],
      },
      ...["/audit/:path*", "/public/circles/:path*", "/api/public/circles/:path*"].map((source) => ({
        source,
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "Cache-Control", value: "private, no-store" },
        ],
      })),
      ...["/circles/:path*", "/approvals", "/activity", "/explore", "/profile", "/api/activity/:path*", "/api/circles/:path*", "/api/intents/:path*", "/api/wallet/:path*", "/api/auth/:path*", "/sign-in", "/auth/:path*", "/passport/:path*"].map((source) => ({
        source,
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "Cache-Control", value: "private, no-store" },
        ],
      })),
    ];
  },
};

export default config;
