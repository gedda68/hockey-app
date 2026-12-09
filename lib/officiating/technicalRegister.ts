// lib/officiating/technicalRegister.ts — technical officials have their own register, separate from the umpires', and
// each person holds one or more roles from the association's role list. The list lives in the database so each
// association can adjust it; these are the defaults.
import type { Db } from "mongodb";

export interface TechRole { key: string; label: string }

export const DEFAULT_TECH_ROLES: TechRole[] = [
  "Competition Director", "Tournament Director", "Technical Officer", "Umpire Manager", "Assistant Umpires Manager",
  "Technical Manager", "Manager", "Timing Judge", "Videographer", "Technical Delegate", "Lead Umpires Manager",
].map((label) => ({ key: slugKey(label), label }));

export function slugKey(label: string): string {
  return label.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

export const ROLES_COL = "technical_official_roles";
export const REGISTER_COL = "technical_official_register";

export async function loadTechRoles(db: Db, associationId: string): Promise<TechRole[]> {
  const doc = (await db.collection(ROLES_COL).findOne({ associationId })) as { roles?: TechRole[] } | null;
  return doc?.roles?.length ? doc.roles : DEFAULT_TECH_ROLES;
}

/** Cleans a submitted role list: trimmed labels, unique keys, 1 to 40 roles. */
export function validRoleList(raw: unknown): { ok: true; roles: TechRole[] } | { ok: false; error: string } {
  if (!Array.isArray(raw) || !raw.length) return { ok: false, error: "Add at least one role." };
  if (raw.length > 40) return { ok: false, error: "Keep the list to 40 roles or fewer." };
  const roles: TechRole[] = [];
  for (const r of raw) {
    const label = String((r as { label?: unknown })?.label ?? "").trim().replace(/\s+/g, " ");
    if (!label || label.length > 60) return { ok: false, error: "Each role needs a name of up to 60 characters." };
    const key = slugKey(label);
    if (!key) return { ok: false, error: `"${label}" is not a usable role name.` };
    if (roles.some((x) => x.key === key)) return { ok: false, error: `"${label}" appears twice.` };
    roles.push({ key, label });
  }
  return { ok: true, roles };
}

/** The role keys a register entry may hold: at least one, all from the association's list. */
export function validEntryRoles(raw: unknown, allowed: TechRole[]): { ok: true; roleKeys: string[] } | { ok: false; error: string } {
  const keys = [...new Set((Array.isArray(raw) ? raw : []).map((k) => String(k)))];
  if (!keys.length) return { ok: false, error: "Choose at least one role." };
  const bad = keys.find((k) => !allowed.some((a) => a.key === k));
  if (bad) return { ok: false, error: `"${bad}" is not one of this association's roles.` };
  return { ok: true, roleKeys: keys };
}

/** Role keys still held by active entries but missing from a proposed list: removing them would orphan people. */
export function rolesInUse(entries: { roleKeys?: string[] }[], proposed: TechRole[]): string[] {
  const keep = new Set(proposed.map((r) => r.key));
  return [...new Set(entries.flatMap((e) => e.roleKeys ?? []).filter((k) => !keep.has(k)))];
}
