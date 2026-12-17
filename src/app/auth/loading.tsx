import { LoadingSkeleton } from "@/components/loading-skeleton";

export default function AuthLoading() {
  return <main className="site-boundary sign-in-layout"><div className="sign-in-panel">
    <LoadingSkeleton label="Loading sign-in…" layout="form" />
  </div></main>;
}
