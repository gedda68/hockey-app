// lib/insights/officials.ts
// Officials and credentials: how many coaches and umpires are registered, how many hold a verified accreditation,
// and whose credentials expire in the next 90 days, so renewals are chased before the season starts.

export const WINDOW_DAYS = 90;
export interface Expiring { memberId: string; name: string; kind: string; what: string; expiresOn: string; daysLeft: number }
export interface OfficialsReport {
  counts: { coaches: number; coachesAccredited: number; umpires: number; umpiresWithLevel: number; firstAiders: number; childSafety: number };
  byLevel: { kind: string; level: string; count: number }[];
  expiring: Expiring[]; expired: Expiring[];
}
type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const pretty = (v: string) => v.replace(/^role-/, "").replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

export function officialsReport(o: { credentials: Doc[]; names: Map<string, string>; coachIds: string[]; umpireIds: string[]; levelLabel?: (kind: string, key: string) => string; today: string }): OfficialsReport {
  const verified = o.credentials.filter((c) => c.status === "verified");
  const day = (s: unknown) => String(s ?? "").slice(0, 10);
  const live = (c: Doc) => !c.expiresOn || day(c.expiresOn) >= o.today;
  const holders = (kind: string, scheme?: string) => new Set(verified.filter((c) => c.kind === kind && (!scheme || c.scheme === scheme) && live(c)).map((c) => String(c.memberId)));
  const coachH = holders("coach"), umpH = holders("umpire");
  const lvl = new Map<string, number>();
  for (const c of verified) if ((c.kind === "coach" || c.kind === "umpire") && live(c)) { const k = `${c.kind}|${o.levelLabel?.(c.kind, String(c.levelKey)) ?? pretty(String(c.levelKey ?? "Unspecified"))}`; lvl.set(k, (lvl.get(k) ?? 0) + 1); }
  const row = (c: Doc): Expiring => {
    const d = Math.round((Date.parse(`${day(c.expiresOn)}T00:00:00Z`) - Date.parse(`${o.today}T00:00:00Z`)) / 86400000);
    return { memberId: String(c.memberId), name: o.names.get(String(c.memberId)) ?? String(c.memberId), kind: String(c.kind), what: c.kind === "safety" ? pretty(String(c.scheme ?? "safety")) : `${pretty(String(c.kind))}${c.levelKey ? `: ${o.levelLabel?.(c.kind, String(c.levelKey)) ?? pretty(String(c.levelKey))}` : ""}`, expiresOn: day(c.expiresOn), daysLeft: d };
  };
  const dated = verified.filter((c) => c.expiresOn);
  return {
    counts: { coaches: o.coachIds.length, coachesAccredited: o.coachIds.filter((id) => coachH.has(id)).length, umpires: o.umpireIds.length, umpiresWithLevel: o.umpireIds.filter((id) => umpH.has(id)).length, firstAiders: holders("safety", "first-aid").size, childSafety: holders("safety", "child-safety").size },
    byLevel: [...lvl].map(([k, count]) => { const [kind, level] = k.split("|"); return { kind, level, count }; }).sort((a, b) => a.kind.localeCompare(b.kind) || b.count - a.count),
    expiring: dated.map(row).filter((r) => r.daysLeft >= 0 && r.daysLeft <= WINDOW_DAYS).sort((a, b) => a.daysLeft - b.daysLeft),
    expired: dated.map(row).filter((r) => r.daysLeft < 0).sort((a, b) => b.daysLeft - a.daysLeft).slice(0, 200),
  };
}
