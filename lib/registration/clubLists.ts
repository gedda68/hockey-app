// Each club's own drop-down lists for member forms: salutation, gender, relationship, state, membership type and role,
// membership status and insurance providers. A club that has not changed a list uses the platform list; a club that has
// customised it uses exactly its own.

import type { Db } from "mongodb";
import { loadPickLists } from "@/lib/members/profileOptionsServer";
import { normalisePicks } from "@/lib/members/membershipOptions";

export const LISTS = [
  { key: "salutation", label: "Salutation", help: "Titles such as Mr, Mrs, Dr", describe: false },
  { key: "gender", label: "Gender", help: "Gender options on member forms", describe: false },
  { key: "relationship", label: "Relationship", help: "Emergency contact and family relationships", describe: false },
  { key: "state", label: "State", help: "States offered in addresses", describe: false },
  { key: "membershipType", label: "Membership type", help: "What a member signs up for, such as Senior or Junior", describe: true },
  { key: "membershipRole", label: "Membership role", help: "What a member does in the club, such as Player or Coach", describe: true },
  { key: "membershipStatus", label: "Membership status", help: "Active, Inactive, Life member and so on", describe: true },
  { key: "insurer", label: "Insurance provider", help: "Private health insurers for the medical details", describe: false },
] as const;
export type ListKey = (typeof LISTS)[number]["key"];
export const LIST_KEYS = LISTS.map((l) => l.key) as ListKey[];
export const isListKey = (k: unknown): k is ListKey => typeof k === "string" && (LIST_KEYS as string[]).includes(k);

export interface ListItem { id: string; name: string; isActive: boolean; /** A line of explanation shown beside the option (membership types, roles and statuses). */ description?: string; /** Part of the app's own rules (e.g. Active, Suspended): can be renamed but not removed or switched off. */ locked?: boolean }

/** The id the platform-wide lists are stored under in the same collection as each club's own lists. */
export const PLATFORM_ID = "platform";

/** Membership statuses the app's rules rely on. */
export const LOCKED_IDS: Partial<Record<ListKey, string[]>> = { membershipStatus: ["Active", "Inactive", "Suspended"] };
const lock = (key: ListKey, rows: ListItem[]): ListItem[] => rows.map((r) => ((LOCKED_IDS[key] ?? []).includes(r.id) ? { ...r, locked: true } : r));

const items = (rows: ([string, string] | [string, string, string])[]): ListItem[] => rows.map(([id, name, description]) => ({ id, name, isActive: true, ...(description ? { description } : {}) }));
export const BUILT_IN: Record<"state" | "membershipStatus" | "insurer" | "membershipRole", ListItem[]> = {
  membershipRole: items([["role-player", "Player", "Plays in a club team"], ["role-coach", "Coach", "Coaches a team or group"], ["role-umpire", "Umpire", "Umpires games"], ["role-technical-official", "Technical official", "Scores, times or runs match-day duties"], ["role-manager", "Manager", "Organises a team"], ["role-volunteer", "Volunteer", "Helps around the club"]]),
  state: items([["QLD", "Queensland"], ["NSW", "New South Wales"], ["VIC", "Victoria"], ["SA", "South Australia"], ["WA", "Western Australia"], ["TAS", "Tasmania"], ["NT", "Northern Territory"], ["ACT", "Australian Capital Territory"]]),
  membershipStatus: items([["Active", "Active", "A current member"], ["Inactive", "Inactive", "Not registered this season"], ["Suspended", "Suspended", "Suspended under a sanction"], ["Life", "Life Member", "Honoured with life membership"]]),
  insurer: items(["Bupa", "Medibank", "HCF", "nib", "ahm", "HBF", "Australian Unity", "Teachers Health", "Other"].map((n) => [n, n] as [string, string])),
};

export type Checked<T> = { ok: true; value: T } | { ok: false; error: string };

/** Tidies a list from the editor: names trimmed and unique, ids kept (or made up for new rows), order as sent. */
export function validItems(raw: unknown, key?: ListKey): Checked<ListItem[]> {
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
    const description = String(r?.description ?? "").trim().replace(/\s+/g, " ").slice(0, 200);
    out.push({ id, name, isActive: r?.isActive !== false, ...(description ? { description } : {}) });
  }
  // Items the app's rules rely on must stay, switched on.
  for (const id of (key ? LOCKED_IDS[key] : undefined) ?? []) {
    const it = out.find((o) => o.id === id);
    if (!it) return { ok: false, error: `"${id}" is used by the app's own rules and can't be removed. You can rename it.` };
    if (!it.isActive) return { ok: false, error: `"${it.name}" is used by the app's own rules and can't be switched off.` };
  }
  return { ok: true, value: out };
}

const fromPick = (rows: { value: string; label: string }[]): ListItem[] => rows.map((r) => ({ id: r.value, name: r.label, isActive: true }));

const derivedPlatformLists = async (db: Db): Promise<Record<ListKey, ListItem[]>> => {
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
};

let platformCache: { at: number; value: Record<ListKey, ListItem[]> } | null = null;
const PLATFORM_TTL_MS = 30_000;
export const clearPlatformListCache = () => { platformCache = null; };

/**
 * The platform-wide lists, used by every club that has not customised its own. Held in the database (stored under
 * the id "platform" in the same collection as each club's lists); anything not stored yet falls back to the older
 * collections and the app's built-in starting lists. Cached briefly.
 */
export async function platformLists(db: Db): Promise<Record<ListKey, ListItem[]>> {
  if (platformCache && Date.now() - platformCache.at < PLATFORM_TTL_MS) return platformCache.value;
  const [derived, stored] = await Promise.all([derivedPlatformLists(db), db.collection(OPTION_LISTS).find({ clubId: PLATFORM_ID }).toArray()]);
  const byKey = new Map(stored.map((d) => [String(d.key), d.items as ListItem[]]));
  const value = Object.fromEntries(LISTS.map((l) => [l.key, lock(l.key, byKey.get(l.key) ?? derived[l.key])])) as Record<ListKey, ListItem[]>;
  platformCache = { at: Date.now(), value };
  return value;
}

/** Store every platform list that is not in the database yet (from the older collections and built-in lists). */
export async function seedPlatformLists(db: Db): Promise<number> {
  const [derived, stored] = await Promise.all([derivedPlatformLists(db), db.collection(OPTION_LISTS).find({ clubId: PLATFORM_ID }, { projection: { key: 1 } }).toArray()]);
  const have = new Set(stored.map((d) => String(d.key)));
  const missing = LISTS.filter((l) => !have.has(l.key));
  const now = new Date().toISOString();
  for (const l of missing) await db.collection(OPTION_LISTS).updateOne({ clubId: PLATFORM_ID, key: l.key }, { $setOnInsert: { clubId: PLATFORM_ID, key: l.key, orgType: "platform", orgName: "All clubs and associations", items: derived[l.key].map(({ id, name, isActive, description }) => ({ id, name, isActive, ...(description ? { description } : {}) })), updatedAt: now } }, { upsert: true });
  if (missing.length) clearPlatformListCache();
  return missing.length;
}

export const OPTION_LISTS = "club_option_lists";

export interface EffectiveList { key: ListKey; label: string; help: string; describe: boolean; custom: boolean; items: ListItem[] }

/** Every list as this club sees it, with whether the club has customised it. */
export async function effectiveLists(db: Db, clubId: string): Promise<EffectiveList[]> {
  const [platform, own] = await Promise.all([platformLists(db), db.collection(OPTION_LISTS).find({ clubId }).toArray()]);
  // For the platform itself the "list" is the stored one, so it counts as customised once stored.
  const byKey = new Map(own.map((d) => [String(d.key), d.items as ListItem[]]));
  return LISTS.map((l) => { const mine = byKey.get(l.key); return { key: l.key, label: l.label, help: l.help, describe: l.describe, custom: !!mine, items: mine ? lock(l.key, mine) : platform[l.key] }; });
}

/** The same, for the forms people fill in: only the options that are switched on. */
export async function activeLists(db: Db, clubId: string): Promise<Record<ListKey, { id: string; name: string; description?: string }[]>> {
  const all = await effectiveLists(db, clubId);
  return Object.fromEntries(all.map((l) => [l.key, l.items.filter((i) => i.isActive).map(({ id, name, description }) => ({ id, name, ...(description ? { description } : {}) }))])) as Record<ListKey, { id: string; name: string; description?: string }[]>;
}
