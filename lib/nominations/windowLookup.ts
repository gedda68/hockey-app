// lib/nominations/windowLookup.ts
// Finds the nomination window a rep-team nomination must go through.

import type { NominationWindow } from "@/types/nominations";
import { isWindowOpen } from "@/types/nominations";

export interface ClubLike {
  id?: string;
  clubId?: string;
  slug?: string;
  parentAssociationId?: string;
}

/** True when the window belongs to the club itself or to the association the club sits under. */
export function windowCoversClub(win: Pick<NominationWindow, "scopeType" | "scopeId">, club: ClubLike): boolean {
  if (win.scopeType === "club") return [club.id, club.clubId, club.slug].filter(Boolean).includes(win.scopeId);
  if (win.scopeType === "association") return !!club.parentAssociationId && win.scopeId === club.parentAssociationId;
  return false;
}

export type WindowChoice =
  | { ok: true; window: NominationWindow }
  | { ok: false; reason: "none" | "closed"; message: string };

/**
 * Picks the open rep-team window for this club, season and age group. `candidates` are every window for
 * that season and age group (any status); the function decides which one applies.
 */
export function pickNominationWindow(candidates: NominationWindow[], club: ClubLike, ageGroup: string, season: string): WindowChoice {
  const mine = candidates.filter((w) => w.category === "rep-team" && windowCoversClub(w, club));
  if (mine.length === 0) {
    return { ok: false, reason: "none", message: `There is no nomination window for ${ageGroup} in ${season}. Ask your association to set one up.` };
  }
  const open = mine.find((w) => isWindowOpen(w));
  if (!open) {
    return { ok: false, reason: "closed", message: `Nominations for ${ageGroup} in ${season} are not open right now.` };
  }
  return { ok: true, window: open };
}
