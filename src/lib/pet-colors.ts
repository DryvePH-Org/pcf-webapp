import { CHEWY_COLORS, looksLikeChewy, type PetColors, type PetSettings } from "@/lib/pet";

// A pet in its owner's colors. Each animal is drawn once, in Chewy's colors (scripts/draw-chewy.py); here every
// pixel of the fur, the white, the outline, the eyes and the "S" shade is swapped for the person's own. Props (the
// coin, the box, hearts, a parrot's beak) keep their colors. "S" is a cat's tabby stripes (only when it is a tabby),
// a dog's ears and a parrot's wings (always, unless it is all one color).
const rgb = (hex: string): [number, number, number] => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
const key = (r: number, g: number, b: number) => (r << 16) | (g << 8) | b;
const [FUR, WHITE, EYES, OUTLINE] = [CHEWY_COLORS.fur, CHEWY_COLORS.second, CHEWY_COLORS.eyes, CHEWY_COLORS.outline].map((hex) => key(...rgb(hex)));
// the stripes: the fur's color off by one in blue, so they cannot be seen until a tabby paints them
const STRIPE = FUR + 1;

// Stripes a shade darker than the fur, toward the outline.
export function stripeColor(colors: PetColors): [number, number, number] {
  const fur = rgb(colors.fur);
  const line = rgb(colors.outline);
  return [0, 1, 2].map((i) => Math.round(fur[i] * 0.62 + line[i] * 0.38)) as [number, number, number];
}

// Swaps the colors in place (RGBA pixels, as a canvas gives them).
export function recolorPixels(data: Uint8ClampedArray, colors: PetColors, pattern: PetSettings["pattern"], species: PetSettings["species"] = "cat"): void {
  const fur = rgb(colors.fur);
  const shaded = pattern === "tabby" || (pattern !== "solid" && (species === "dog" || species === "parrot"));
  const swap = new Map<number, [number, number, number]>([
    [FUR, fur],
    [STRIPE, shaded ? stripeColor(colors) : fur],
    [WHITE, pattern === "solid" ? fur : rgb(colors.second)],
    [EYES, rgb(colors.eyes)],
    [OUTLINE, rgb(colors.outline)],
  ]);
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue;
    const to = swap.get(key(data[i], data[i + 1], data[i + 2]));
    if (to) [data[i], data[i + 1], data[i + 2]] = to;
  }
}

// the cat's pictures kept their first names (chewy-*.png); the others are dog-*.png, bunny-*.png, parrot-*.png
// At Christmas the same moods in party clothes, in a folder of their own; the clothes keep their colors on every pet.
export const stripUrl = (mood: string, species: PetSettings["species"] = "cat", christmas = false) =>
  `/chewy/${christmas ? "christmas/" : ""}${species === "cat" ? "chewy" : species}-${mood}.png`;
const petKey = (mood: string, pet: PetSettings, christmas: boolean) => `${christmas ? "christmas|" : ""}${pet.species}|${mood}|${pet.colors.fur}${pet.colors.second}${pet.colors.eyes}${pet.colors.outline}|${pet.pattern}`;
const made = new Map<string, string>();
const making = new Map<string, Promise<string>>();

// The picture of this mood in the pet's colors right away, when it is Chewy or already made; otherwise null.
export function petStripNow(mood: string, pet: PetSettings, christmas = false): string | null {
  return looksLikeChewy(pet) ? stripUrl(mood, "cat", christmas) : (made.get(petKey(mood, pet, christmas)) ?? null);
}

// The picture of this mood in the pet's colors (a data URL), made once per look and kept for the visit.
export function petStrip(mood: string, pet: PetSettings, christmas = false): Promise<string> {
  const now = petStripNow(mood, pet, christmas);
  if (now) return Promise.resolve(now);
  const id = petKey(mood, pet, christmas);
  let job = making.get(id);
  if (!job) {
    job = new Promise<string>((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const context = canvas.getContext("2d");
        if (!context) return reject(new Error("No canvas"));
        context.drawImage(img, 0, 0);
        const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
        recolorPixels(pixels.data, pet.colors, pet.pattern, pet.species);
        context.putImageData(pixels, 0, 0);
        const url = canvas.toDataURL("image/png");
        made.set(id, url);
        resolve(url);
      };
      img.onerror = () => reject(new Error("Picture not loaded"));
      img.src = stripUrl(mood, pet.species, christmas);
    }).finally(() => making.delete(id));
    making.set(id, job);
  }
  return job;
}
