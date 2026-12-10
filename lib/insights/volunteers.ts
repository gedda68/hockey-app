// lib/insights/volunteers.ts
// Volunteer shifts: how many were needed and filled, hours given, and who carries the load. Pure functions.
type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const r1 = (n: number) => Math.round(n * 10) / 10;
const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);
export const TOP_VOLUNTEERS = 10;

const mins = (t: unknown) => { const m = /^(\d{2}):(\d{2})$/.exec(String(t ?? "")); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
export const shiftHours = (s: Doc): number => { const a = mins(s.startTime), b = mins(s.endTime); return a != null && b != null && b > a ? (b - a) / 60 : 0; };
const holds = (x: Doc) => x.status === "confirmed" || x.status === "swap_requested";

export interface KindRow { kind: string; shifts: number; places: number; filled: number; fillPct: number | null; hours: number }
export interface VolunteerRow { memberId: string; name: string; shifts: number; hours: number }
export interface MonthRow { month: string; shifts: number; places: number; filled: number; fillPct: number | null }
export interface VolunteerReport {
  from: string; to: string;
  totals: { shifts: number; places: number; filled: number; unfilled: number; fillPct: number | null; hoursGiven: number; volunteers: number; avgHoursEach: number | null; needCover: number; upcomingUnfilled: number };
  byKind: KindRow[]; byMonth: MonthRow[]; top: VolunteerRow[]; topSharePct: number | null; notes: string[];
}

export function volunteerReport(o: { from: string; to: string; today: string; shifts: Doc[]; signups: Doc[]; kindLabel: (k: string) => string; memberName: (id: string) => string }): VolunteerReport {
  const shifts = o.shifts.filter((s) => s.status !== "cancelled" && String(s.date) >= o.from && String(s.date) <= o.to);
  const by = new Map<string, Doc[]>();
  for (const x of o.signups) if (holds(x)) (by.get(String(x.shiftId)) ?? by.set(String(x.shiftId), []).get(String(x.shiftId))!).push(x);
  const kinds = new Map<string, KindRow>(), months = new Map<string, MonthRow>(), people = new Map<string, VolunteerRow>();
  let places = 0, filled = 0, hours = 0, cover = 0, upUnfilled = 0;
  for (const s of shifts) {
    const slots = Math.max(0, Number(s.slots ?? 0)), mine = by.get(String(s.shiftId)) ?? [], f = Math.min(slots, mine.length), past = String(s.date) <= o.today, h = shiftHours(s);
    places += slots; filled += f; cover += mine.filter((x) => x.status === "swap_requested").length;
    if (!past) upUnfilled += Math.max(0, slots - f);
    const k = kinds.get(String(s.kind)) ?? (kinds.set(String(s.kind), { kind: o.kindLabel(String(s.kind)), shifts: 0, places: 0, filled: 0, fillPct: null, hours: 0 }), kinds.get(String(s.kind))!);
    k.shifts++; k.places += slots; k.filled += f;
    const mk = String(s.date).slice(0, 7);
    const m = months.get(mk) ?? (months.set(mk, { month: mk, shifts: 0, places: 0, filled: 0, fillPct: null }), months.get(mk)!);
    m.shifts++; m.places += slots; m.filled += f;
    if (past) for (const x of mine) {
      hours += h; k.hours += h;
      const p = people.get(String(x.memberId)) ?? (people.set(String(x.memberId), { memberId: String(x.memberId), name: o.memberName(String(x.memberId)), shifts: 0, hours: 0 }), people.get(String(x.memberId))!);
      p.shifts++; p.hours += h;
    }
  }
  const all = [...people.values()].map((p) => ({ ...p, hours: r1(p.hours) })).sort((a, b) => b.hours - a.hours || b.shifts - a.shifts || a.name.localeCompare(b.name));
  const topN = Math.max(1, Math.ceil(all.length * 0.1));
  const topHours = all.slice(0, topN).reduce((s, p) => s + p.hours, 0), allHours = all.reduce((s, p) => s + p.hours, 0);
  return {
    from: o.from, to: o.to,
    totals: { shifts: shifts.length, places, filled, unfilled: Math.max(0, places - filled), fillPct: pct(filled, places), hoursGiven: r1(hours), volunteers: all.length, avgHoursEach: all.length ? r1(allHours / all.length) : null, needCover: cover, upcomingUnfilled: upUnfilled },
    byKind: [...kinds.values()].map((k) => ({ ...k, fillPct: pct(k.filled, k.places), hours: r1(k.hours) })).sort((a, b) => b.hours - a.hours || b.shifts - a.shifts),
    byMonth: [...months.values()].map((m) => ({ ...m, fillPct: pct(m.filled, m.places) })).sort((a, b) => a.month.localeCompare(b.month)),
    top: all.slice(0, TOP_VOLUNTEERS), topSharePct: all.length >= 5 ? pct(topHours, allHours) : null,
    notes: ["Hours count places held on shifts that have already happened, from the shift's start and end times.", "Fill rate is places taken against places needed. A place with a cover request still counts as filled.", "The top 10% share shows how much of the work a few people carry (shown with five or more volunteers)."],
  };
}
