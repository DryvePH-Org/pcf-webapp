import { cn } from "@/lib/utils";

// The PCF logo: the cat icon, pixel sharp at any size. The living, walking Piso is the pet (components/piso).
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
