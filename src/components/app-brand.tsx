import Link from "next/link";
import Image from "next/image";
import logo from "../../assets/circlepot-pixel-mark.png";

export function AppBrand({ href = "/" }: { href?: string } = {}) {
  return (
    <Link className="brand" href={href} aria-label="CirclePot home">
      <span className="brand-mark" aria-hidden="true"><Image src={logo} width={32} height={32} alt="" /></span>
      <span>circlepot<span className="brand-accent">.</span></span>
    </Link>
  );
}
