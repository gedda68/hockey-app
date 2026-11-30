// lib/members/protection.ts
// Safety protection. A member (or a guardian for a child) can protect their identity details because of a court order,
// a safety fear or similar. While protected, other members and the public don't see their photo or date of birth, and
// their contact details are treated as private. They, their guardian, their club registrar and their association registrar
// still see the real details, because those people need them to register, insure and manage the member.
//
//   member.protection = { status: "active" | "off_requested", since, reviewed?: { by, at }, reasonKept: <reviewers only>, offRequest? }
//   member.privacy.protected = true   (the switch every redaction reads)
//
// Switching ON takes effect at once, then a reviewer confirms. Switching OFF needs a reviewer other than the member,
// so someone controlling the member can't quietly undo it. The reason stays with reviewers.
// Pure: no database.

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export const isProtected = (m: Doc | null | undefined): boolean => m?.privacy?.protected === true;

export interface ProtectionViewer { role?: string | null; memberId?: string | null; clubId?: string | null; clubSlug?: string | null; associationId?: string | null }

/** Club and association roles that manage teams, and so still see a protected member's real details. */
export const CLUB_TEAM_ROLES = ["registrar", "club-admin", "club-committee", "coach", "manager", "team-selector"];
export const ASSOC_TEAM_ROLES = ["assoc-registrar", "association-admin", "assoc-committee", "assoc-coach", "assoc-selector", "assoc-competition"];

/** Who still sees the real details of a protected member. */
export function canSeeProtected(m: Doc, v?: ProtectionViewer | null): boolean {
  if (!v) return false;
  const id = v.memberId ? String(v.memberId) : "";
  if (id && (id === String(m.memberId) || (m._id != null && id === String(m._id)))) return true;
  if (v.role === "super-admin") return true;
  const club = String(m.membership?.clubId ?? m.clubId ?? "");
  if (v.role && CLUB_TEAM_ROLES.includes(v.role)) return !!club && [v.clubId, v.clubSlug].filter(Boolean).map(String).includes(club);
  if (v.role && ASSOC_TEAM_ROLES.includes(v.role)) {
    const assoc = String(m.membership?.associationId ?? m.associationId ?? "");
    return !assoc || String(v.associationId ?? "") === assoc;
  }
  return false;
}

const PHOTO_KEYS = ["photoUrl", "photo", "avatar", "profilePhoto"];
const DOB_KEYS = ["dateOfBirth", "dob", "birthDate"];

/** The member as someone not entitled to the real details sees them: no photo, no date of birth, contact blanked. */
export function redactProtected<T extends Doc>(m: T, v?: ProtectionViewer | null): T {
  if (!m || !isProtected(m) || canSeeProtected(m, v)) return m;
  const out: Doc = { ...m };
  if (out.personalInfo) {
    const pi = { ...out.personalInfo };
    for (const k of [...PHOTO_KEYS, ...DOB_KEYS]) if (k in pi) pi[k] = null;
    out.personalInfo = pi;
  }
  for (const k of [...PHOTO_KEYS, ...DOB_KEYS, "email", "phone", "mobile"]) if (k in out) out[k] = typeof out[k] === "string" ? "" : null;
  if (out.contact) {
    const c = { ...out.contact };
    for (const k of ["email", "primaryEmail", "phone", "primaryPhone", "mobile", "homePhone", "workPhone", "alternateEmail"]) if (k in c) c[k] = "";
    out.contact = c;
  }
  if (out.address) out.address = { street: "", suburb: "", state: "", postcode: "", country: "" };
  delete out.protection; // the reason and review notes are for reviewers
  out.protectedProfile = true;
  return out as T;
}

export type Action = "enable" | "request_off" | "confirm" | "approve_off" | "decline_off";
export const MIN_NOTE = 10;

export interface Protection { status: "active" | "off_requested"; since: string; reasonKept?: string; requestedBy?: string; reviewed?: { by: string; at: string }; offRequest?: { note: string; by: string; at: string } }

/** What may happen next, and whether this person may do it. */
export function transition(p: Protection | null | undefined, action: Action, o: { isSubject: boolean; isReviewer: boolean; note?: string }): { ok: true } | { ok: false; error: string } {
  const note = (o.note ?? "").trim();
  switch (action) {
    case "enable":
      if (p) return { ok: false, error: "Protection is already on" };
      if (!o.isSubject) return { ok: false, error: "Only the member or their guardian can switch protection on" };
      if (note.length < MIN_NOTE) return { ok: false, error: "Add a short reason. Only the privacy reviewers will see it." };
      return { ok: true };
    case "request_off":
      if (!p || p.status !== "active") return { ok: false, error: "Protection isn't on, or a request is already waiting" };
      if (!o.isSubject) return { ok: false, error: "Only the member or their guardian can ask to switch it off" };
      if (note.length < MIN_NOTE) return { ok: false, error: "Say why you want it switched off" };
      return { ok: true };
    case "confirm":
      if (!p || p.reviewed) return { ok: false, error: "There's nothing to confirm" };
      if (!o.isReviewer || o.isSubject) return { ok: false, error: "A reviewer other than the member confirms it" };
      return { ok: true };
    case "approve_off":
    case "decline_off":
      if (!p || p.status !== "off_requested") return { ok: false, error: "No request to switch protection off is waiting" };
      if (!o.isReviewer || o.isSubject) return { ok: false, error: "A reviewer other than the member decides" };
      if (note.length < MIN_NOTE) return { ok: false, error: "Record why, so the decision can be reviewed" };
      return { ok: true };
  }
}
