// lib/announcements/reach.ts
// How many people an announcement would reach, and on which channels, before it is sent. Pure.

import { ageOn } from "@/lib/members/blueCard";
import { isMinor } from "@/lib/access/guardians";
import { allows, mergePrefs, type Channel, type Level } from "@/lib/notifications/prefs";
import { hasAnyRole, isTargeted, type Targeting } from "@/lib/announcements/targeting";

export interface ReachMember { memberId: string; name?: string; dateOfBirth?: unknown; prefs?: unknown; guardianIds?: string[]; roles?: unknown[]; unfinancial?: boolean }

export interface Reach {
  /** People it is aimed at (including guardians when asked). */
  total: number;
  /** Of those, how many will see it in the app, and on each extra channel (only counts people who switched it on). */
  byChannel: Record<Channel, number>;
  /** People who have switched announcements off everywhere. */
  silenced: number;
  /** Who it reaches (first `listLimit`), with why: the person it is aimed at, or the guardian of someone it is. */
  people: { memberId: string; name: string; via: "direct" | "guardian"; childName?: string }[];
}

/**
 * `scope` is everyone the announcement's audience covers. `rosterIds` is who is on the targeted teams (when teams are
 * chosen). `others` holds the people outside the scope who might still get it as a guardian, looked up by id.
 */
export function estimateReach(opts: {
  level: Level; targeting?: Partial<Targeting> | null; scope: ReachMember[]; rosterIds?: Set<string>; others?: Map<string, ReachMember>; now?: Date; listLimit?: number;
}): Reach {
  const now = opts.now ?? new Date();
  const t = opts.targeting && isTargeted(opts.targeting) ? opts.targeting : null;
  const reached = new Map<string, ReachMember>();
  const via = new Map<string, { via: "direct" | "guardian"; childName?: string }>();

  if (!t) {
    for (const m of opts.scope) { reached.set(m.memberId, m); via.set(m.memberId, { via: "direct" }); }
  } else {
    const teamIds = t.teamIds ?? [];
    for (const m of opts.scope) {
      if (teamIds.length && !opts.rosterIds?.has(m.memberId)) continue;
      if (t.maxAge != null) { const age = ageOn(m.dateOfBirth, now); if (age === null || age > t.maxAge) continue; }
      if ((t.roles?.length ?? 0) > 0 && !hasAnyRole(m.roles, t.roles ?? [])) continue;
      if (t.unfinancialOnly === true && m.unfinancial !== true) continue;
      reached.set(m.memberId, m);
      if (!via.has(m.memberId)) via.set(m.memberId, { via: "direct" });
      if (t.includeGuardians !== false && isMinor(m.dateOfBirth, now)) {
        for (const g of m.guardianIds ?? []) {
          const gm = opts.others?.get(g) ?? opts.scope.find((x) => x.memberId === g);
          if (gm) { reached.set(gm.memberId, gm); if (!via.has(gm.memberId)) via.set(gm.memberId, { via: "guardian", childName: m.name }); }
        }
      }
    }
  }

  const byChannel: Record<Channel, number> = { inApp: 0, email: 0, sms: 0, social: 0, push: 0 };
  let silenced = 0;
  for (const m of reached.values()) {
    const prefs = mergePrefs(m.prefs);
    const n = { level: opts.level, category: "announcements" as const };
    if (!allows(prefs, n, "inApp")) silenced++;
    for (const ch of Object.keys(byChannel) as Channel[]) if (allows(prefs, n, ch)) byChannel[ch]++;
  }
  const people = [...reached.values()].slice(0, opts.listLimit ?? 100).map((m) => ({ memberId: m.memberId, name: m.name || m.memberId, ...(via.get(m.memberId) ?? { via: "direct" as const }) }));
  return { total: reached.size, byChannel, silenced, people };
}
