import type { ReactNode } from "react";
import Link from "next/link";
import { AppBrand } from "@/components/app-brand";
import { signOut } from "@/app/sign-in/actions";

export const dynamic = "force-dynamic";

export default function CirclesLayout({ children }: { children: ReactNode }) {
  return (
    <main className="standalone workspace">
      <div className="standalone-bar">
        <AppBrand />
        <nav className="workspace-nav" aria-label="Workspace">
          <Link href="/circles">My circles</Link>
          <form action={signOut}><button className="button button-secondary" type="submit">Sign out</button></form>
        </nav>
      </div>
      {children}
    </main>
  );
}
