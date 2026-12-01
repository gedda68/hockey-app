// lib/nominations/scopeResolve.ts
// Which club or association a nomination window belongs to. People who run one organisation never type an id: it comes
// from their login. Only someone who can see several (a super admin) chooses, and the name is always looked up.

import type { Db } from "mongodb";

export interface ScopeInput { scopeType?: string; scopeId?: string; scopeName?: string }
export interface UserScope { clubId?: string | null; associationId?: string | null }
export type ScopeResult = { ok: true; scopeType: "club" | "association"; scopeId: string; scopeName: string } | { ok: false; error: string };

export async function resolveWindowScope(db: Db, user: UserScope, body: ScopeInput): Promise<ScopeResult> {
  let scopeType: "club" | "association" | undefined = body.scopeType === "club" || body.scopeType === "association" ? body.scopeType : undefined;
  let scopeId = String(body.scopeId ?? "").trim();
  if (!scopeId) {
    if (user.clubId && (!scopeType || scopeType === "club")) { scopeType = "club"; scopeId = user.clubId; }
    else if (user.associationId && (!scopeType || scopeType === "association")) { scopeType = "association"; scopeId = user.associationId; }
    else return { ok: false, error: "Choose the club or association this window is for" };
  }
  if (!scopeType) {
    if (user.clubId === scopeId) scopeType = "club";
    else if (user.associationId === scopeId) scopeType = "association";
    else return { ok: false, error: "Choose whether this is a club or an association window" };
  }
  let name = "";
  if (scopeType === "club") {
    const c = await db.collection("clubs").findOne({ $or: [{ id: scopeId }, { clubId: scopeId }, { slug: scopeId }] });
    name = String(c?.name ?? "");
  } else {
    const a = await db.collection("associations").findOne({ associationId: scopeId });
    name = String(a?.name ?? "");
  }
  return { ok: true, scopeType, scopeId, scopeName: name || String(body.scopeName ?? "").trim() || scopeId };
}
