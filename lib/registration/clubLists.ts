// Each club's own drop-down lists for member forms: salutation, gender, relationship, state, membership type and role,
// membership status and insurance providers. A club that has not changed a list uses the platform list; a club that has
// customised it uses exactly its own.

import type { Db } from "mongodb";
import { loadPickLists } from "@/lib/members/profileOptionsServer";
import { normalisePicks } from "@/lib/members/membershipOptions";

export const LISTS = [
  { key: "salutation", label: "Salutation", help: "Titles such as Mr, Mrs, Dr" },
  { key: "gender", label: "Gender", help: "Gender options on member forms" },
  { key: "relationship", label: "Relationship", help: "Emergency contact and family relationships" },
  { key: "state", label: "State", help: "States offered in addresses" },
  { key: "membershipType", label: "Membership type", help: "What a member signs up for, such as Senior or Junior" },
  { key: "membershipRole", label: "Membership role", help: "What a member does in the club, such as Player or Coach" },
  { key: "membershipStatus", label: "Membership status", help: "Active, Inactive, Life member and so on" },
  { key: "insurer", label: "Insurance provider", help: "Private health insurers for the medical details" },
] as const;
export type ListKey = (typeof LISTS)[number]["key"];
export const LIST_KEYS = LISTS.map((l) => l.key) as ListKey[];
export const isListKey = (k: unknown): k is ListKey => typeof k === "string" && (LIST_KEYS as string[]).includes(k);

export interface ListItem { id: string; name: string; isActive: boolean }

const items = (rows: [string, string][]): ListItem[] => rows.map(([id, name]) => ({ id, name, isActive: true }));
export const BUILT_IN: Record<"state" | "membershipStatus" | "insurer" | "membershipRole", ListItem[]> = {
  membershipRole: items([["role-player", "Player"], ["role-coach", "Coach"], ["role-umpire", "Umpire"], ["role-technical-official", "Technical official"], ["role-manager", "Manager"], ["role-volunteer", "Volunteer"]]),
  state: items([["QLD", "Queensland"], ["NSW", "New South Wales"], ["VIC", "Victoria"], ["SA", "South Australia"], ["WA", "Western Australia"], ["TAS", "Tasmania"], ["NT", "Northern Territory"], ["ACT", "Australian Capital Territory"]]),
  membershipStatus: items([["Active", "Active"], ["Inactive", "Inactive"], ["Suspended", "Suspended"], ["Life", "Life Member"]]),
  insurer: items(["Bupa", "Medibank", "HCF", "nib", "ahm", "HBF", "Australian Unity", "Teachers Health", "Other"].map((n) => [n, n] as [string, string])),
};

export type Checked<T> = { ok: true; value: T } | { ok: false; error: string };

/** Tidies a list from the editor: names trimmed and unique, ids kept (or made up for new rows), order as sent. */
export function validItems(raw: unknown): Checked<ListItem[]> {
  if (!Array.isArray(raw)) return { ok: false, error: "Send the list as an array." };
  if (raw.length > 200) return { ok: false, error: "A list can have at most 200 options." };
  const out: ListItem[] = [], names = new Set<string>(), ids = new Set<string>();
  for (const r of raw as Record<string, unknown>[]) {
    const name = String(r?.name ?? "").trim().replace(/\s+/g, " ");
    if (!name) continue; // blank rows are dropped
    if (name.length > 60) return { ok: false, error: `"${name.slice(0, 20)}…" is too long (60 letters at most).` };
    if (names.has(name.toLowerCase())) return { ok: false, error: `"${name}" is in the list twice.` };
    names.add(name.toLowerCase());
    let id = /^[A-Za-z0-9._-]{1,64}$/.test(String(r?.id ?? "")) ? String(r.id) : "";
    if (!id) { const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "option"; id = base; let n = 2; while (ids.has(id)) id = `${base}-${n++}`; }
    if (ids.has(id)) return { ok: false, error: "Two options share an id." };
    ids.add(id);
    out.push({ id, name, isActive: r?.isActive !== false });
  }
  return { ok: true, value: out };
}

const fromPick = (rows: { value: string; label: string }[]): ListItem[] => rows.map((r) => ({ id: r.value, name: r.label, isActive: true }));

/** The platform-wide lists, used by every club that has not customised its own. */
export async function platformLists(db: Db): Promise<Record<ListKey, ListItem[]>> {
  const base = await loadPickLists(db);
  const safe = async <T,>(f: () => Promise<T>, d: T): Promise<T> => { try { return await f(); } catch { return d; } };
  const picks = async (names: string[], idKeys: string[]) => {
    for (const n of names) { const docs = await db.collection(n).find({}).limit(500).toArray(); const p = normalisePicks(docs, idKeys); if (p.length) return p.map((x): ListItem => ({ id: x.id, name: x.name, isActive: true })); }
    return [] as ListItem[];
  };
  const [membershipType, membershipRole, insurer] = await Promise.all([
    safe(() => picks(["member_types", "membership_types"], ["typeId", "memberTypeId"]), []),
    safe(() => picks(["member_roles"], ["roleId"]), []),
    safe(() => picks(["private_health_providers"], ["providerId"]), []),
  ]);
  return {
    salutation: fromPick(base.salutations), gender: fromPick(base.genders), relationship: fromPick(base.relationships),
    state: BUILT_IN.state, membershipType, membershipRole: membershipRole.length ? membershipRole : BUILT_IN.membershipRole, membershipStatus: BUILT_IN.membershipStatus, insurer: insurer.length ? insurer : BUILT_IN.insurer,
  };
}

export const OPTION_LISTS = "club_option_lists";

export interface EffectiveList { key: ListKey; label: string; help: string; custom: boolean; items: ListItem[] }

/** Every list as this club sees it, with whether the club has customised it. */
export async function effectiveLists(db: Db, clubId: string): Promise<EffectiveList[]> {
  const [platform, own] = await Promise.all([platformLists(db), db.collection(OPTION_LISTS).find({ clubId }).toArray()]);
  const byKey = new Map(own.map((d) => [String(d.key), d.items as ListItem[]]));
  return LISTS.map((l) => { const mine = byKey.get(l.key); return { key: l.key, label: l.label, help: l.help, custom: !!mine, items: mine ?? platform[l.key] }; });
}

/** The same, for the forms people fill in: only the options that are switched on. */
export async function activeLists(db: Db, clubId: string): Promise<Record<ListKey, { id: string; name: string }[]>> {
  const all = await effectiveLists(db, clubId);
  return Object.fromEntries(all.map((l) => [l.key, l.items.filter((i) => i.isActive).map(({ id, name }) => ({ id, name }))])) as Record<ListKey, { id: string; name: string }[]>;
}
