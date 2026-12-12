import { Wallet } from "lucide-react";

import { cn } from "@/lib/utils";

// The PCF logo: the white wallet on the primary color, as on the app icon (scripts/generate-icons.py). The pet that
// walks about the app is separate (components/chewy).
export function PcfLogo({ className }: { className?: string }) {
  return (
    <span aria-hidden className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground", className)}>
      <Wallet className="size-1/2" />
    </span>
  );
}
