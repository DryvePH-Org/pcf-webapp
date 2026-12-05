import { cn } from "@/lib/utils";

import MOODS from "./moods.json";

// Piso, the PCF cat. Each mood is a strip of 20 x 20 pixel frames in public/piso, drawn by scripts/draw-piso.py,
// which also writes moods.json (frames and the length of one loop). Show it at 40 or 80 pixels so every pixel stays
// the same size. People who ask their device for less motion see the first frame only.
export type PisoMood = keyof typeof MOODS;

const LABELS: Partial<Record<PisoMood, string>> = {
  walk: "Piso the cat, walking",
  alert: "Piso the cat, ears up",
  happy: "Piso the cat, hopping happily",
  sleepy: "Piso the cat, napping",
};

// how long one loop of a mood lasts, for the moods Piso plays once (a yawn, a lick, a game)
export const moodMs = (mood: PisoMood) => MOODS[mood].ms;

export function Piso({ mood = "idle", className, decorative = false, flip = false, once = false }: { mood?: PisoMood; className?: string; decorative?: boolean; flip?: boolean; once?: boolean }) {
  const { frames, ms } = MOODS[mood];
  return (
    <span
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : (LABELS[mood] ?? "Piso the cat")}
      aria-hidden={decorative || undefined}
      className={cn("piso inline-block size-10 shrink-0", flip && "-scale-x-100", className)}
      style={{
        backgroundImage: `url(/piso/piso-${mood}.png)`,
        backgroundSize: `${frames * 100}% 100%`,
        animation: `piso-play ${ms}ms steps(${frames - 1}, jump-none) ${once ? "1 forwards" : "infinite"}`,
      }}
    />
  );
}
