import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { AppBrand } from "@/components/app-brand";
import { ThemeSelect } from "@/components/theme-select";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="public-site sign-in-site">
      <header className="site-boundary sign-in-header">
        <Link className="site-button site-button-outline" href="/"><ArrowLeft size={16} /> Home</Link>
        <div className="sign-in-tools"><ThemeSelect /><AppBrand /></div>
      </header>
      {children}
    </div>
  );
}
