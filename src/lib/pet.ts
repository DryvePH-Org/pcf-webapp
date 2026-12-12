import { z } from "zod";

// Each person's pet: what animal, its name, colors, pattern, moves and how much it talks, or off. Kept on the profile
// (phase 79); an empty object is Chewy as it always was, and anything missing or unknown falls back to that.
export const PET_SPECIES = ["cat", "dog", "bunny", "parrot"] as const;
export type PetSpecies = (typeof PET_SPECIES)[number];
export const SPECIES_LABELS: Record<PetSpecies, string> = { cat: "Cat", dog: "Dog", bunny: "Bunny", parrot: "Parrot" };
// what it is called in a sentence ("Chewy the cat", "your petty cash pup")
export const SPECIES_NOUN: Record<PetSpecies, string> = { cat: "cat", dog: "pup", bunny: "bunny", parrot: "parrot" };
export const PET_PATTERNS = ["classic", "solid", "tabby"] as const;
export const PET_ENERGY = ["calm", "normal", "playful"] as const;
export const PET_CHAT = ["often", "sometimes", "never"] as const;

// The moves a pet does on its own, which a person can switch off. (Napping, the "!", the hop and the purr answer
// what happens in the app, so they always stay.)
export const PET_MOVES = [
  "walk", "look", "groom", "play", "yawn", "butterfly", "box", "think", "sneeze", "dance",
  "stretch", "rollover", "chase", "jump", "snack", "count", "peek",
] as const;
export type PetMove = (typeof PET_MOVES)[number];

export const MOVE_LABELS: Record<PetMove, string> = {
  walk: "Stroll", look: "Look around", groom: "Groom", play: "Bat a coin", yawn: "Yawn",
  butterfly: "Chase a butterfly", box: "Sit in a box", think: "Think", sneeze: "Sneeze", dance: "Dance",
  stretch: "Stretch", rollover: "Roll over", chase: "Chase its tail", jump: "Big jump", snack: "Snack",
  count: "Count coins", peek: "Peek in",
};
// the new moves, marked in the settings
export const NEW_MOVES: PetMove[] = ["stretch", "rollover", "chase", "jump", "snack", "count", "peek"];

export type PetColors = { fur: string; second: string; eyes: string; outline: string };

// The colors the pictures are drawn in (scripts/draw-chewy.py): Chewy as it always was.
export const CHEWY_COLORS: PetColors = { fur: "#fcb060", second: "#ffffff", eyes: "#3c2212", outline: "#965424" };

type Preset = { name: string; colors: PetColors; pattern?: (typeof PET_PATTERNS)[number] };

// Ready-made looks for each animal, for anyone who would rather not pick colors; the first is that animal's default.
export const PET_PRESETS: Record<PetSpecies, Preset[]> = {
  cat: [
    { name: "Chewy orange", colors: CHEWY_COLORS },
    { name: "Tuxedo", colors: { fur: "#2e2c38", second: "#f4f2f8", eyes: "#e8b830", outline: "#141218" } },
    { name: "Grey tabby", colors: { fur: "#a3a3ad", second: "#ecebf0", eyes: "#3f7a3a", outline: "#4b4a55" }, pattern: "tabby" },
    { name: "Black cat", colors: { fur: "#26242c", second: "#26242c", eyes: "#f0c419", outline: "#0c0b10" }, pattern: "solid" },
    { name: "Cream", colors: { fur: "#f4dfb8", second: "#fffaf0", eyes: "#5a3a1e", outline: "#a8865a" } },
    { name: "Brown tabby", colors: { fur: "#a8744a", second: "#efe0cc", eyes: "#3c5a20", outline: "#5a3a1e" }, pattern: "tabby" },
    { name: "Siamese", colors: { fur: "#efe3cf", second: "#fbf6ec", eyes: "#3a78c8", outline: "#6b4a36" } },
    { name: "Pink", colors: { fur: "#f6b3c8", second: "#ffffff", eyes: "#4a2236", outline: "#b0607a" } },
  ],
  dog: [
    { name: "Golden", colors: { fur: "#d9a066", second: "#fff6e8", eyes: "#2a1a10", outline: "#6e4524" } },
    { name: "Aspin", colors: { fur: "#b98552", second: "#f3e2c8", eyes: "#2a1a10", outline: "#5a3a1e" } },
    { name: "Black lab", colors: { fur: "#2b2a30", second: "#3a3940", eyes: "#7a4a20", outline: "#0e0d12" } },
    { name: "Husky", colors: { fur: "#8c8f9c", second: "#f5f6fa", eyes: "#3a8ee0", outline: "#3c3e48" } },
    { name: "Beagle", colors: { fur: "#c47a3a", second: "#ffffff", eyes: "#2a1a10", outline: "#4a2c14" } },
    { name: "Chocolate", colors: { fur: "#6b4128", second: "#a8724e", eyes: "#2a1408", outline: "#2e1a0e" } },
    { name: "White", colors: { fur: "#f4f2ee", second: "#ffffff", eyes: "#2a2420", outline: "#9a948c" } },
    { name: "Shiba", colors: { fur: "#e08a3c", second: "#fff4e2", eyes: "#2a1a10", outline: "#7a4218" } },
  ],
  bunny: [
    { name: "Brown", colors: { fur: "#c9b8a6", second: "#ffffff", eyes: "#3a2a22", outline: "#6e5a4a" } },
    { name: "Snow", colors: { fur: "#fbfbfd", second: "#ffffff", eyes: "#d0405a", outline: "#a8a4b0" } },
    { name: "Grey", colors: { fur: "#9c9aa6", second: "#ecebf0", eyes: "#26242c", outline: "#4a4852" } },
    { name: "Dutch", colors: { fur: "#3a3640", second: "#ffffff", eyes: "#26242c", outline: "#141218" } },
    { name: "Caramel", colors: { fur: "#d8995a", second: "#fff2e0", eyes: "#3a2a22", outline: "#7a4a22" } },
    { name: "Lavender", colors: { fur: "#c7b8e8", second: "#ffffff", eyes: "#3a2a4a", outline: "#6a5a90" } },
  ],
  parrot: [
    { name: "Green", colors: { fur: "#43a047", second: "#ffd54f", eyes: "#111111", outline: "#1b4d22" } },
    { name: "Blue macaw", colors: { fur: "#1e88e5", second: "#ffca28", eyes: "#111111", outline: "#0d3c6e" } },
    { name: "Scarlet", colors: { fur: "#e53935", second: "#ffd54f", eyes: "#111111", outline: "#7a1414" } },
    { name: "Cockatiel", colors: { fur: "#b0b0b8", second: "#fff176", eyes: "#111111", outline: "#555560" } },
    { name: "Lovebird", colors: { fur: "#66bb6a", second: "#ffab91", eyes: "#111111", outline: "#2e6b32" } },
    { name: "Cockatoo", colors: { fur: "#f4f4f6", second: "#ffe082", eyes: "#111111", outline: "#9a9aa4" } },
  ],
};
// Tabby stripes are drawn on the cat only; the dog's ears and the parrot's wings are always a shade darker.
export const PATTERNS_FOR: Record<PetSpecies, (typeof PET_PATTERNS)[number][]> = {
  cat: ["classic", "solid", "tabby"],
  dog: ["classic", "solid"],
  bunny: ["classic", "solid"],
  parrot: ["classic", "solid"],
};

export type PetSettings = {
  enabled: boolean;
  species: PetSpecies;
  name: string;
  colors: PetColors;
  pattern: (typeof PET_PATTERNS)[number];
  energy: (typeof PET_ENERGY)[number];
  chat: (typeof PET_CHAT)[number];
  size: "normal" | "big";
  moves_off: PetMove[];
};

export const DEFAULT_PET: PetSettings = {
  enabled: true,
  species: "cat",
  name: "Chewy",
  colors: CHEWY_COLORS,
  pattern: "classic",
  energy: "normal",
  chat: "sometimes",
  size: "normal",
  moves_off: [],
};

const hex = z.string().regex(/^#[0-9a-f]{6}$/);
// what is saved (the database checks the same): every key optional
export const petSchema = z.object({
  enabled: z.boolean().optional(),
  species: z.enum(PET_SPECIES).optional(),
  name: z.string().trim().max(20, "Keep the name to 20 characters.").regex(/^[^\x00-\x1f\x7f<>]*$/, "Use letters, numbers and spaces.").optional(),
  colors: z.object({ fur: hex, second: hex, eyes: hex, outline: hex }).partial().optional(),
  pattern: z.enum(PET_PATTERNS).optional(),
  energy: z.enum(PET_ENERGY).optional(),
  chat: z.enum(PET_CHAT).optional(),
  size: z.enum(["normal", "big"]).optional(),
  moves_off: z.array(z.enum(PET_MOVES)).max(40).optional(),
}).strict();

// The saved settings with everything missing filled in. Bad or old data never breaks the pet: it becomes Chewy.
export function readPet(raw: unknown): PetSettings {
  const parsed = petSchema.safeParse(raw ?? {});
  if (!parsed.success) return DEFAULT_PET;
  const p = parsed.data;
  const species = p.species ?? DEFAULT_PET.species;
  return {
    ...DEFAULT_PET,
    ...p,
    name: p.name?.trim() || DEFAULT_PET.name,
    colors: { ...DEFAULT_PET.colors, ...p.colors },
    moves_off: [...new Set(p.moves_off ?? [])],
    // a pattern this animal has (only a cat is tabby)
    pattern: p.pattern && PATTERNS_FOR[species].includes(p.pattern) ? p.pattern : DEFAULT_PET.pattern,
  };
}

// Only what differs from Chewy is saved, so the defaults can still improve later.
export function petToSave(pet: PetSettings): z.infer<typeof petSchema> {
  const out: z.infer<typeof petSchema> = {};
  if (!pet.enabled) out.enabled = false;
  if (pet.species !== DEFAULT_PET.species) out.species = pet.species;
  const name = pet.name.trim();
  if (name && name !== DEFAULT_PET.name) out.name = name;
  const colors = Object.fromEntries(Object.entries(pet.colors).filter(([key, value]) => value !== DEFAULT_PET.colors[key as keyof PetColors]));
  if (Object.keys(colors).length) out.colors = colors;
  if (pet.pattern !== DEFAULT_PET.pattern) out.pattern = pet.pattern;
  if (pet.energy !== DEFAULT_PET.energy) out.energy = pet.energy;
  if (pet.chat !== DEFAULT_PET.chat) out.chat = pet.chat;
  if (pet.size !== DEFAULT_PET.size) out.size = pet.size;
  if (pet.moves_off.length) out.moves_off = pet.moves_off;
  return out;
}

export const looksLikeChewy = (pet: PetSettings) =>
  pet.species === "cat" && pet.pattern === "classic" && (Object.keys(CHEWY_COLORS) as (keyof PetColors)[]).every((key) => pet.colors[key] === CHEWY_COLORS[key]);

// A new animal starts in its own default look (colors and a pattern it has).
export function withSpecies(pet: PetSettings, species: PetSpecies): PetSettings {
  const look = PET_PRESETS[species][0];
  return { ...pet, species, colors: look.colors, pattern: look.pattern ?? "classic" };
}
