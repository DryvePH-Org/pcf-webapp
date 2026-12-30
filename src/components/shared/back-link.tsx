import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import Link from "@/components/shared/link";

/** The way back, above the name of a page. */
export const BackLink = ({ href, children }: { href: string; children: ReactNode }) => (
  <Link href={href} className="tap-link inline-flex min-h-9 items-center gap-1.5 rounded-lg text-[15px] font-semibold text-brand-text outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50">
    <ArrowLeft className="size-4" aria-hidden />
    {children}
  </Link>
);
