// lib/privacy/consent.ts
// Consent for children's information, given by a parent or guardian and recorded per purpose, with who gave it,
// how, and when it was withdrawn.
//
// Age: the OAIC presumes someone under 15 can't consent for themselves, so a parent or guardian does. The UK
// age of digital consent is 13, and EU countries set 13 to 16 (16 unless their law says lower). Where we don't
// know the country we use 16, the strictest. Pure: no database. This is a technical design, not legal advice.

export const PURPOSES = ["membership", "photos_media", "health_info", "marketing", "results_publication"] as const;
export type Purpose = (typeof PURPOSES)[number];

export const PURPOSE_LABEL: Record<Purpose, string> = {
  membership: "Joining and playing: registration, teams and fixtures",
  photos_media: "Photos and video of them at matches and events",
  health_info: "Health and medical information, for their safety",
  marketing: "Newsletters and offers",
  results_publication: "Their name in published results and team lists",
};

/** Purposes needed to run the membership; the others are optional and can be refused without losing membership. */
export const NECESSARY: readonly Purpose[] = ["membership"];

const AGE_BY_COUNTRY: Record<string, number> = { AU: 15, NZ: 16, UK: 13, GB: 13 };
const EU = new Set(["AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IE", "IT", "LV", "LT", "LU", "MT", "NL", "PL", "PT", "RO", "SK", "SI", "ES", "SE"]);

/** The age below which a parent or guardian consents, from the member's country (code or name). */
export function consentAge(country?: string | null): number {
  const raw = String(country ?? "").trim().toUpperCase();
  const code = raw === "AUSTRALIA" || raw === "" ? "AU" : raw === "NEW ZEALAND" ? "NZ" : raw === "UNITED KINGDOM" || raw === "ENGLAND" || raw === "SCOTLAND" || raw === "WALES" ? "UK" : raw;
  if (AGE_BY_COUNTRY[code] !== undefined) return AGE_BY_COUNTRY[code];
  if (EU.has(code)) return 16;
  return 16;
}

export function ageOn(dateOfBirth: string | undefined | null, on = new Date()): number | null {
  const t = dateOfBirth ? Date.parse(dateOfBirth) : NaN;
  if (!Number.isFinite(t)) return null;
  const d = new Date(t);
  let age = on.getUTCFullYear() - d.getUTCFullYear();
  if (on.getUTCMonth() < d.getUTCMonth() || (on.getUTCMonth() === d.getUTCMonth() && on.getUTCDate() < d.getUTCDate())) age--;
  return age;
}

/** True when a parent or guardian must consent for this person. An unknown birth date is treated as an adult. */
export function needsGuardianConsent(dateOfBirth: string | undefined | null, country?: string | null, on = new Date()): boolean {
  const age = ageOn(dateOfBirth, on);
  return age !== null && age < consentAge(country);
}

export interface Consent {
  consentId: string; memberId: string; guardianMemberId: string; guardianName?: string; relationship: string;
  purposes: Purpose[]; grantedAt: string; method: "portal" | "paper_form" | "in_person"; recordedBy: string; note?: string;
  withdrawnAt?: string; withdrawnBy?: string; withdrawnPurposes?: Purpose[]; version: number;
}

export const POLICY_VERSION = 1;
export const METHODS = ["portal", "paper_form", "in_person"] as const;
export const GUARDIAN_RELATIONS = ["parent", "guardian", "carer"] as const;

export interface GrantInput { purposes?: unknown; method?: string; relationship?: string; note?: string }
export function validateGrant(i: GrantInput, c: { childId: string; guardianId: string }): string[] {
  const p: string[] = [];
  if (!c.guardianId || c.guardianId === c.childId) p.push("A child can't give consent as their own guardian");
  const purposes = Array.isArray(i.purposes) ? i.purposes.map(String) : [];
  if (!purposes.length) p.push("Choose what is being agreed to");
  if (purposes.some((x) => !(PURPOSES as readonly string[]).includes(x))) p.push("Unknown purpose");
  if (!(METHODS as readonly string[]).includes(String(i.method ?? "portal"))) p.push("Unknown way consent was given");
  if (!(GUARDIAN_RELATIONS as readonly string[]).includes(String(i.relationship ?? "parent"))) p.push("Say whether you are a parent, guardian or carer");
  if (i.method && i.method !== "portal" && (i.note ?? "").trim().length < 10) p.push("Note where the paper form or conversation is recorded");
  return p;
}

/** Purposes currently agreed to: the latest unwithdrawn grants, minus anything withdrawn since. */
export function activePurposes(consents: Pick<Consent, "purposes" | "grantedAt" | "withdrawnAt" | "withdrawnPurposes">[]): Set<Purpose> {
  const out = new Set<Purpose>();
  const sorted = [...consents].sort((a, b) => a.grantedAt.localeCompare(b.grantedAt));
  for (const c of sorted) {
    if (c.withdrawnAt && !c.withdrawnPurposes?.length) { for (const p of c.purposes) out.delete(p); continue; }
    for (const p of c.purposes) out.add(p);
    for (const p of c.withdrawnPurposes ?? []) out.delete(p);
  }
  return out;
}

/** May this purpose go ahead for this person? Adults decide for themselves; children need a guardian's consent. */
export function mayUse(purpose: Purpose, child: boolean, consents: Parameters<typeof activePurposes>[0]): boolean {
  if (!child) return true;
  return activePurposes(consents).has(purpose);
}

/** Withdrawing: some purposes (or all). The guardian, or an administrator on their behalf with a note. */
export function withdraw(c: Consent, purposes: Purpose[] | undefined, by: string, now = new Date()): Consent {
  const all = !purposes?.length;
  return { ...c, ...(all ? { withdrawnAt: now.toISOString(), withdrawnBy: by } : { withdrawnPurposes: [...new Set([...(c.withdrawnPurposes ?? []), ...purposes!])] , withdrawnBy: by }) };
}
