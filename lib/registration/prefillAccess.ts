// lib/registration/prefillAccess.ts
// Who may receive a member's stored details when they type that member's email into the public
// registration form: only the signed-in owner of the record (matched by member id, else by email).

interface SessionLike { memberId?: string | null; email?: string | null }
interface MemberLike { memberId?: string; contact?: { primaryEmail?: string | null } }

const norm = (v?: string | null) => (v ?? "").trim().toLowerCase();

export function canPrefillFromMember(session: SessionLike | null | undefined, member: MemberLike): boolean {
  if (!session) return false;
  if (session.memberId && member.memberId && session.memberId === member.memberId) return true;
  const a = norm(session.email);
  const b = norm(member.contact?.primaryEmail);
  return !!a && a === b;
}
