// lib/officiating/myMatch.ts
// An umpire's own page for one match: what they need on the day, from their side. Pure; the route loads the pieces.
import { buildCalendar } from "@/lib/calendar/ics";
import { matchStatus } from "@/lib/calendar/matchEntry";
import { reportDueFrom, reportState, type ReportState } from "@/lib/officiating/matchReport";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export interface MyMatchView {
  fixtureId: string; competition: string; round: number | null; scheduledStart: string | null; status: string;
  home: string; away: string; venue: string; address: string; pitch: string;
  me: { umpireType: string; allocationStatus: string; standby: boolean };
  others: { name: string; umpireType: string; standby: boolean }[];
  pay: { amountCents: number | null; currency: string; status: string }[];
  report: { state: ReportState; dueAt: string | null };
  calendar: string | null;
}

/** The venue's single line for a map or calendar: name, then address when there is one. */
export const venueLine = (venue: string, address: string) => [venue, address].filter(Boolean).join(", ");

export function buildMyMatch(o: {
  fixture: Doc; mySlot: Doc; teamName: (id: string) => string; umpireName: (id: string) => string; competition: string;
  payLines: Doc[]; report: object | null; pitchLabel?: string; address?: string; url?: string; now?: Date;
}): MyMatchView {
  const f = o.fixture;
  const venue = String(f.venueName ?? "").trim();
  const address = String(o.address ?? "").trim();
  const home = o.teamName(String(f.homeTeamId ?? "")), away = o.teamName(String(f.awayTeamId ?? ""));
  const scheduledStart = typeof f.scheduledStart === "string" ? f.scheduledStart : f.scheduledStart ? new Date(f.scheduledStart).toISOString() : null;
  const start = scheduledStart ? new Date(scheduledStart) : null;
  const myId = String(o.mySlot.umpireId);
  const due = reportDueFrom(scheduledStart);
  const calendar = start && !Number.isNaN(start.getTime())
    ? buildCalendar({
        name: `${home} v ${away}`, now: o.now ?? new Date(),
        items: [{ uid: `umpire-${f.fixtureId}-${myId}`, title: `Umpire: ${home} v ${away}`, start, end: new Date(start.getTime() + 90 * 60_000), location: venueLine(venue, address) || undefined, description: [o.mySlot.umpireType, f.round != null ? `Round ${f.round}` : "", o.competition].filter(Boolean).join(" · "), url: o.url, status: matchStatus(f.status), alarmMinutes: 90 }],
      })
    : null;
  return {
    fixtureId: String(f.fixtureId), competition: o.competition, round: typeof f.round === "number" ? f.round : null, scheduledStart, status: String(f.status ?? ""),
    home, away, venue, address, pitch: o.pitchLabel ?? "",
    me: { umpireType: String(o.mySlot.umpireType ?? ""), allocationStatus: String(o.mySlot.allocationStatus ?? "assigned"), standby: Boolean(o.mySlot.isStandby) },
    others: ((f.umpires ?? []) as Doc[]).filter((s) => s?.umpireId && String(s.umpireId) !== myId && s.allocationStatus !== "declined")
      .map((s) => ({ name: o.umpireName(String(s.umpireId)), umpireType: String(s.umpireType ?? ""), standby: Boolean(s.isStandby) })),
    pay: o.payLines.map((l) => ({ amountCents: typeof l.amountCents === "number" ? l.amountCents : null, currency: String(l.currency ?? "AUD"), status: String(l.status ?? "pending") })),
    report: { state: reportState({ scheduledStart, report: o.report, now: (o.now ?? new Date()).getTime() }), dueAt: due != null ? new Date(due).toISOString() : null },
    calendar,
  };
}
