import type { NextConfig } from "next";

const config: NextConfig = {
  async headers() {
    return ["/circles/:path*", "/api/circles/:path*", "/sign-in", "/auth/:path*"].map((source) => ({
      source,
      headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
    }));
  },
};

export default config;
