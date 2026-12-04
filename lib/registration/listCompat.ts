// lib/registration/listCompat.ts
// The older screens and endpoints (config tables, lookups, the add-member form, My Details) now read and write the
// lists through the one store (club_option_lists) instead of their own collections. This keeps their response shapes.

import type { Db } from "mongodb";
import type { PickOption } from "@/lib/members/profileOptions";
import {
  OPTION_LISTS, PLATFORM_ID, clearPlatformListCache, effectiveLists, platformLists, validItems,
  type Checked, type ListItem, type ListKey,
} from "@/lib/registration/clubLists";

/** The old unified-config type names that are now lists. */
export const CONFIG_TYPE_TO_LIST: Record<string, ListKey> = {
  gender: "gender",
  salutation: "salutation",
  "relationship-type": "relationship",
  relationships: "relationship",
  "membership-type": "membershipType",
  "member-role": "membershipRole",
};

/** The list as a club sees it (its own, else the platform's); the platform's when no club is given. All options, on or off. */
export async function listItemsFor(db: Db, key: ListKey, clubId?: string | null): Promise<ListItem[]> {
  if (!clubId || clubId === PLATFORM_ID) return (await platformLists(db))[key];
  return (await effectiveLists(db, clubId)).find((l) => l.key === key)?.items ?? [];
}

export const activeOnly = (items: ListItem[]) => items.filter((i) => i.isActive);

/** An option in the shape the old config tables use. */
export const toConfigRow = (it: ListItem, i: number, configType: string) => ({
  id: it.id, name: it.name, description: it.description ?? "", isActive: it.isActive, displayOrder: i + 1,
  configType, usageCount: 0, lastUsed: null, createdAt: "", updatedAt: "",
});

/** An option as the My Details pick-list wants it. */
export const toPick = (it: ListItem): PickOption => ({ value: it.id, label: it.name });

/** The My Details pick-lists from the store: salutation, gender and relationship, for a club (or the platform). */
export async function pickListsFromStore(db: Db, clubId?: string | null): Promise<{ salutations: PickOption[]; genders: PickOption[]; relationships: PickOption[] }> {
  const [sal, gen, rel] = await Promise.all([listItemsFor(db, "salutation", clubId), listItemsFor(db, "gender", clubId), listItemsFor(db, "relationship", clubId)]);
  return { salutations: activeOnly(sal).map(toPick), genders: activeOnly(gen).map(toPick), relationships: activeOnly(rel).map(toPick) };
}

/** Replace one platform list (validated, stored, caches cleared). */
export async function savePlatformList(db: Db, key: ListKey, items: unknown): Promise<Checked<ListItem[]>> {
  const c = validItems(items, key);
  if (!c.ok) return c;
  await db.collection(OPTION_LISTS).updateOne(
    { clubId: PLATFORM_ID, key },
    { $set: { items: c.value, orgType: "platform", orgName: "All clubs and associations", updatedAt: new Date().toISOString() }, $setOnInsert: { clubId: PLATFORM_ID, key } },
    { upsert: true },
  );
  clearPlatformListCache();
  return c;
}

/** Add, change or remove one option of a platform list, the way the old config tables do. */
export async function changePlatformItem(
  db: Db, key: ListKey,
  change: { add?: { name: string; description?: string; isActive?: boolean }; update?: { id: string; name?: string; description?: string; isActive?: boolean; displayOrder?: number }; remove?: string },
): Promise<Checked<ListItem[]> | { ok: false; error: string; status: 404 }> {
  const items = [...(await platformLists(db))[key]].map((i) => ({ ...i }));
  if (change.add) items.push({ id: "", name: change.add.name, description: change.add.description, isActive: change.add.isActive !== false });
  if (change.update) {
    const i = items.findIndex((x) => x.id === change.update!.id);
    if (i < 0) return { ok: false, error: "Item not found", status: 404 };
    const u = change.update;
    items[i] = { ...items[i], ...(u.name !== undefined ? { name: u.name } : {}), ...(u.description !== undefined ? { description: u.description } : {}), ...(u.isActive !== undefined ? { isActive: u.isActive } : {}) };
    if (u.displayOrder !== undefined) { const [it] = items.splice(i, 1); items.splice(Math.max(0, Math.min(items.length, Math.round(u.displayOrder) - 1)), 0, it); }
  }
  if (change.remove !== undefined) {
    const i = items.findIndex((x) => x.id === change.remove);
    if (i < 0) return { ok: false, error: "Item not found", status: 404 };
    items.splice(i, 1);
  }
  return savePlatformList(db, key, items);
}
