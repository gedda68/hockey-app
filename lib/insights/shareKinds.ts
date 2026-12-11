// lib/insights/shareKinds.ts — which reports may be shared by link. Plain data, safe to import from browser code.
/** Only reports of totals and rankings of clubs can leave the organisation; anything that can list people stays inside. */
export const SHAREABLE: readonly string[] = ["counts", "targets", "forecast", "channels", "catchment", "competition", "league", "matchstats", "sitestats", "trends", "reach", "money", "assocmoney", "cash"];
export const isShareableKind = (k: string) => SHAREABLE.includes(k);
