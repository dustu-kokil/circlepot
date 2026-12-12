import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { ThemeSelect } from "@/components/theme-select";
import { AppBrand } from "@/components/app-brand";

export function PublicFrame({ children }: { children: ReactNode }) {
  return (
    <div className="public-site">
      <a className="site-skip" href="#main-content">Skip to content</a>
      <header className="site-header site-boundary">
        <AppBrand />
        <nav className="site-nav" aria-label="Main">
          <Link href="/#about">About</Link>
          <Link href="/guide">How it works</Link>
          <Link href="/security">Security</Link>
        </nav>
        <div className="site-header-tools"><ThemeSelect /><Link className="site-button site-button-ink site-header-action" href="/circles">Open workspace <ArrowUpRight size={16} /></Link></div>
      </header>
      <main id="main-content" className="site-boundary">{children}</main>
      <footer className="site-footer site-boundary">
        <AppBrand />
        <nav aria-label="Footer">
          <Link href="/status">System status</Link>
          <Link href="/proof">Contract proof</Link>
          <a href="https://github.com/dustu-kokil/circlepot">Source code <ArrowUpRight size={13} /></a>
        </nav>
      </footer>
    </div>
  );
}
