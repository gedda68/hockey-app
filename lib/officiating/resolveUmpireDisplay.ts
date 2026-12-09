// lib/officiating/resolveUmpireDisplay.ts
// Map fixture `umpireId` strings to display names via official register + members.

import type { Db } from "mongodb";

const REG_COL = "association_official_register";

export type UmpireDisplayResolution = {
  displayName: string;
  memberId?: string;
  source: "register" | "member";
};

/**
 * Build a lookup from umpire id (as stored on fixtures / payment lines) to display info.
 */
export async function resolveUmpireDisplayMap(
  db: Db,
  associationId: string,
  umpireIds: string[],
): Promise<Map<string, UmpireDisplayResolution>> {
  const map = new Map<string, UmpireDisplayResolution>();
  const unique = [...new Set(umpireIds.map((s) => String(s).trim()).filter(Boolean))];
  if (unique.length === 0) return map;

  const regs = await db
    .collection(REG_COL)
    .find({
      associationId,
      isActive: { $ne: false },
      $or: [
        { umpireNumber: { $in: unique } },
        { memberId: { $in: unique } },
      ],
    })
    .toArray();

  for (const r of regs) {
    const displayName = String(r.displayName ?? "").trim();
    if (!displayName) continue;
    const memberId = r.memberId != null ? String(r.memberId) : undefined;
    const res: UmpireDisplayResolution = {
      displayName,
      memberId,
      source: "register",
    };
    if (r.umpireNumber != null && String(r.umpireNumber).trim()) {
      map.set(String(r.umpireNumber).trim(), res);
    }
    if (r.memberId != null && String(r.memberId).trim()) {
      map.set(String(r.memberId).trim(), res);
    }
  }

  const remaining = unique.filter((id) => !map.has(id));
  if (remaining.length === 0) return map;

  const members = await db
    .collection("members")
    .find({ memberId: { $in: remaining } })
    .project({ memberId: 1, personalInfo: 1 })
    .toArray();

  for (const m of members) {
    const mid = String(m.memberId ?? "");
    const pi = m.personalInfo as
      | { displayName?: string; firstName?: string; lastName?: string }
      | undefined;
    const name =
      (pi?.displayName?.trim() ||
        `${pi?.firstName ?? ""} ${pi?.lastName ?? ""}`.trim()) ||
      mid;
    if (mid) {
      map.set(mid, {
        displayName: name,
        memberId: mid,
        source: "member",
      });
    }
  }

  return map;
}


export type UmpireHome = { associationId: string; personId: string };

/**
 * Where each umpire id belongs, from the official registers of every association. An umpire who is not on
 * the host association's own register but is on another's is a guest (see {@link guestUmpireIds}).
 */
export async function loadUmpireHomes(db: Db, umpireIds: string[]): Promise<Map<string, UmpireHome[]>> {
  const unique = [...new Set(umpireIds.map((s) => String(s).trim()).filter(Boolean))];
  const out = new Map<string, UmpireHome[]>();
  if (unique.length === 0) return out;
  const regs = await db.collection(REG_COL).find(
    { isActive: { $ne: false }, $or: [{ umpireNumber: { $in: unique } }, { memberId: { $in: unique } }] },
    { projection: { associationId: 1, umpireNumber: 1, memberId: 1 } },
  ).toArray();
  for (const r of regs) {
    const home = { associationId: String(r.associationId ?? ""), personId: String(r.memberId ?? r.umpireNumber ?? "") };
    for (const key of [r.umpireNumber, r.memberId]) {
      const k = key != null ? String(key).trim() : "";
      if (!k || !home.associationId) continue;
      const list = out.get(k) ?? [];
      list.push(home);
      out.set(k, list);
    }
  }
  return out;
}

/** The umpires (of those given) who are registered with other associations but not with `hostAssociationId`. */
export function guestUmpireIds(homes: Map<string, UmpireHome[]>, hostAssociationId: string): Set<string> {
  const guests = new Set<string>();
  for (const [id, list] of homes) if (list.length > 0 && !list.some((h) => h.associationId === hostAssociationId)) guests.add(id);
  return guests;
}

/**
 * Names for the umpires on shown matches, for the public Match Centre. Only the umpires actually allocated are
 * looked up, so nothing else about anyone is published; guests from other associations resolve like anyone else.
 */
export async function publicUmpireNames(db: Db, umpireIds: string[]): Promise<{ umpireNumber: string; umpireName: string; umpireLevel?: string }[]> {
  const unique = [...new Set(umpireIds.map((s) => String(s).trim()).filter(Boolean))];
  if (unique.length === 0) return [];
  const regs = await db.collection(REG_COL).find(
    { isActive: { $ne: false }, $or: [{ umpireNumber: { $in: unique } }, { memberId: { $in: unique } }] },
    { projection: { displayName: 1, umpireNumber: 1, memberId: 1, levelLabel: 1 } },
  ).toArray();
  const out = new Map<string, { umpireNumber: string; umpireName: string; umpireLevel?: string }>();
  for (const r of regs) {
    const name = String(r.displayName ?? "").trim();
    if (!name) continue;
    for (const key of [r.umpireNumber, r.memberId]) {
      const k = key != null ? String(key).trim() : "";
      if (k && unique.includes(k) && !out.has(k)) out.set(k, { umpireNumber: k, umpireName: name, umpireLevel: r.levelLabel ? String(r.levelLabel) : undefined });
    }
  }
  return [...out.values()];
}
