// lib/insights/privacyClock.ts
// Privacy requests against their 30-day clock, and breach assessments against theirs. No names: the report shows
// reference numbers, types and dates only, so it can be shared with a committee.
import { clock, isOpen, RESPONSE_DAYS, TYPE_LABEL, GROUNDS, type Req, type RequestType, type Ground } from "@/lib/privacy/rules";
import { deadlines, isClosed, type Incident } from "@/lib/privacy/breach";

const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : null);
const dayDiff = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

export interface OpenRow { requestId: string; type: string; receivedAt: string; dueAt: string; daysLeft: number; state: "overdue" | "due_soon" | "on_track"; extended: boolean; identityChecked: boolean }
export interface BreachRow { incidentId: string; title: string; becameAwareAt: string; next: string; dueAt: string | null; overdue: boolean }
export interface PrivacyClockReport {
  from: string; to: string;
  totals: { received: number; open: number; overdue: number; dueSoon: number; closedInPeriod: number; onTimePct: number | null; avgDaysToClose: number | null; extended: number; refused: number; unverified: number };
  byType: { type: string; received: number; closed: number; onTimePct: number | null; avgDays: number | null }[];
  refusals: { ground: string; count: number }[];
  open: OpenRow[];
  breaches: { open: number; overdue: number; rows: BreachRow[] };
  notes: string[];
}

export function privacyClockReport(o: { from: string; to: string; now: Date; requests: Req[]; incidents: Incident[] }): PrivacyClockReport {
  const inRange = (iso: string) => iso.slice(0, 10) >= o.from && iso.slice(0, 10) <= o.to;
  const received = o.requests.filter((r) => inRange(r.receivedAt));
  const closed = o.requests.filter((r) => !isOpen(r.status) && r.completedAt && inRange(r.completedAt));
  const onTime = (r: Req) => !!r.completedAt && r.completedAt <= r.dueAt;
  const open: OpenRow[] = o.requests.filter((r) => isOpen(r.status)).map((r) => {
    const c = clock(r, o.now);
    return { requestId: r.requestId, type: TYPE_LABEL[r.type as RequestType] ?? r.type, receivedAt: r.receivedAt, dueAt: r.dueAt, daysLeft: c.days, state: c.state as OpenRow["state"], extended: !!r.extended, identityChecked: !!r.identityVerified };
  }).sort((a, b) => a.daysLeft - b.daysLeft);
  const types = new Map<string, { received: number; closed: Req[] }>();
  for (const r of received) { const v = types.get(r.type) ?? { received: 0, closed: [] }; v.received++; types.set(r.type, v); }
  for (const r of closed) { const v = types.get(r.type) ?? { received: 0, closed: [] }; v.closed.push(r); types.set(r.type, v); }
  const grounds = new Map<string, number>();
  for (const r of closed) if (r.status === "refused" && r.refusal) { const g = GROUNDS[r.refusal.ground as Ground] ?? r.refusal.ground; grounds.set(g, (grounds.get(g) ?? 0) + 1); }
  const days = (rs: Req[]) => (rs.length ? Math.round((rs.reduce((s, r) => s + dayDiff(r.receivedAt, r.completedAt!), 0) / rs.length) * 10) / 10 : null);

  const bRows: BreachRow[] = o.incidents.filter((i) => !isClosed(i.status)).map((i) => {
    const next = deadlines(i).filter((d) => !d.done && d.dueAt).sort((a, b) => a.dueAt!.localeCompare(b.dueAt!))[0];
    return { incidentId: i.incidentId, title: i.title, becameAwareAt: i.becameAwareAt, next: next?.label ?? "Waiting on review or close-out", dueAt: next?.dueAt ?? null, overdue: !!next?.dueAt && Date.parse(next.dueAt) < o.now.getTime() };
  }).sort((a, b) => (a.dueAt ?? "9").localeCompare(b.dueAt ?? "9"));

  return {
    from: o.from, to: o.to,
    totals: {
      received: received.length, open: open.length, overdue: open.filter((r) => r.state === "overdue").length, dueSoon: open.filter((r) => r.state === "due_soon").length,
      closedInPeriod: closed.length, onTimePct: pct(closed.filter(onTime).length, closed.length), avgDaysToClose: days(closed),
      extended: received.filter((r) => r.extended).length, refused: closed.filter((r) => r.status === "refused").length,
      unverified: open.filter((r) => !r.identityChecked).length,
    },
    byType: [...types].map(([type, v]) => ({ type: TYPE_LABEL[type as RequestType] ?? type, received: v.received, closed: v.closed.length, onTimePct: pct(v.closed.filter(onTime).length, v.closed.length), avgDays: days(v.closed) })).sort((a, b) => b.received - a.received),
    refusals: [...grounds].map(([ground, count]) => ({ ground, count })).sort((a, b) => b.count - a.count),
    open,
    breaches: { open: bRows.length, overdue: bRows.filter((b) => b.overdue).length, rows: bRows },
    notes: [`Requests must be answered within ${RESPONSE_DAYS} days of receipt, with one extension of up to ${RESPONSE_DAYS} days when a reason is given. Closed on time means finished by the due date, extension included.`, "Names are left out on purpose. Use the reference number to open the request in Privacy.", "Breach deadlines follow the 30-day assessment and, for UK or EU members, the 72-hour notice."],
  };
}
