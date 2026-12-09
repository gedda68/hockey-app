// lib/access/lifecycle.ts
// Deactivating (and reactivating) clubs and associations. Nothing is deleted: the record, its history and its
// results stay, it just stops appearing in the association's lists, menus and pickers.

/** Only administrators may change whether a club or association is active. */
export const LIFECYCLE_ADMIN_ROLES = ["super-admin", "association-admin"] as const;

export function canChangeLifecycle(role: string | undefined | null): boolean {
  return !!role && (LIFECYCLE_ADMIN_ROLES as readonly string[]).includes(role);
}

export type LifecycleChange = {
  active: boolean;
  by: string;
  reason?: string;
  at?: string;
};

/** The fields written when a club or association is deactivated or reactivated. `status` is kept in step for associations. */
export function lifecycleFields(c: LifecycleChange, kind: "club" | "association"): Record<string, unknown> {
  const at = c.at ?? new Date().toISOString();
  const base: Record<string, unknown> = { active: c.active, updatedAt: at };
  if (kind === "association") base.status = c.active ? "active" : "inactive";
  return c.active
    ? { ...base, reactivatedAt: at, reactivatedBy: c.by }
    : { ...base, deactivatedAt: at, deactivatedBy: c.by, ...(c.reason?.trim() ? { deactivatedReason: c.reason.trim() } : {}) };
}

/** Ids of an association and everything below it, given every association's id and parent. */
export function descendantIds(rootId: string, all: Array<{ associationId: string; parentAssociationId?: string | null }>): string[] {
  const out: string[] = [];
  const queue = [rootId];
  const seen = new Set<string>([rootId]);
  while (queue.length) {
    const id = queue.shift()!;
    for (const a of all) {
      if (a.parentAssociationId === id && !seen.has(a.associationId)) {
        seen.add(a.associationId); out.push(a.associationId); queue.push(a.associationId);
      }
    }
  }
  return out;
}
