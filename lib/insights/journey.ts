// lib/insights/journey.ts
// Two reports about the member journey: when and how people register, and who did not come back and why.
// Pure functions; the loaders in server.ts fetch the documents.

import { AGE_ORDER, ageGroup, genderLabel } from "@/lib/reports/groups";
import type { Person, Reg } from "@/lib/reports/committee";

const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : 0);
const TZ_MS = 10 * 3600 * 1000; // Australia/Brisbane, no daylight saving
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const local = (iso: string) => new Date(Date.parse(iso) + TZ_MS);

// ── Registration channels and dates ────────────────────────────────────────────

export const CHANNEL_LABEL: Record<string, string> = { online: "Online registration", import: "Imported by an administrator", unrecorded: "Before channels were recorded" };
export interface ChannelsReport {
  season: string; people: number; newPeople: number; returningPeople: number; newPct: number;
  channels: { channel: string; label: string; people: number; sharePct: number }[];
  byMonth: { month: string; thisSeason: number; lastSeason: number }[];
  byWeekday: { day: string; people: number; sharePct: number }[];
  timing: { dated: number; peakMonth: string | null; half: string | null; firstWeekPct: number };
  notes: string[];
}

/** A person's first registration for a season is the one counted. Imported records are left out of the date figures, since their date is the import date. */
export function channelsReport(regs: Reg[], season: string): ChannelsReport {
  const S = Number(season);
  const first = new Map<string, Reg>();
  const seenBefore = new Set<string>();
  for (const r of regs) {
    const y = Number(r.season); if (!r.memberId || !Number.isFinite(y)) continue;
    if (y < S) seenBefore.add(r.memberId);
    if (y === S) { const cur = first.get(r.memberId); if (!cur || (r.at && (!cur.at || r.at < cur.at))) first.set(r.memberId, r); }
  }
  const people = [...first.values()];
  const newPeople = people.filter((r) => !seenBefore.has(r.memberId)).length;
  const ch = new Map<string, number>();
  for (const r of people) { const k = r.channel === "online" || r.channel === "import" ? r.channel : "unrecorded"; ch.set(k, (ch.get(k) ?? 0) + 1); }

  const dated = (season: number) => regs.filter((r) => Number(r.season) === season && r.at && r.channel !== "import");
  const seats = (season: number) => { const m = new Map<string, Reg>(); for (const r of dated(season)) { const c = m.get(r.memberId); if (!c || (r.at as string) < (c.at as string)) m.set(r.memberId, r); } return [...m.values()]; };
  const cur = seats(S), prev = seats(S - 1);
  const mcount = (xs: Reg[]) => { const a = new Array(12).fill(0); for (const r of xs) a[local(r.at as string).getUTCMonth()]++; return a as number[]; };
  const cm = mcount(cur), pm = mcount(prev);
  // order months by the season's own run: start at the month before the busiest stretch begins (earliest month with registrations)
  const used = cm.map((v, i) => v + pm[i] > 0 ? i : -1).filter((i) => i >= 0);
  const startAt = used.length ? [...used].sort((a, b) => ((a - 8 + 12) % 12) - ((b - 8 + 12) % 12))[0] : 0; // seasons start around September, so order from there
  const order = Array.from({ length: 12 }, (_, i) => (startAt + i) % 12).filter((i) => cm[i] + pm[i] > 0);
  const wd = new Array(7).fill(0); for (const r of cur) wd[local(r.at as string).getUTCDay()]++;
  const peak = cm.some((v) => v) ? cm.indexOf(Math.max(...cm)) : -1;
  const sorted = cur.map((r) => Date.parse(r.at as string)).sort((a, b) => a - b);
  const half = sorted.length ? new Date(sorted[Math.floor((sorted.length - 1) / 2)] + TZ_MS).toISOString().slice(0, 10) : null;
  const firstWeek = sorted.length ? sorted.filter((t) => t - sorted[0] <= 7 * 86400000).length : 0;
  return {
    season, people: people.length, newPeople, returningPeople: people.length - newPeople, newPct: pct(newPeople, people.length),
    channels: ["online", "import", "unrecorded"].map((c) => ({ channel: c, label: CHANNEL_LABEL[c], people: ch.get(c) ?? 0, sharePct: pct(ch.get(c) ?? 0, people.length) })).filter((x) => x.people > 0),
    byMonth: order.map((i) => ({ month: MONTHS[i], thisSeason: cm[i], lastSeason: pm[i] })),
    byWeekday: wd.map((n, i) => ({ day: DAYS[i], people: n, sharePct: pct(n, cur.length) })),
    timing: { dated: cur.length, peakMonth: peak >= 0 ? MONTHS[peak] : null, half, firstWeekPct: pct(firstWeek, cur.length) },
    notes: ["A channel is how the registration was made. It is recorded from now on, so earlier registrations show as 'before channels were recorded'.", "Dates use every registration except imported ones. Imported records carry the import date, so they are left out.", "Months run from the busiest start of the season (September onwards) and compare with the season before."],
  };
}

// ── Leaving: who did not come back, and why ────────────────────────────────────

export const LEAVING_REASONS: { id: string; label: string }[] = [
  { id: "moved", label: "Moved away" }, { id: "time", label: "No time (work, study, family)" }, { id: "cost", label: "Cost" },
  { id: "injury", label: "Injury or health" }, { id: "interest", label: "Lost interest" }, { id: "other-sport", label: "Changed to another sport" },
  { id: "other-club", label: "Moved to another club" }, { id: "no-team", label: "No suitable team or grade" }, { id: "experience", label: "Unhappy with the experience" },
  { id: "retired", label: "Retired" }, { id: "other", label: "Other" },
];
export const REASON_LABEL = new Map(LEAVING_REASONS.map((r) => [r.id, r.label]));
export interface LapsedPerson { memberId: string; name: string; ageGroup: string; gender: string; seasonsRegistered: number; lastSeason: string; reason?: string; note?: string }
export interface LeavingReport {
  season: string; previousSeason: string; registeredBefore: number; returned: number; lapsed: number; lapsedPct: number;
  withReason: number; withReasonPct: number; oneSeasonOnly: number;
  byReason: { id: string; label: string; count: number; sharePct: number }[];
  byAge: { ageGroup: string; lapsed: number; of: number; lapsedPct: number }[];
  byGender: { gender: string; lapsed: number; of: number; lapsedPct: number }[];
  notes: string[];
}

export function lapsedPeople(regs: Reg[], people: Map<string, Person>, season: string, reasons: Map<string, { reason: string; note?: string }>): LapsedPerson[] {
  const S = Number(season);
  const seasonsOf = new Map<string, Set<number>>();
  for (const r of regs) { const y = Number(r.season); if (r.memberId && Number.isFinite(y)) (seasonsOf.get(r.memberId) ?? seasonsOf.set(r.memberId, new Set()).get(r.memberId)!).add(y); }
  const out: LapsedPerson[] = [];
  for (const [id, ys] of seasonsOf) {
    if (!ys.has(S - 1) || ys.has(S)) continue;
    const p = people.get(id); const why = reasons.get(id);
    out.push({ memberId: id, name: p?.name ?? id, ageGroup: ageGroup(p?.dob, S - 1), gender: genderLabel(p?.gender), seasonsRegistered: [...ys].filter((y) => y < S).length, lastSeason: String(S - 1), ...(why ? { reason: why.reason, note: why.note } : {}) });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

export function leavingReport(regs: Reg[], people: Map<string, Person>, season: string, reasons: Map<string, { reason: string; note?: string }>): LeavingReport {
  const S = Number(season);
  const lapsed = lapsedPeople(regs, people, season, reasons);
  const before = new Set(regs.filter((r) => Number(r.season) === S - 1 && r.memberId).map((r) => r.memberId));
  const lapsedIds = new Set(lapsed.map((l) => l.memberId));
  const withReason = lapsed.filter((l) => l.reason).length;
  const rc = new Map<string, number>(); for (const l of lapsed) if (l.reason) rc.set(l.reason, (rc.get(l.reason) ?? 0) + 1);
  const ageBase = new Map<string, number>(), ageLapsed = new Map<string, number>(), gBase = new Map<string, number>(), gLapsed = new Map<string, number>();
  for (const id of before) { const p = people.get(id); const a = ageGroup(p?.dob, S - 1), g = genderLabel(p?.gender); ageBase.set(a, (ageBase.get(a) ?? 0) + 1); gBase.set(g, (gBase.get(g) ?? 0) + 1); if (lapsedIds.has(id)) { ageLapsed.set(a, (ageLapsed.get(a) ?? 0) + 1); gLapsed.set(g, (gLapsed.get(g) ?? 0) + 1); } }
  return {
    season, previousSeason: String(S - 1), registeredBefore: before.size, returned: before.size - lapsed.length, lapsed: lapsed.length, lapsedPct: pct(lapsed.length, before.size),
    withReason, withReasonPct: pct(withReason, lapsed.length), oneSeasonOnly: lapsed.filter((l) => l.seasonsRegistered === 1).length,
    byReason: [...rc].map(([id, count]) => ({ id, label: REASON_LABEL.get(id) ?? id, count, sharePct: pct(count, withReason) })).sort((a, b) => b.count - a.count),
    byAge: AGE_ORDER.filter((a) => ageBase.has(a)).map((a) => ({ ageGroup: a, lapsed: ageLapsed.get(a) ?? 0, of: ageBase.get(a)!, lapsedPct: pct(ageLapsed.get(a) ?? 0, ageBase.get(a)!) })),
    byGender: [...gBase].map(([gender, of]) => ({ gender, lapsed: gLapsed.get(gender) ?? 0, of, lapsedPct: pct(gLapsed.get(gender) ?? 0, of) })),
    notes: ["Lapsed means registered last season and not yet registered this season, so the figure falls as registrations come in.", "Reasons are only known where an administrator recorded one. Record them from the list on this screen.", "Age group is as at last season."],
  };
}
