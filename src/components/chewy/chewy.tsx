"use client";

import { useEffect, useState } from "react";

import { petStrip, petStripNow } from "@/lib/pet-colors";
import { SPECIES_NOUN, type PetSettings } from "@/lib/pet";
import { cn } from "@/lib/utils";

import MOODS from "./moods.json";
import { usePet } from "./pet-context";

// Chewy, the PCF cat, or the pet its owner chose, named and colored instead. Each mood is a strip of 20 x 20 pixel frames
// in public/chewy, drawn by scripts/draw-chewy.py, which also writes moods.json (frames and the length of one loop).
// Show it at 40 or 80 pixels so every pixel stays the same size. People who ask their device for less motion see
// the first frame only. At Christmas every pet, whatever its colors, wears its party clothes: those frames are 26 pixels
// tall, so a hat stands out above the usual square and nothing around the pet moves.
export type ChewyMood = keyof typeof MOODS;

const LABELS: Partial<Record<ChewyMood, string>> = {
  walk: "walking",
  alert: "ears up",
  happy: "hopping happily",
  celebrate: "celebrating",
  sleepy: "napping",
  curl: "curled up asleep",
  held: "being carried",
  ride: "riding home",
};

// how long one loop of a mood lasts, for the moods Chewy plays once (a yawn, a lick, a game)
export const moodMs = (mood: ChewyMood) => MOODS[mood].ms;

export function Chewy({ mood = "idle", className, decorative = false, flip = false, once = false, hideWhenOff = false, pet: own, christmas: party }: { mood?: ChewyMood; className?: string; decorative?: boolean; flip?: boolean; once?: boolean; hideWhenOff?: boolean; pet?: PetSettings; christmas?: boolean }) {
  const { pet: theirs, christmas: season } = usePet();
  const pet = own ?? theirs;
  const { frames, ms } = MOODS[mood];
  const christmas = party ?? season;
  // in the owner's colors: at once when it is Chewy or already made, otherwise a moment later (hidden until then)
  const ready = petStripNow(mood, pet, christmas);
  const [made, setMade] = useState<{ id: string; url: string } | null>(null);
  const id = `${pet.species}|${mood}|${JSON.stringify(pet.colors)}|${pet.pattern}|${christmas}`;
  useEffect(() => {
    if (ready) return;
    let live = true;
    petStrip(mood, pet, christmas).then((url) => live && setMade({ id, url }), () => undefined);
    return () => {
      live = false;
    };
    // the id holds everything the picture depends on
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, ready]);
  const src = ready ?? (made?.id === id ? made.url : null);
  if (hideWhenOff && !pet.enabled) return null;
  const label = `${pet.name} the ${SPECIES_NOUN[pet.species]}${LABELS[mood] ? `, ${LABELS[mood]}` : ""}`;
  return (
    <span
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : label}
      aria-hidden={decorative || undefined}
      className={cn("relative inline-block size-10 shrink-0", flip && "-scale-x-100", !src && "invisible", className)}
    >
      <span
        className="chewy pointer-events-none absolute inset-x-0 bottom-0"
        style={{
          height: christmas ? "130%" : "100%",
          backgroundImage: src ? `url(${src})` : undefined,
          backgroundSize: `${frames * 100}% 100%`,
          // jump-none counts the stops, both ends included: one per frame, so every stop is a whole frame
          animation: `chewy-play ${ms}ms steps(${frames}, jump-none) ${once ? "1 forwards" : "infinite"}`,
        }}
      />
    </span>
  );
}
