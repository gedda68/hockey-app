// lib/brand/themeCheck.ts
// Plain-language warnings about a set of brand colours, with what the site will do about each. Pure.
// The site already darkens a light primary colour so white text stays readable (portalPalette); this tells the
// person up front, so a pale colour doesn't surprise them.

import { contrastRatio } from "@/lib/ui/readableText";
import { portalPalette, type BrandInput } from "@/lib/brand/portalPalette";

export const MIN_TEXT_CONTRAST = 4.5; // WCAG AA for normal text

type Rgb = [number, number, number];
export function rgbOf(hex: unknown): Rgb | null {
  if (typeof hex !== "string") return null;
  const c = hex.trim().replace(/^#/, "");
  const full = c.length === 3 ? c.split("").map((x) => x + x).join("") : c;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return null;
  return [parseInt(full.slice(0, 2), 16), parseInt(full.slice(2, 4), 16), parseInt(full.slice(4, 6), 16)];
}

export const ratioOnWhite = (hex: string): number | null => { const c = rgbOf(hex); return c ? contrastRatio(c, [255, 255, 255]) : null; };

export interface ThemeWarning { colour: "primary" | "secondary" | "accent"; level: "warn" | "info"; message: string }

export function themeWarnings(input: BrandInput): ThemeWarning[] {
  const out: ThemeWarning[] = [];
  const pal = portalPalette(input);
  const names: [keyof BrandInput, ThemeWarning["colour"], string][] = [["primaryColor", "primary", "primary"], ["secondaryColor", "secondary", "secondary"], ["accentColor", "accent", "accent"]];
  for (const [key, colour, label] of names) {
    const v = input[key];
    if (v && !rgbOf(v)) out.push({ colour, level: "warn", message: `The ${label} colour isn’t a valid colour code, so the standard colour is used instead.` });
  }
  const p = rgbOf(input.primaryColor);
  if (p) {
    const r = contrastRatio(p, [255, 255, 255]);
    if (r < MIN_TEXT_CONTRAST) out.push({ colour: "primary", level: "warn", message: `Your primary colour is light (white text on it scores ${r.toFixed(1)}, and ${MIN_TEXT_CONTRAST} is the minimum for easy reading). Headers and links will use a darker shade, ${pal["--brand-frame"]}, so they stay readable.` });
  }
  const s = rgbOf(input.secondaryColor);
  if (s && contrastRatio(s, [255, 255, 255]) < 3 && contrastRatio(s, [15, 23, 42]) < 3) out.push({ colour: "secondary", level: "warn", message: "Your secondary colour is hard to read against both white and dark text. Try a lighter or darker shade." });
  const a = rgbOf(input.accentColor);
  if (a && contrastRatio(a, [255, 255, 255]) < 3) out.push({ colour: "accent", level: "info", message: `Your accent colour is light, so text on it will be dark (${pal["--brand-on-accent"]}). Don’t use it for text on a white page.` });
  return out;
}
