// lib/member/menuFactsRules.ts — the pure part of menu facts, safe to use in the browser.

export interface MenuFacts {
  /** Holds a club/association role, or has an invitation to one. */
  appointments: boolean;
  /** A meeting notice for their club or association is out. */
  meetings: boolean;
  /** An injury recorded for them or one of their children. */
  injuries: boolean;
  /** An incident they reported. */
  incidents: boolean;
}

/** Only these roles are trimmed: staff of a club or association always keep their working pages. */
export const PLAIN_ROLES = ["member", "player", "parent"];

/** Menu items to hide for a plain member with nothing in them. Unknown facts leave everything visible. */
export function hiddenFactHrefs(f: MenuFacts | undefined, role: string): string[] {
  if (!f || !PLAIN_ROLES.includes(role)) return [];
  return [
    ...(f.appointments ? [] : ["/admin/my-appointments"]),
    ...(f.meetings ? [] : ["/admin/my-meetings"]),
    ...(f.injuries ? [] : ["/admin/injuries"]),
    ...(f.incidents ? [] : ["/admin/incidents"]),
  ];
}
