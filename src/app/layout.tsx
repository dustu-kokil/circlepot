import type { Metadata } from "next";
import type { ReactNode } from "react";
import "@fontsource/geist/latin-400.css";
import "@fontsource/geist/latin-500.css";
import "@fontsource/geist/latin-600.css";
import "@fontsource/geist/latin-700.css";
import "@fontsource/geist/vietnamese-400.css";
import "@fontsource/geist/vietnamese-600.css";
import "@fontsource/geist-mono/latin-500.css";
import "@fontsource/instrument-serif/latin-400.css";
import "@fontsource/instrument-serif/latin-400-italic.css";
import { appearanceScript } from "@/lib/appearance";
import "./globals.css";
import "./workspace.css";

export const metadata: Metadata = {
  title: "CirclePot â€“ Savings circles",
  description: "Organize a savings circle, track USDC contributions, and verify approvals on Stellar Testnet.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: appearanceScript }} /></head>
      <body>{children}</body>
    </html>
  );
}
