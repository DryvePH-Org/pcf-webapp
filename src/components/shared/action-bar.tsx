import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

// The main buttons of a form (Submit, Approve, Release cash) stay on screen while the form scrolls. On a phone the bar
// sits just above the bottom tabs; on a computer at the bottom of the window. It follows the form in the page, so the
// last field is never hidden under it.
export function ActionBar({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-20 rounded-xl border bg-card/95 p-3 shadow-sm backdrop-blur sm:p-4 lg:bottom-4 print:hidden",
        className,
      )}
    >
      {children}
    </div>
  );
}
