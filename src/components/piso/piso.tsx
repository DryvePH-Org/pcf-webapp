import { cn } from "@/lib/utils";

// Piso, the PCF cat. Each mood is a strip of 20 x 20 pixel frames in public/piso (drawn by scripts/draw-piso.py),
// played with CSS steps. Show it at 40 or 80 pixels so every pixel stays the same size. People who ask their device
// for less motion see the first frame only.
export type PisoMood = "idle" | "walk" | "alert" | "happy" | "sleepy";

const MOODS: Record<PisoMood, { frames: number; ms: number; label: string }> = {
  idle: { frames: 12, ms: 3600, label: "Piso the cat" },
  walk: { frames: 4, ms: 600, label: "Piso the cat, walking" },
  alert: { frames: 4, ms: 1000, label: "Piso the cat, ears up" },
  happy: { frames: 6, ms: 900, label: "Piso the cat, hopping happily" },
  sleepy: { frames: 8, ms: 3200, label: "Piso the cat, napping" },
};

export function Piso({ mood = "idle", className, decorative = false, flip = false }: { mood?: PisoMood; className?: string; decorative?: boolean; flip?: boolean }) {
  const { frames, ms, label } = MOODS[mood];
  return (
    <span
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : label}
      aria-hidden={decorative || undefined}
      className={cn("piso inline-block size-10 shrink-0", flip && "-scale-x-100", className)}
      style={{
        backgroundImage: `url(/piso/piso-${mood}.png)`,
        backgroundSize: `${frames * 100}% 100%`,
        animation: `piso-play ${ms}ms steps(${frames - 1}, jump-none) infinite`,
      }}
    />
  );
}
