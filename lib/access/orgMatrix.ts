// lib/access/orgMatrix.ts
// Each club and association can change its own roles and access: edit the codes a role has, add roles of its
// own (copying an existing role as a start) and retire roles it no longer uses. The standard list is the starting point.
// Stored as one document per organisation in `org_role_matrix`; only the differences are kept.

import type { Db } from "mongodb";
import { ROLE_DETAILS, ROLE_DETAIL_FIELDS } from "@/lib/access/roleDetails";
import { AREAS, CODE_RANK, rolesForOrg, setOrgRoles, slugifyRole, type AccessCode, type MatrixRole, type OrgType, type ScopeKind } from "@/lib/access/matrix";

export const ORG_MATRIX = "org_role_matrix";

export interface RoleEdit { access?: Record<string, AccessCode>; retired?: boolean; scope?: ScopeKind; level?: number; details?: Record<string, string> }
export interface CustomRole { key: string; category: string; name: string; level: number; scope: ScopeKind; blueCardRequired: boolean; access: Record<string, AccessCode>; retired?: boolean; details?: Record<string, string> }
export interface OrgMatrixDoc { orgType: OrgType; orgId: string; edits: Record<string, RoleEdit>; custom: CustomRole[]; updatedAt?: string }

const SCOPES: ScopeKind[] = ["public", "self", "selfChildren", "team", "ageGroup", "assignedMatches", "club", "ownClub", "repSquad", "association"];
const isCode = (c: unknown): c is AccessCode => typeof c === "string" && c in CODE_RANK;

/** Keep only valid area codes for this organisation type. */
export function cleanAccess(orgType: OrgType, v: unknown): Record<string, AccessCode> | undefined {
  if (!v || typeof v !== "object") return undefined;
  const out: Record<string, AccessCode> = {};
  for (const a of AREAS[orgType]) { const c = (v as Record<string, unknown>)[a.key]; if (isCode(c)) out[a.key] = c; }
  return out;
}

/** The roles an organisation actually has: standard list + its edits + its own roles. */
export function applyOrgMatrix(orgType: OrgType, doc: Pick<OrgMatrixDoc, "edits" | "custom"> | null | undefined): MatrixRole[] {
  const edits = doc?.edits ?? {};
  // Every standard role carries its written details; the roles the club changed carry the club's own wording too.
  const changed = rolesForOrg(orgType).filter((r) => edits[r.key] || ROLE_DETAILS[r.key]).map((r) => {
    const e = edits[r.key] ?? {};
    return {
      ...r,
      access: { ...r.access, ...(e.access ?? {}) },
      ...(e.scope ? { scope: e.scope } : {}),
      ...(typeof e.level === "number" ? { level: e.level } : {}),
      details: { ...(ROLE_DETAILS[r.key] ?? {}), ...(e.details ?? {}) },
      ...(e.retired ? { retired: true } : {}),
    };
  });
  const custom = (doc?.custom ?? []).map((c) => ({ ...c, orgType, custom: true as const, ...(c.retired ? { retired: true } : {}) }));
  return [...changed, ...custom];
}

const FRESH_MS = 20_000;
const loadedAt = new Map<string, number>();

/** Load an organisation's version of the roles (cached for a short while) so access decisions use it. */
export async function ensureOrgRoles(db: Db, orgType: OrgType, orgId: string, force = false): Promise<void> {
  const k = `${orgType}|${orgId}`;
  if (!force && Date.now() - (loadedAt.get(k) ?? 0) < FRESH_MS) return;
  const doc = (await db.collection(ORG_MATRIX).findOne({ orgType, orgId }, { projection: { _id: 0 } })) as OrgMatrixDoc | null;
  setOrgRoles(orgType, orgId, applyOrgMatrix(orgType, doc));
  loadedAt.set(k, Date.now());
}

export async function loadOrgMatrix(db: Db, orgType: OrgType, orgId: string): Promise<OrgMatrixDoc> {
  const doc = (await db.collection(ORG_MATRIX).findOne({ orgType, orgId }, { projection: { _id: 0 } })) as OrgMatrixDoc | null;
  return { orgType, orgId, edits: doc?.edits ?? {}, custom: doc?.custom ?? [] };
}

export async function saveOrgMatrix(db: Db, doc: OrgMatrixDoc): Promise<void> {
  const updatedAt = new Date().toISOString();
  await db.collection(ORG_MATRIX).updateOne({ orgType: doc.orgType, orgId: doc.orgId }, { $set: { edits: doc.edits, custom: doc.custom, updatedAt }, $setOnInsert: { orgType: doc.orgType, orgId: doc.orgId } }, { upsert: true });
  await ensureOrgRoles(db, doc.orgType, doc.orgId, true);
}

export type RoleChange =
  | { action: "setAccess"; roleKey: string; access: Record<string, unknown> }
  | { action: "retire" | "restore"; roleKey: string }
  | { action: "reset"; roleKey: string }
  | { action: "setScope"; roleKey: string; scope: string; level?: number }
  | { action: "setDetails"; roleKey: string; details: Record<string, unknown> }
  | { action: "add"; name: string; category?: string; level?: number; scope?: string; blueCardRequired?: boolean; copyFrom?: string }
  | { action: "remove"; roleKey: string };

/** Apply one change to an organisation's matrix document. Returns the new document or an error message. */
export function changeOrgMatrix(orgType: OrgType, orgId: string, doc: OrgMatrixDoc, ch: RoleChange): { ok: true; doc: OrgMatrixDoc } | { ok: false; error: string } {
  const next: OrgMatrixDoc = { ...doc, edits: { ...doc.edits }, custom: doc.custom.map((c) => ({ ...c })) };
  const standard = rolesForOrg(orgType);
  const std = (k: string) => standard.find((r) => r.key === k);
  const cust = (k: string) => next.custom.find((c) => c.key === k);

  if (ch.action === "add") {
    const name = String(ch.name ?? "").trim().slice(0, 80);
    if (name.length < 2) return { ok: false, error: "Give the role a name" };
    const all = [...standard, ...next.custom];
    if (all.some((r) => r.name.toLowerCase() === name.toLowerCase())) return { ok: false, error: "A role with that name already exists" };
    const from = ch.copyFrom ? all.find((r) => r.key === ch.copyFrom) : undefined;
    const access: Record<string, AccessCode> = Object.fromEntries(AREAS[orgType].map((a) => [a.key, (from?.access[a.key] ?? "-") as AccessCode]));
    if (!from) access.ownProfile = "O";
    const scope = (SCOPES as string[]).includes(String(ch.scope)) ? (ch.scope as ScopeKind) : from?.scope ?? "club";
    const level = Math.min(6, Math.max(1, Math.round(Number(ch.level ?? from?.level ?? 3))));
    if (next.custom.length >= 100) return { ok: false, error: "Too many custom roles" };
    next.custom.push({ key: `${orgType}:custom-${slugifyRole(orgId).slice(0, 30)}-${slugifyRole(name)}`, category: String(ch.category ?? from?.category ?? "Other").trim().slice(0, 60) || "Other", name, level, scope, blueCardRequired: !!(ch.blueCardRequired ?? from?.blueCardRequired), access, details: { ...(from?.details ?? {}) } });
    return { ok: true, doc: next };
  }

  const key = String((ch as { roleKey?: string }).roleKey ?? "");
  const c = cust(key);
  if (!std(key) && !c) return { ok: false, error: "Unknown role" };

  if (ch.action === "remove") {
    if (!c) return { ok: false, error: "Only roles you added can be removed; retire the others" };
    next.custom = next.custom.filter((x) => x.key !== key);
    return { ok: true, doc: next };
  }
  if (ch.action === "setAccess") {
    const access = cleanAccess(orgType, ch.access);
    if (!access) return { ok: false, error: "Invalid access" };
    if (c) { c.access = { ...c.access, ...access }; return { ok: true, doc: next }; }
    const base = std(key)!.access;
    const merged = { ...(next.edits[key]?.access ?? {}), ...access };
    const onlyDiff = Object.fromEntries(Object.entries(merged).filter(([a, code]) => base[a] !== code));
    next.edits[key] = { ...(next.edits[key] ?? {}), access: onlyDiff };
    if (!Object.keys(onlyDiff).length && !next.edits[key].retired) delete next.edits[key];
    return { ok: true, doc: next };
  }
  if (ch.action === "retire" || ch.action === "restore") {
    const retired = ch.action === "retire";
    if (c) { c.retired = retired || undefined; return { ok: true, doc: next }; }
    next.edits[key] = { ...(next.edits[key] ?? {}), retired: retired || undefined };
    if (!retired && !Object.keys(next.edits[key].access ?? {}).length) delete next.edits[key];
    return { ok: true, doc: next };
  }
  if (ch.action === "setScope") {
    if (!(SCOPES as string[]).includes(String(ch.scope))) return { ok: false, error: "Unknown scope" };
    const level = ch.level === undefined ? undefined : Math.min(6, Math.max(1, Math.round(Number(ch.level))));
    if (c) { c.scope = ch.scope as ScopeKind; if (level) c.level = level; return { ok: true, doc: next }; }
    const base = std(key)!;
    const e = { ...(next.edits[key] ?? {}) };
    if (ch.scope === base.scope) delete e.scope; else e.scope = ch.scope as ScopeKind;
    if (level !== undefined) { if (level === base.level) delete e.level; else e.level = level; }
    if (Object.keys(e).length) next.edits[key] = e; else delete next.edits[key];
    return { ok: true, doc: next };
  }
  if (ch.action === "setDetails") {
    const details: Record<string, string> = {};
    for (const f of ROLE_DETAIL_FIELDS) { const v = (ch.details ?? {})[f.key]; if (typeof v === "string") details[f.key] = v.slice(0, 2000); }
    if (c) { c.details = { ...(c.details ?? {}), ...details }; return { ok: true, doc: next }; }
    const std0 = ROLE_DETAILS[key] as unknown as Record<string, string> | undefined;
    const merged = { ...(next.edits[key]?.details ?? {}), ...details };
    const onlyDiff = Object.fromEntries(Object.entries(merged).filter(([k, v]) => (std0?.[k] ?? "") !== v));
    const e = { ...(next.edits[key] ?? {}) };
    if (Object.keys(onlyDiff).length) e.details = onlyDiff; else delete e.details;
    if (Object.keys(e).length) next.edits[key] = e; else delete next.edits[key];
    return { ok: true, doc: next };
  }
  if (ch.action === "reset") { delete next.edits[key]; return { ok: true, doc: next }; }
  return { ok: false, error: "Unknown change" };
}
