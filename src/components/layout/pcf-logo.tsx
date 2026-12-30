import { Wallet } from "lucide-react";

import { cn } from "@/lib/utils";

// The PCF logo: the white wallet on the person's accent color. The pet that
// walks about the app is separate (components/chewy).
export function PcfLogo({ className }: { className?: string }) {
  return (
    <span aria-hidden className={cn("flex size-9 shrink-0 items-center justify-center rounded-[11px] bg-brand-strong text-white", className)}>
      <Wallet className="size-1/2" />
    </span>
  );
}
