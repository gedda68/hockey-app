// lib/nominations/decisionScope.ts
// Who may decide (accept / reject / reopen / squad-edit) a nomination.
//
// A nomination belongs to the organisation that owns its window: an association for rep-team and
// association-position windows, a club for club windows. Only people holding a role in THAT
// organisation may decide it, whatever their role name. Nobody decides their own nomination.

import { NextResponse } from "next/server";
import { assertScopeMatch, type SessionLike } from "@/lib/auth/scopeGuard";

/** Roles that may take decisions at all; scope then limits which nominations. */
export const DECIDER_ROLES = [
  "super-admin", "association-admin", "assoc-registrar", "assoc-selector",
  "club-admin", "registrar",
] as const;

export type DecisionScope = { type: "association" | "club"; id: string };

interface NomLike { clubId?: string; nomineeId?: string; memberId?: string }
interface WindowLike { scopeType?: string; scopeId?: string }

/** The organisation that owns the nomination: its window's scope, else the nominating club. */
export function decisionScope(nom: NomLike, win: WindowLike | null): DecisionScope | null {
  if (win?.scopeId && (win.scopeType === "association" || win.scopeType === "club")) {
    return { type: win.scopeType, id: win.scopeId };
  }
  if (nom.clubId) return { type: "club", id: nom.clubId };
  return null;
}

export function isOwnNomination(session: { userId: string; memberId?: string | null }, nom: NomLike): boolean {
  const ids = [nom.nomineeId, nom.memberId].filter(Boolean);
  return ids.includes(session.userId) || (!!session.memberId && ids.includes(session.memberId));
}

/** Returns a 403/400 response when the session may not decide this nomination, else null. */
export async function guardNominationDecision(
  session: SessionLike & { userId: string },
  nom: NomLike,
  win: WindowLike | null,
): Promise<NextResponse | null> {
  if (!(DECIDER_ROLES as readonly string[]).includes(session.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (session.role === "super-admin") return null;
  if (isOwnNomination(session, nom)) {
    return NextResponse.json({ error: "You can't decide your own nomination. Ask another selector or administrator." }, { status: 403 });
  }
  const scope = decisionScope(nom, win);
  if (!scope) return NextResponse.json({ error: "This nomination has no owning organisation, so it can't be decided here." }, { status: 409 });
  return assertScopeMatch(session, scope.type, scope.id);
}
