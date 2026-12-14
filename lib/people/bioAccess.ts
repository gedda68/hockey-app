// lib/people/bioAccess.ts
// Who has a public bio page (everyone picked for a published rep team except protected members) and whose photo may show.
// A photo shows only when there is one AND permission: an adult has switched "show my photo" on; for a child, a parent or
// guardian has given photo consent. Otherwise initials are shown. Nothing private is ever part of a bio.
import type { Db } from "mongodb";
import { isProtected } from "@/lib/members/protection";
import { mayUse, needsGuardianConsent } from "@/lib/privacy/consent";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export interface BioAccess { bio: boolean; photo?: string }

const dobOf = (m: Doc) => { const d = m.personalInfo?.dateOfBirth; return d instanceof Date ? d.toISOString() : (d as string | undefined); };

/** Pure: may this member's photo be shown? */
export function photoMayShow(m: Doc, consents: Doc[]): string | undefined {
  const url = typeof m.personalInfo?.photoUrl === "string" ? m.personalInfo.photoUrl.trim() : "";
  if (!url) return undefined;
  const child = needsGuardianConsent(dobOf(m), m.personalInfo?.country ?? m.address?.country);
  const ok = child ? mayUse("photos_media", true, consents as never) : m.privacy?.photoPublic === true;
  return ok ? url : undefined;
}

export async function bioAccessFor(db: Db, memberIds: string[]): Promise<Map<string, BioAccess>> {
  const ids = [...new Set(memberIds.filter(Boolean))];
  const out = new Map<string, BioAccess>();
  if (!ids.length) return out;
  const members = (await db.collection("members").find({ memberId: { $in: ids } }, { projection: { memberId: 1, personalInfo: 1, address: 1, "privacy.protected": 1, "privacy.photoPublic": 1 } }).toArray()) as Doc[];
  const consents = (await db.collection("guardian_consents").find({ memberId: { $in: ids } }).limit(5000).toArray()) as Doc[];
  for (const m of members) {
    const id = String(m.memberId);
    if (isProtected(m)) { out.set(id, { bio: false }); continue; }
    out.set(id, { bio: true, photo: photoMayShow(m, consents.filter((c) => c.memberId === id)) });
  }
  return out;
}
