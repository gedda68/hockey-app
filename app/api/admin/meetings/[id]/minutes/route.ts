/**
 * GET /api/admin/meetings/[id]/minutes
 * The structured part of the minutes, ready to paste into the minutes document: meeting type, date and place, chair,
 * attendance and quorum, each election (position, nominees, method, who was elected, term start and end) and each
 * vacancy as its public reason only. Disciplinary details never appear here.
 */
import { NextRequest, NextResponse } from "next/server";
import { managerContext, MEETINGS, NOMINATIONS, RSVPS, VACANCIES } from "@/lib/meetings/server";
import { termEnd } from "@/lib/meetings/meetings";
import type { MeetingDoc, NominationDoc } from "@/lib/meetings/nominate";

export async function GET(_r: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const c = await managerContext();
    if ("error" in c) return c.error;
    const m = (await c.db.collection(MEETINGS).findOne({ meetingId: (await params).id, orgType: c.org.orgType, orgId: c.org.orgId }, { projection: { _id: 0 } })) as (MeetingDoc & { chair?: string; attendees?: { name: string }[]; apologies?: { name: string }[]; attendance?: number; quorum?: number; quorumConfirmed?: boolean; location?: string; results?: { positionId: string; title: string; method: string; elected: { name?: string; status: string }[] }[] }) | null;
    if (!m) return NextResponse.json({ error: "Meeting not found" }, { status: 404 });
    const [noms, replies, vacancies] = await Promise.all([
      c.db.collection(NOMINATIONS).find({ meetingId: m.meetingId, status: "active" }, { projection: { _id: 0 } }).toArray() as unknown as Promise<NominationDoc[]>,
      c.db.collection(RSVPS).aggregate([{ $match: { meetingId: m.meetingId } }, { $group: { _id: "$response", n: { $sum: 1 } } }]).toArray(),
      c.db.collection(VACANCIES).find({ orgType: c.org.orgType, orgId: c.org.orgId, vacatedOn: { $lte: new Date(m.meetingAt).toISOString().slice(0, 10) }, status: "open" }, { projection: { publicMinutes: 1, vacatedOn: 1, _id: 0 } }).toArray(),
    ]);
    const rs = Object.fromEntries(replies.map((r) => [r._id, r.n]));
    const on = new Date(m.meetingAt).toLocaleString("en-AU", { weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Australia/Brisbane" });
    const lines = [
      `${m.kind === "agm" ? "Annual General Meeting" : "Special meeting"}: ${m.title}`,
      `Date and place: ${on}${m.location ? `, ${m.location}` : ""}`,
      `Chair: ${m.chair || "(to be entered)"}`,
      `Attendance: ${m.attendance ?? 0} present (${rs.attending ?? 0} said they would attend, ${rs.apologies ?? 0} sent apologies). Quorum ${m.quorum ? `of ${m.quorum} ` : ""}${m.quorumConfirmed ? "confirmed" : "not yet confirmed"}.`,
      ...(m.attendees?.length ? [`Present: ${m.attendees.map((a) => a.name).sort().join(", ")}.`] : []),
      `Apologies: ${m.apologies?.length ? m.apologies.map((a) => a.name).sort().join(", ") : "none recorded"}.`,
      "",
      "Elections",
      ...(m.results ?? []).flatMap((r) => {
        const pos = m.positions.find((p) => p.positionId === r.positionId);
        const names = noms.filter((n) => n.positionId === r.positionId).map((n) => n.nomineeName).join(", ") || "none";
        const start = new Date(m.meetingAt).toISOString().slice(0, 10);
        const end = pos ? termEnd(m.meetingAt, pos) : "";
        return r.elected.length
          ? r.elected.filter((e) => e.status !== "failed").map((e) => `${r.title}: nominees ${names}; ${r.method}; ${e.name} elected, term ${start} to ${end}.`)
          : [`${r.title}: nominees ${names}; declared vacant.`];
      }),
      ...(m.results?.length ? [] : ["(Results have not been declared yet.)"]),
      "",
      "Vacancies",
      ...(vacancies.length ? vacancies.map((v) => `${v.publicMinutes} (from ${v.vacatedOn})`) : ["None recorded."]),
    ];
    return NextResponse.json({ lines, text: lines.join("\n") });
  } catch (e) {
    console.error("minutes extract error:", e);
    return NextResponse.json({ error: "Failed to build the minutes" }, { status: 500 });
  }
}
