import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { WorkspaceHeading } from "@/components/workspace-ui";
import { CircleCreateForm } from "@/components/circle-forms";
import { requirePageUser } from "@/server/auth/session";
import { database } from "@/server/db/runtime";
import { linkedWallet } from "@/server/domain/workspace/wallet";

export default async function NewCirclePage() {
  const userId = await requirePageUser("/circles/new");
  const address = await linkedWallet(database(), userId);
  return (
    <>
      <Link className="site-text-link workspace-back" href="/circles"><ArrowLeft size={16} /> My circles</Link>
      <WorkspaceHeading title="Create a circle" description="Set the terms everyone will accept before the circle starts." />
      <CircleCreateForm address={address} />
    </>
  );
}
