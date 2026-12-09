// lib/brand/associationColours.ts
// Starting colours for the national and state bodies and the other regional associations, so each public portal
// looks like itself. Each can be changed afterwards in Admin → Association → Branding.

export type BrandColours = { primaryColor: string; secondaryColor: string; tertiaryColor: string; accentColor: string };

export const ASSOCIATION_COLOURS: Record<string, BrandColours & { label: string }> = {
  // Hockey Australia: green and gold
  ha: { label: "Hockey Australia (green and gold)", primaryColor: "#006a35", secondaryColor: "#00843d", tertiaryColor: "#ffffff", accentColor: "#ffc72c" },
  // Hockey Queensland: maroon, gold and white
  hq: { label: "Hockey Queensland (maroon, gold and white)", primaryColor: "#6b1230", secondaryColor: "#8c1d40", tertiaryColor: "#ffffff", accentColor: "#ffc72c" },
  // Rockhampton: red, black and white, with gold highlights
  rha: { label: "Rockhampton Hockey Association (red, black and white)", primaryColor: "#b3122a", secondaryColor: "#111111", tertiaryColor: "#ffffff", accentColor: "#ffc72c" },
  // Gold Coast: black and gold
  gha: { label: "Gold Coast Hockey Association (black and gold)", primaryColor: "#111111", secondaryColor: "#2b2b2b", tertiaryColor: "#ffc72c", accentColor: "#ffc72c" },
};
