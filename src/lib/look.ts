// The accent color a person picked for the app; black and white until they pick one. It is only about looks and stays on this device (a cookie, so the server
// already draws the page in that color and nothing flashes).
export const ACCENTS = ["black", "blue", "green", "teal", "purple", "orange"] as const;
export type Accent = (typeof ACCENTS)[number];

export const ACCENT_COOKIE = "pcf-accent";

export const readAccent = (value: unknown): Accent => (ACCENTS as readonly unknown[]).includes(value) ? (value as Accent) : "black";

// What the picker shows: the same color as --brand in globals.css.
export const ACCENT_DOTS: Record<Accent, string> = {
  black: "#121614",
  blue: "#2f7de1",
  green: "#34a853",
  teal: "#14a098",
  purple: "#8b5cf6",
  orange: "#e8862e",
};

// Light or dark, kept on this device the same way. "auto" follows the device (globals.css decides, so nothing flashes).
export const THEMES = ["light", "dark", "auto"] as const;
export type Theme = (typeof THEMES)[number];

export const THEME_COOKIE = "pcf-theme";

export const readTheme = (value: unknown): Theme => (THEMES as readonly unknown[]).includes(value) ? (value as Theme) : "light";
