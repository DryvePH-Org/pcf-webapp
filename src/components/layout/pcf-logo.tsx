import { cn } from "@/lib/utils";

// The PCF logo: Chewy's face (scripts/generate-icons.py), pixel sharp at any size. The walking Chewy is the pet
// (components/chewy).
export function PcfLogo({ className }: { className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/icons/pcf-cat.png"
      alt=""
      aria-hidden
      width={64}
      height={64}
      className={cn("size-9 shrink-0 rounded-lg [image-rendering:pixelated]", className)}
    />
  );
}
