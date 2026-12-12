import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { WorkspaceHeading } from "@/components/workspace-ui";
import { CircleCreateForm } from "@/components/circle-forms";
import { requirePageUser } from "@/server/auth/session";

export default async function NewCirclePage() {
  await requirePageUser("/circles/new");
  return (
    <>
      <Link className="site-text-link workspace-back" href="/circles"><ArrowLeft size={16} /> My circles</Link>
      <WorkspaceHeading title="Create a circle" description="Set the terms everyone will accept before the circle starts." />
      <CircleCreateForm />
    </>
  );
}
