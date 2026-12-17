"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookOpen, CircleDot, Globe, History, ShieldCheck, SquareCheck, UserRound } from "lucide-react";
import { WorkspaceLinkIcon } from "./workspace-link-icon";

const navigation = [
  { label: "My circles", short: "Circles", href: "/circles", icon: CircleDot, group: "main" },
  { label: "Approvals", short: "Approvals", href: "/approvals", icon: SquareCheck, badgeKey: "approvals", group: "main" },
  { label: "Activity", short: "Activity", href: "/activity", icon: History, group: "main" },
  { label: "Explore", short: "Explore", href: "/explore", icon: Globe, group: "main" },
  { label: "Profile", short: "Profile", href: "/profile", icon: UserRound, group: "main" },
  { label: "Testnet guide", short: "Testnet guide", href: "/guide", icon: BookOpen, group: "help" },
  { label: "Proof & status", short: "Proof & status", href: "/proof", icon: ShieldCheck, group: "help" },
] as const;

export function WorkspaceNav({ group, pending, mobile = false }: {
  group: "main" | "help"; pending: number; mobile?: boolean;
}) {
  const path = usePathname();
  return (
    <nav className={mobile ? "desk-mobile-nav" : "desk-nav"} aria-label={mobile ? "Mobile workspace" : group === "help" ? "Help and proof" : "Workspace"}>
      {navigation.filter((item) => item.group === group).map((item) => {
        const active = path === item.href || path.startsWith(item.href + "/");
        const badge = "badgeKey" in item && pending > 0;
        return (
          <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined}>
            <WorkspaceLinkIcon size={19}><item.icon size={19} aria-hidden="true" /></WorkspaceLinkIcon>
            <span>{mobile ? item.short : item.label}</span>
            {badge && <span className="desk-count" aria-label={`${pending} payouts waiting for your vote`}>{pending > 99 ? "99+" : pending}</span>}
          </Link>
        );
      })}
    </nav>
  );
}
