"use client";

// The club's own drop-down lists (see Admin > Categories), shared by the member form steps. Wrap the steps in the provider
// with the club's id or slug. undefined = still loading, null = not available (steps use the platform lists, as before).

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export interface ClubOption { id: string; name: string; description?: string }
export type ClubLists = Record<"salutation" | "gender" | "relationship" | "state" | "membershipType" | "membershipRole" | "membershipStatus" | "insurer", ClubOption[]>;

const Ctx = createContext<ClubLists | null | undefined>(null); // no provider = platform lists

export function ClubListsProvider({ clubKey, children }: { clubKey: string; children: ReactNode }) {
  const [got, setGot] = useState<{ key: string; lists: ClubLists | null } | null>(null);
  useEffect(() => {
    if (!clubKey) return;
    let live = true;
    fetch(`/api/clubs/${encodeURIComponent(clubKey)}/registration-lists`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (live) setGot({ key: clubKey, lists: j?.lists ?? null }); })
      .catch(() => { if (live) setGot({ key: clubKey, lists: null }); });
    return () => { live = false; };
  }, [clubKey]);
  const lists = !clubKey ? null : got?.key === clubKey ? got.lists : undefined;
  return <Ctx.Provider value={lists}>{children}</Ctx.Provider>;
}

export const useClubLists = () => useContext(Ctx);

/** Options for a type-ahead, keeping a value already saved on the member visible even if the club has since removed it. */
export function toOptions(items: ClubOption[], stored?: unknown): { value: string; label: string }[] {
  const out = items.map((i) => ({ value: i.id, label: i.name }));
  const raw = String(stored ?? "");
  if (raw && !out.some((o) => o.value === raw || o.label.toLowerCase() === raw.toLowerCase())) out.unshift({ value: raw, label: raw });
  return out;
}
