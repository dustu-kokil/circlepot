import type { ReactNode } from "react";
import Link from "next/link";
import { Activity, ArrowUpRight, BookOpen, CircleDot, LogOut, ShieldCheck } from "lucide-react";
import { AppBrand } from "@/components/app-brand";
import { signOut } from "@/app/sign-in/actions";

export const dynamic = "force-dynamic";

export default function CirclesLayout({ children }: { children: ReactNode }) {
  return (
    <div className="desk-shell">
      <a className="site-skip" href="#workspace-content">Skip to content</a>
      <aside className="desk-sidebar">
        <AppBrand />
        <nav className="desk-nav" aria-label="Workspace">
          <Link className="desk-nav-active" href="/circles"><CircleDot size={18} /> My circles</Link>
          <Link href="/guide"><BookOpen size={18} /> Walkthrough</Link>
          <Link href="/proof"><ShieldCheck size={18} /> Contract proof</Link>
          <Link href="/status"><Activity size={18} /> System status</Link>
        </nav>
      </aside>
      <div className="desk-content">
        <header className="desk-topbar">
          <p className="site-network"><span /> Stellar Testnet</p>
          <div className="desk-top-actions">
            <Link href="/security">Security <ArrowUpRight size={15} /></Link>
            <form action={signOut}><button className="desk-signout" type="submit"><LogOut size={16} /> Sign out</button></form>
          </div>
        </header>
        <main id="workspace-content" className="desk-main">{children}</main>
      </div>
    </div>
  );
}
