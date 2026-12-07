import { cn } from "@/lib/utils";

import MOODS from "./moods.json";

// Chewy, the PCF cat. Each mood is a strip of 20 x 20 pixel frames in
// public/chewy, drawn by scripts/draw-chewy.py, which also writes moods.json (frames and the length of one loop).
// Show it at 40 or 80 pixels so every pixel stays the same size. People who ask their device for less motion see
// the first frame only.
export type ChewyMood = keyof typeof MOODS;

const LABELS: Partial<Record<ChewyMood, string>> = {
  walk: "Chewy the cat, walking",
  alert: "Chewy the cat, ears up",
  happy: "Chewy the cat, hopping happily",
  sleepy: "Chewy the cat, napping",
};

// how long one loop of a mood lasts, for the moods Chewy plays once (a yawn, a lick, a game)
export const moodMs = (mood: ChewyMood) => MOODS[mood].ms;

export function Chewy({ mood = "idle", className, decorative = false, flip = false, once = false }: { mood?: ChewyMood; className?: string; decorative?: boolean; flip?: boolean; once?: boolean }) {
  const { frames, ms } = MOODS[mood];
  return (
    <span
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : (LABELS[mood] ?? "Chewy the cat")}
      aria-hidden={decorative || undefined}
      className={cn("chewy inline-block size-10 shrink-0", flip && "-scale-x-100", className)}
      style={{
        backgroundImage: `url(/chewy/chewy-${mood}.png)`,
        backgroundSize: `${frames * 100}% 100%`,
        // jump-none counts the stops, both ends included: one per frame, so every stop is a whole frame
        animation: `chewy-play ${ms}ms steps(${frames}, jump-none) ${once ? "1 forwards" : "infinite"}`,
      }}
    />
  );
}
