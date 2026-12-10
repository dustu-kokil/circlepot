import Link from "next/link";
import { Orbit } from "lucide-react";

export function AppBrand() {
  return (
    <Link className="brand" href="/" aria-label="CirclePot home">
      <span className="brand-mark"><Orbit size={22} aria-hidden /></span>
      <span>Circle<span className="brand-accent">Pot</span></span>
    </Link>
  );
}
