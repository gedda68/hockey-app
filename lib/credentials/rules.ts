// lib/credentials/rules.ts
// Credentials register: coach accreditation, umpire levels and safety requirements, each with a level (where there
// is a ladder), dates, private evidence and verification by the right office. Pure: no database.

export const KINDS = ["coach", "umpire", "technical", "safety"] as const;
export type Kind = (typeof KINDS)[number];

export interface Level { key: string; label: string; rank: number }
export type Ladder = Level[];

/** Starting ladders; an association can replace them (credential_ladders). Higher rank = higher level. */
export const DEFAULT_LADDER: Ladder = [
  { key: "club", label: "Club", rank: 1 },
  { key: "level-1", label: "Level 1", rank: 2 },
  { key: "level-2", label: "Level 2", rank: 3 },
  { key: "level-3", label: "Level 3", rank: 4 },
  { key: "national", label: "National", rank: 5 },
];

export const SAFETY_SCHEMES = [
  { key: "first-aid", label: "First aid", evidenceRequired: true },
  { key: "concussion", label: "Concussion training", evidenceRequired: true },
  { key: "child-safety", label: "Child-safety induction", evidenceRequired: true },
  { key: "code-of-conduct", label: "Code of conduct sign-off", evidenceRequired: false },
] as const;

export const KIND_LABEL: Record<Kind, string> = { coach: "Coach accreditation", umpire: "Umpire level", technical: "Technical official level", safety: "Safety requirement" };

/** Roles that verify each kind, within the association that owns the ladder. */
export const VERIFIER_ROLES: Record<Kind, readonly string[]> = {
  coach: ["super-admin", "association-admin", "assoc-coach"],
  umpire: ["super-admin", "association-admin", "assoc-competition"],
  technical: ["super-admin", "association-admin", "assoc-competition"],
  safety: ["super-admin", "association-admin", "assoc-coach", "assoc-registrar"],
};

export const EXPIRY_REMINDER_DAYS = [90, 30, 7] as const;
export const RETENTION_MONTHS = 12;

/** How the level is claimed: a certificate from the scheme, or recognition of experience (years officiating, or an overseas accreditation). */
export const BASES = ["accreditation", "experience", "overseas"] as const;
export type Basis = (typeof BASES)[number];
export const BASIS_LABEL: Record<Basis, string> = { accreditation: "Accreditation certificate", experience: "Recognised experience", overseas: "Overseas accreditation" };
export const MIN_BASIS_STATEMENT = 20;

export interface LodgeInput { kind?: string; levelKey?: string; scheme?: string; issuedOn?: string; expiresOn?: string; evidenceCount: number; basis?: string; statement?: string; origin?: string }

export function levelOf(ladder: Ladder, key: string | undefined): Level | undefined { return ladder.find((l) => l.key === key); }

export function validateLodge(i: LodgeInput, ladder: Ladder = DEFAULT_LADDER): string[] {
  const p: string[] = [];
  if (!KINDS.includes(i.kind as Kind)) return ["Choose what kind of credential this is"];
  let evidenceRequired = true;
  if (i.kind === "safety") {
    const s = SAFETY_SCHEMES.find((x) => x.key === i.scheme);
    if (!s) p.push("Choose the safety requirement");
    else evidenceRequired = s.evidenceRequired;
  } else if (!levelOf(ladder, i.levelKey)) p.push("Choose a level from the association's ladder");
  const issued = i.issuedOn ? Date.parse(i.issuedOn) : NaN;
  if (!Number.isFinite(issued)) p.push("Give the date it was issued");
  if (i.expiresOn) {
    const e = Date.parse(i.expiresOn);
    if (!Number.isFinite(e)) p.push("The expiry date isn't a date");
    else if (Number.isFinite(issued) && e <= issued) p.push("The expiry date must be after the issue date");
  }
  if (evidenceRequired && i.evidenceCount < 1) p.push("Attach the certificate or proof (image or PDF)");

  // Recognition of experience or an overseas accreditation: the level is claimed on the strength of a written case and proof.
  const basis = (i.basis ?? "accreditation") as Basis;
  if (!BASES.includes(basis)) p.push("Unknown basis for the level");
  else if (basis !== "accreditation") {
    if (i.kind === "safety") p.push("Safety requirements need the certificate; experience can't replace them");
    if ((i.statement ?? "").trim().length < MIN_BASIS_STATEMENT) p.push("Describe the experience: years, competitions, level and who can confirm it");
    if (basis === "overseas" && !(i.origin ?? "").trim()) p.push("Say which country and body issued the overseas accreditation");
    if (i.evidenceCount < 1) p.push("Attach proof of the experience or overseas accreditation (image or PDF)");
  }
  return p;
}

export type Stored = "pending" | "verified" | "rejected" | "withdrawn";
export type Effective = Stored | "expiring" | "expired";

export interface CredentialLike { status: Stored; expiresOn?: string | null; kind: Kind; levelKey?: string; scheme?: string; levelRank?: number }

export function effectiveStatus(c: Pick<CredentialLike, "status" | "expiresOn">, now: Date): Effective {
  if (c.status !== "verified") return c.status;
  if (!c.expiresOn) return "verified";
  const days = Math.ceil((Date.parse(c.expiresOn) - now.getTime()) / 86_400_000);
  if (days < 0) return "expired";
  return days <= EXPIRY_REMINDER_DAYS[0] ? "expiring" : "verified";
}

/** A credential counts today only while verified and in date. */
export const isCurrent = (c: Pick<CredentialLike, "status" | "expiresOn">, now: Date) => ["verified", "expiring"].includes(effectiveStatus(c, now));

/** Highest rank held today for a kind (0 = none). */
export function highestRank(creds: CredentialLike[], kind: Kind, now: Date): number {
  return creds.filter((c) => c.kind === kind && isCurrent(c, now)).reduce((m, c) => Math.max(m, c.levelRank ?? 0), 0);
}

export function meetsLevel(creds: CredentialLike[], kind: Kind, minRank: number, now: Date): boolean {
  return minRank <= 0 || highestRank(creds, kind, now) >= minRank;
}

export function holdsSafety(creds: CredentialLike[], scheme: string, now: Date): boolean {
  return creds.some((c) => c.kind === "safety" && c.scheme === scheme && isCurrent(c, now));
}

export function retainUntil(from: Date): string {
  const d = new Date(from);
  d.setMonth(d.getMonth() + RETENTION_MONTHS);
  return d.toISOString();
}

export type VerifyAction = "verify" | "reject" | "withdraw";

export function transition(status: Stored, action: VerifyAction, o: { isOwner: boolean; isVerifier: boolean; reason?: string; basis?: string }): { ok: true; status: Stored } | { ok: false; error: string } {
  if (action === "withdraw") {
    if (!o.isOwner) return { ok: false, error: "Only the person who lodged it can withdraw it" };
    return status === "pending" ? { ok: true, status: "withdrawn" } : { ok: false, error: "Only a pending credential can be withdrawn" };
  }
  if (!o.isVerifier || o.isOwner) return { ok: false, error: "You can't verify this credential" };
  if (status !== "pending") return { ok: false, error: "This credential has already been decided" };
  if (action === "reject" && !(o.reason ?? "").trim()) return { ok: false, error: "A reason is required to reject" };
  // Recognising experience is a judgement: the verifier records what they relied on.
  if (action === "verify" && o.basis && o.basis !== "accreditation" && (o.reason ?? "").trim().length < 10) return { ok: false, error: "Record the basis for recognising this experience (what you relied on)" };
  return { ok: true, status: action === "verify" ? "verified" : "rejected" };
}

/** Expiry reminder for one verified credential: the tightest threshold crossed, or null. */
export function reminderFor(c: { credentialId: string; expiresOn?: string | null; label: string }, now: Date): { key: string; title: string; message: string; daysLeft: number } | null {
  if (!c.expiresOn) return null;
  const daysLeft = Math.ceil((Date.parse(c.expiresOn) - now.getTime()) / 86_400_000);
  if (daysLeft < 0) return { key: `${c.credentialId}:expired`, title: `${c.label} has expired`, message: `Upload a renewed certificate to keep eligible for appointments.`, daysLeft };
  const threshold = [...EXPIRY_REMINDER_DAYS].reverse().find((d) => daysLeft <= d);
  if (!threshold) return null;
  return { key: `${c.credentialId}:${threshold}`, title: `${c.label} expires in ${daysLeft} day${daysLeft === 1 ? "" : "s"}`, message: "Renew it and upload the new certificate.", daysLeft };
}
