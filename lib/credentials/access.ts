// lib/credentials/access.ts — ladders and who may verify or see a credential.
import { NextResponse } from "next/server";
import type { Db } from "mongodb";
import type { SessionData } from "@/lib/auth/session";
import { assertScopeMatch } from "@/lib/auth/scopeGuard";
import { DEFAULT_LADDER, VERIFIER_ROLES, type Kind, type Ladder } from "@/lib/credentials/rules";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export async function loadLadder(db: Db, associationId: string, kind: Kind): Promise<Ladder> {
  const row = associationId ? await db.collection("credential_ladders").findOne({ associationId, kind }) : null;
  const levels = (row?.levels ?? []) as Ladder;
  return levels.length ? [...levels].sort((a, b) => a.rank - b.rank) : DEFAULT_LADDER;
}

export const isOwner = (s: SessionData, c: Doc) =>
  c.createdBy === s.userId || (!!s.memberId && c.memberId === s.memberId) || c.memberId === s.userId;

/** null when this person is the verifying office for the credential's association (and not its owner). */
export async function verifierGuard(s: SessionData, c: Doc): Promise<NextResponse | null> {
  if (isOwner(s, c)) return NextResponse.json({ error: "You can't verify your own credential" }, { status: 403 });
  if (!(VERIFIER_ROLES[c.kind as Kind] ?? []).includes(s.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  if (s.role === "super-admin") return null;
  return assertScopeMatch(s, "association", String(c.associationId ?? ""));
}
