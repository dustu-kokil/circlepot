import type { ReactNode } from "react";
import Link from "next/link";
import { CircleDot } from "lucide-react";

export function WorkspaceHeading({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return <div className="desk-heading"><div><h1>{title}</h1><p>{description}</p></div>{action}</div>;
}

export function WorkspaceEmpty({ title, message, action }: { title: string; message: string; action?: ReactNode }) {
  return <div className="desk-empty desk-panel"><span className="landing-icon"><CircleDot size={21} /></span><h2>{title}</h2><p>{message}</p>{action}</div>;
}

export function WorkspaceTabs({ path, selected, tabs }: {
  path: string; selected: string; tabs: readonly { id: string; label: string }[];
}) {
  return (
    <nav className="workspace-tabs" aria-label="Page sections">
      {tabs.map((tab) => <Link key={tab.id} href={`${path}?tab=${tab.id}`} aria-current={tab.id === selected ? "page" : undefined} scroll={false}>{tab.label}</Link>)}
    </nav>
  );
}
