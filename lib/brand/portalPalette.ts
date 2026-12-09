// lib/brand/portalPalette.ts
// Turns an association's (or club's) colours into the CSS variables the public portal draws with, so every
// association looks like itself — Hockey Australia green and gold, Hockey Queensland maroon and gold, and so on.
// It also works out which text colour reads on each colour, so a pale accent never gets pale text.

import { contrastRatio, mixColours } from "@/lib/ui/readableText";

type Rgb = [number, number, number];

const FALLBACK = { primary: "#06054e", secondary: "#1a1870", tertiary: "#2d2a8c", accent: "#ffd700" };

const WHITE = "#ffffff";
const INK = "#0f172a";

function parse(hex: unknown): Rgb | null {
  if (typeof hex !== "string") return null;
  const c = hex.trim().replace(/^#/, "");
  const full = c.length === 3 ? c.split("").map((x) => x + x).join("") : c;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return null;
  return [parseInt(full.slice(0, 2), 16), parseInt(full.slice(2, 4), 16), parseInt(full.slice(4, 6), 16)];
}

const toHex = ([r, g, b]: Rgb) => `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;

/** A valid #rrggbb, or the fallback when the stored value is missing or malformed. */
function clean(value: unknown, fallback: string): string {
  const rgb = parse(value);
  return rgb ? toHex(rgb) : fallback;
}

/** White or near-black text, whichever reads better on `bg`. */
export function textOn(bg: string): string {
  const rgb = parse(bg) ?? [0, 0, 0];
  return contrastRatio([255, 255, 255], rgb) >= contrastRatio([15, 23, 42], rgb) ? WHITE : INK;
}

/** `colour` darkened just enough to read as text on white (contrast 4.5+); unchanged when it already does. */
export function inkFrom(colour: string): string {
  let rgb = parse(colour) ?? [15, 23, 42];
  for (let i = 0; i < 12 && contrastRatio(rgb, [255, 255, 255]) < 4.5; i++) rgb = mixColours(toHex(rgb), "#000000", 0.15);
  return toHex(rgb);
}

/** `colour` darkened just enough to hold white text (contrast 4.5+); unchanged when it already does. */
export function frameFrom(colour: string): string {
  let rgb = parse(colour) ?? [6, 5, 78];
  for (let i = 0; i < 12 && contrastRatio(rgb, [255, 255, 255]) < 4.5; i++) rgb = mixColours(toHex(rgb), "#000000", 0.15);
  return toHex(rgb);
}

export type BrandInput = { primaryColor?: string; secondaryColor?: string; tertiaryColor?: string; accentColor?: string };

export function portalPalette(input: BrandInput | null | undefined): Record<string, string> {
  const primary = clean(input?.primaryColor, FALLBACK.primary);
  const secondary = clean(input?.secondaryColor, FALLBACK.secondary);
  const tertiary = clean(input?.tertiaryColor, secondary);
  const accent = clean(input?.accentColor, FALLBACK.accent);
  return {
    "--brand-primary": primary,
    "--brand-secondary": secondary,
    "--brand-tertiary": tertiary,
    "--brand-accent": accent,
    /** The dark base of the portal frame: the primary colour, darkened if it is too light for white text. */
    "--brand-frame": frameFrom(primary),
    /** Text on the primary / secondary / accent colours. */
    "--brand-on-primary": textOn(primary),
    "--brand-on-secondary": textOn(secondary),
    "--brand-on-accent": textOn(accent),
    /** Headings and links on white pages, in the brand's own colour where it is dark enough. */
    "--brand-ink": inkFrom(primary),
  };
}

/** Text colour for a bar that fades through several colours: white unless the colours are, on average, light. */
export function textOnBlend(colours: string[]): string {
  const rgbs = colours.map((c) => parse(c)).filter((c): c is Rgb => !!c);
  if (!rgbs.length) return WHITE;
  const mean = [0, 1, 2].map((i) => Math.round(rgbs.reduce((a, c) => a + c[i], 0) / rgbs.length)) as Rgb;
  return textOn(toHex(mean));
}
