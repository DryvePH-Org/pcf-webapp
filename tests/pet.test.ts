import { describe, expect, it } from "vitest";

import { pickPastime } from "@/components/chewy/chewy-pet";
import MOODS from "@/components/chewy/moods.json";
import { existsSync } from "node:fs";

import { pickQuip, quipsFor } from "@/lib/chewy-quips";
import { chewyHello } from "@/lib/chewy";
import { CHEWY_COLORS, DEFAULT_PET, PATTERNS_FOR, PET_MOVES, PET_PRESETS, PET_SPECIES, petSchema, petToSave, readPet, withSpecies } from "@/lib/pet";
import { recolorPixels, stripeColor, stripUrl } from "@/lib/pet-colors";
import { chooseRide } from "@/lib/pet-rides";
import { isChristmas } from "@/lib/season";
import RIDES from "@/components/chewy/rides.json";

describe("pet settings", () => {
  it("is Chewy as it always was when nothing is saved, or the saved data is bad", () => {
    expect(readPet({})).toEqual(DEFAULT_PET);
    expect(readPet(null)).toEqual(DEFAULT_PET);
    expect(readPet({ pattern: "plaid" })).toEqual(DEFAULT_PET);
    expect(readPet({ owner: "someone" })).toEqual(DEFAULT_PET);
  });

  it("fills in what is missing and keeps what was chosen", () => {
    const pet = readPet({ name: " Mochi ", colors: { fur: "#2a2a33" }, enabled: false, moves_off: ["box", "box"] });
    expect(pet).toMatchObject({ name: "Mochi", enabled: false, moves_off: ["box"], pattern: "classic" });
    expect(pet.colors).toEqual({ ...CHEWY_COLORS, fur: "#2a2a33" });
    expect(readPet({ name: "   " }).name).toBe("Chewy");
  });

  it("saves only what differs from Chewy", () => {
    expect(petToSave(DEFAULT_PET)).toEqual({});
    const pet = { ...DEFAULT_PET, name: "Mochi", colors: { ...CHEWY_COLORS, eyes: "#3a78c8" }, chat: "never" as const, moves_off: ["sneeze" as const] };
    expect(petToSave(pet)).toEqual({ name: "Mochi", colors: { eyes: "#3a78c8" }, chat: "never", moves_off: ["sneeze"] });
    expect(petSchema.safeParse(petToSave(pet)).success).toBe(true);
  });

  it("refuses odd names and colors", () => {
    expect(petSchema.safeParse({ name: "<b>Cat</b>" }).success).toBe(false);
    expect(petSchema.safeParse({ name: "A very very long pet name" }).success).toBe(false);
    expect(petSchema.safeParse({ colors: { fur: "red" } }).success).toBe(false);
    for (const preset of Object.values(PET_PRESETS).flat()) expect(petSchema.safeParse({ colors: preset.colors }).success, preset.name).toBe(true);
  });

  it("has a picture for every move a person can switch off", () => {
    for (const move of PET_MOVES) expect(MOODS, move).toHaveProperty(move);
  });
});

describe("pet types", () => {
  it("has every move drawn for every pet", () => {
    for (const species of PET_SPECIES) for (const mood of Object.keys(MOODS)) expect(existsSync(`public${stripUrl(mood, species)}`), `${species} ${mood}`).toBe(true);
    expect(stripUrl("idle")).toBe("/chewy/chewy-idle.png");
  });

  it("starts a new pet in its own look, with a pattern it has", () => {
    const dog = withSpecies({ ...DEFAULT_PET, pattern: "tabby" }, "dog");
    expect(dog).toMatchObject({ species: "dog", colors: PET_PRESETS.dog[0].colors, pattern: "classic" });
    expect(readPet({ species: "parrot", pattern: "tabby" }).pattern).toBe("classic");
    expect(PATTERNS_FOR.cat).toContain("tabby");
  });

  it("speaks as its own animal", () => {
    expect(chewyHello("en", "Bantay", "dog")).toBe("Hi! I'm Bantay, your petty cash pup assistant.");
    expect(chewyHello("en")).toBe("Hi! I'm Chewy, your petty cat assistant.");
    const moment = { now: new Date("2026-12-12T03:00:00Z"), role: "requester" as const, waiting: 0, night: false };
    const parrot = quipsFor({ ...moment, species: "parrot" }).map((quip) => quip.en);
    expect(parrot).toContain("Squawk! Receipts! Receipts!");
    expect(parrot).not.toContain("Meow.");
    expect(quipsFor({ ...moment, species: "dog", petted: true }).map((quip) => quip.en)).not.toContain("Prrrr…");
    expect(pickQuip({ ...moment, species: "cat" }, [])).toBeTruthy();
  });

  it("is saved and checked", () => {
    expect(petToSave(withSpecies(DEFAULT_PET, "bunny"))).toMatchObject({ species: "bunny" });
    expect(petSchema.safeParse({ species: "dragon" }).success).toBe(false);
  });
});

describe("recoloring", () => {
  const px = (...colors: [number, number, number][]) => new Uint8ClampedArray(colors.flatMap((c) => [...c, 255]));
  const FUR: [number, number, number] = [252, 176, 96];
  const STRIPE: [number, number, number] = [252, 176, 97];
  const WHITE: [number, number, number] = [255, 255, 255];
  const COIN: [number, number, number] = [250, 200, 80];
  const colors = { fur: "#102030", second: "#405060", eyes: "#708090", outline: "#000000" };

  it("swaps the fur, the white, the eyes and the outline, and leaves props alone", () => {
    const data = px(FUR, WHITE, [60, 34, 18], [150, 84, 36], COIN, STRIPE);
    recolorPixels(data, colors, "classic");
    expect([...data]).toEqual([16, 32, 48, 255, 64, 80, 96, 255, 112, 128, 144, 255, 0, 0, 0, 255, 250, 200, 80, 255, 16, 32, 48, 255]);
  });

  it("always shades a dog's ears and a parrot's wings, but a cat's stripes only when it is a tabby", () => {
    for (const [species, pattern, shaded] of [["dog", "classic", true], ["parrot", "classic", true], ["dog", "solid", false], ["cat", "classic", false], ["bunny", "classic", false]] as const) {
      const data = px(STRIPE);
      recolorPixels(data, colors, pattern, species);
      expect([...data.slice(0, 3)], `${species} ${pattern}`).toEqual(shaded ? stripeColor(colors) : [16, 32, 48]);
    }
  });

  it("paints the stripes for a tabby and the white as fur for one color", () => {
    const tabby = px(STRIPE);
    recolorPixels(tabby, colors, "tabby");
    expect([...tabby.slice(0, 3)]).toEqual(stripeColor(colors));
    const solid = px(WHITE);
    recolorPixels(solid, colors, "solid");
    expect([...solid.slice(0, 3)]).toEqual([16, 32, 48]);
  });
});

describe("the Christmas party", () => {
  it("runs from 1 December to 6 January in Manila, every year", () => {
    expect(isChristmas(new Date("2026-11-30T15:59:00Z"))).toBe(false);
    expect(isChristmas(new Date("2026-11-30T16:00:00Z"))).toBe(true);
    expect(isChristmas(new Date("2027-01-06T15:59:00Z"))).toBe(true);
    expect(isChristmas(new Date("2027-01-06T16:00:00Z"))).toBe(false);
    expect(isChristmas(new Date("2027-12-25T00:00:00Z"))).toBe(true);
  });

  it("dresses every pet, in every move", () => {
    for (const species of PET_SPECIES) for (const mood of Object.keys(MOODS)) expect(existsSync(`public${stripUrl(mood, species, true)}`), `${species} ${mood}`).toBe(true);
  });

  it("keeps the clothes' own colors on a custom-made pet", () => {
    const clothes: [number, number, number][] = [[214, 40, 57], [38, 146, 84], [248, 250, 253], [158, 106, 62]];
    const data = new Uint8ClampedArray(clothes.flatMap((c) => [...c, 255]));
    recolorPixels(data, { fur: "#102030", second: "#405060", eyes: "#708090", outline: "#000000" }, "solid", "dog");
    expect([...data]).toEqual(clothes.flatMap((c) => [...c, 255]));
  });
});

describe("the ride home", () => {
  // a computer: the floor is at the bottom of the side menu
  const floor = { x: 130, y: 810 };
  const from = (height: number, christmas = true) => chooseRide({ x: 800, y: height * 900 }, floor, height, christmas);

  it("goes by where the pet was let go", () => {
    expect([from(0.1), from(0.3), from(0.4), from(0.6), from(0.7), from(0.95)]).toEqual(["parol", "parol", "lights", "lights", "sleigh", "sleigh"]);
    expect([from(0.1, false), from(0.5, false), from(0.9, false)]).toEqual(["balloon", "balloon", "car"]);
  });

  it("is always the sleigh when the floor is above, as in the top bar of a phone", () => {
    for (const height of [0.2, 0.5, 0.9]) expect(chooseRide({ x: 200, y: height * 800 }, { x: 180, y: 56 }, height, true)).toBe("sleigh");
  });

  it("is a hop when it was hardly moved, and every ride has its picture", () => {
    expect(chooseRide({ x: 150, y: 790 }, floor, 0.88, true)).toBe("hop");
    for (const name of Object.keys(RIDES)) expect(existsSync(`public/chewy/rides/${name}.png`), name).toBe(true);
  });
});

describe("pickPastime", () => {
  it("never picks a move the owner switched off", () => {
    for (let roll = 0; roll < 1; roll += 0.01) expect(pickPastime(["walk", "look"], roll)).not.toMatch(/^(walk|look)$/);
  });
  it("sits still when every move is off", () => {
    expect(pickPastime(PET_MOVES)).toBeNull();
  });
});
