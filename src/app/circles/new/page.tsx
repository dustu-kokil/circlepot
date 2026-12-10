import { CircleCreateForm } from "@/components/circle-forms";
import { requirePageUser } from "@/server/auth/session";

export default async function NewCirclePage() {
  await requirePageUser("/circles/new");
  return (
    <>
      <div className="standalone-heading"><h1>Create a circle</h1><p>Set the terms everyone will accept before the circle starts.</p></div>
      <CircleCreateForm />
    </>
  );
}
