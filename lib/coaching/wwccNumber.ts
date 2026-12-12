// lib/coaching/wwccNumber.ts
// Working with Children Check card numbers on team staff: encrypted in the database (when FIELD_ENCRYPTION_KEY is
// set) and never sent to a browser in full. Admin screens get "•••• 1234" and a flag that a number is on file.

import { maskTail, openField, sealField } from "@/lib/security/fieldCrypto";

const PURPOSE = "wwcc-card";
type Doc = Record<string, unknown>;

export const sealWwcc = (plain: unknown): string | undefined => {
  const s = typeof plain === "string" ? plain.trim() : "";
  return s ? sealField(s, PURPOSE) : undefined;
};

export const revealWwcc = (stored: unknown): string | null => openField(stored, PURPOSE);

/** Replaces each staff member's stored number with a masked version, in place. Safe to call on any roster document. */
export function maskRosterStaff(roster: unknown): void {
  const teams = (roster as { teams?: unknown })?.teams;
  if (!Array.isArray(teams)) return;
  for (const t of teams) {
    const staff = (t as { staff?: unknown })?.staff;
    if (!Array.isArray(staff)) continue;
    for (const s of staff as Doc[]) {
      if (!s || typeof s !== "object" || !("wwccCardNumber" in s)) continue;
      const plain = revealWwcc(s.wwccCardNumber);
      delete s.wwccCardNumber;
      if (plain) { s.wwccCardNumberSet = true; s.wwccCardNumberMasked = maskTail(plain); }
    }
  }
}

/**
 * For a roster saved back from a screen: staff come back without their number (the screen never had it), so keep the
 * stored one, matched by staff id. A number the screen does send is sealed.
 */
export function keepWwccNumbers(oldTeams: unknown, newTeams: unknown): void {
  if (!Array.isArray(newTeams)) return;
  const stored = new Map<string, unknown>();
  for (const t of Array.isArray(oldTeams) ? oldTeams : []) for (const s of ((t as { staff?: Doc[] })?.staff ?? [])) if (s?.id && s.wwccCardNumber) stored.set(String(s.id), s.wwccCardNumber);
  for (const t of newTeams) {
    const staff = (t as { staff?: unknown })?.staff;
    if (!Array.isArray(staff)) continue;
    for (const s of staff as Doc[]) {
      if (!s || typeof s !== "object") continue;
      delete s.wwccCardNumberSet; delete s.wwccCardNumberMasked;
      if (s.wwccCardNumber) s.wwccCardNumber = sealWwcc(s.wwccCardNumber);
      else if (s.id && stored.has(String(s.id))) s.wwccCardNumber = stored.get(String(s.id));
    }
  }
}
