// lib/insights/audience.ts — which roles may open each report. Everyone with report access sees the open reports;
// the sensitive ones go only to the roles listed here, plus the organisation's administrators and committee.
import type { Kind } from "@/lib/insights/server";

/** Always allowed (when they hold report access): the people who run the organisation. */
export const ADMIN_ROLES: readonly string[] = ["super-admin", "association-admin", "club-admin", "assoc-committee", "club-committee"];

export const ROLE_LABEL: Record<string, string> = {
  "super-admin": "System administrator", "association-admin": "Association administrator", "club-admin": "Club administrator",
  "assoc-committee": "Association committee", "club-committee": "Club committee", "assoc-registrar": "Association registrar", registrar: "Club registrar",
  "assoc-selector": "Association selector", "team-selector": "Team selector", "assoc-competition": "Competition officer", "assoc-coach": "Association coach",
  coach: "Coach", manager: "Team manager", "media-marketing": "Media and marketing", umpire: "Umpire", "technical-official": "Technical official", volunteer: "Volunteer",
};

/** Reports with a limited audience: the extra roles (beyond administrators and committee) who may open each. A report not listed is open to all report holders. */
export const DEFAULT_AUDIENCE: Partial<Record<Kind, readonly string[]>> = {
  safety: [],
  privacyclock: ["registrar", "assoc-registrar"],
  fairness: ["assoc-selector", "team-selector"],
  leaving: ["registrar", "assoc-registrar"],
  families: ["registrar", "assoc-registrar"],
  catchment: ["registrar", "assoc-registrar"],
  engagement: ["registrar", "assoc-registrar", "coach", "manager"],
  counts: ["registrar", "assoc-registrar", "assoc-competition"],
  targets: ["registrar", "assoc-registrar"],
  forecast: ["registrar", "assoc-registrar", "assoc-competition", "assoc-coach"],
  officials: ["assoc-competition"],
  officiating: ["assoc-competition"],
  competition: ["assoc-competition", "assoc-selector"],
  league: ["assoc-competition", "assoc-coach", "assoc-selector"],
  matchstats: ["assoc-competition", "assoc-coach", "assoc-selector"],
  trends: ["assoc-competition", "assoc-coach", "assoc-selector"],
  sitestats: ["media-marketing"],
  reach: ["media-marketing", "registrar", "assoc-registrar"],
  channels: ["media-marketing", "registrar", "assoc-registrar"],
  checkouts: ["registrar", "assoc-registrar"],
  volunteers: ["registrar", "assoc-registrar", "manager"],
  squads: ["coach", "manager", "assoc-coach", "assoc-selector", "team-selector", "registrar", "assoc-registrar"],
  playerload: ["coach", "manager", "assoc-coach", "assoc-selector", "team-selector"],
  mostgames: ["coach", "manager", "assoc-coach", "assoc-selector", "team-selector", "assoc-competition"],
};

export type AudienceOverrides = Partial<Record<string, string[]>>;

/** The roles that may open this report: administrators plus the listed ones; null means every holder of report access. */
export function audienceOf(kind: Kind, overrides: AudienceOverrides = {}): string[] | null {
  const own = overrides[kind] ?? DEFAULT_AUDIENCE[kind];
  return own ? [...ADMIN_ROLES, ...own.filter((r) => !ADMIN_ROLES.includes(r))] : null;
}

/** Whether somebody holding these roles may open the report. Holders of no role information are treated as administrators of the level they were let in at (the permission check already ran). */
export function roleMayOpen(kind: Kind, roles: readonly string[], overrides: AudienceOverrides = {}): boolean {
  const aud = audienceOf(kind, overrides);
  if (!aud) return true;
  if (roles.length === 0) return true;
  return roles.some((r) => aud.includes(r));
}

/** Plain-words line for the page: who can open this report. */
export function whoCanSee(kind: Kind, finance: boolean, overrides: AudienceOverrides = {}): string {
  const aud = audienceOf(kind, overrides);
  const base = finance ? "People with finance access" : "People with report access";
  if (!aud) return `${base} in this organisation.`;
  const extra = aud.filter((r) => !ADMIN_ROLES.includes(r)).map((r) => ROLE_LABEL[r] ?? r);
  return `${base} who are administrators, committee members${extra.length ? `, or hold one of: ${extra.join(", ")}` : ""}.`;
}
