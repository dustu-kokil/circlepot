import { permanentRedirect } from "next/navigation";

export default function SystemStatusRedirect() {
  permanentRedirect("/proof?tab=status");
}
