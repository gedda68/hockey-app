/**
 * POST /api/admin/meetings/[id]/results
 *   { results: [{ positionId, method: "unopposed" | "ballot" | "floor" | "vacant", electedIds: ["MBR-…"], voteCounts?: {memberId: n} }] }
 * The Returning Officer's declared results. Each elected person is invited to the role (they accept it as usual) with a
 * term that ends at the close of the AGM in the final year, or at the end of the vacated term for a casual fill.
 * A returning holder has their term extended. Positions nobody filled are recorded as vacant for a special meeting.
 */
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { NextRequest, NextResponse } from "next/server";
import { managerContext, MEETINGS, NOMINATIONS, POSITION_TERMS, VACANCIES, newId } from "@/lib/meetings/server";
import { isValid, type MeetingDoc, type NominationDoc } from "@/lib/meetings/nominate";
import { termEnd, electionOrder, type ElectionMethod } from "@/lib/meetings/meetings";
import { createAppointment } from "@/lib/access/createAppointment";

type Ctx = { params: Promise<{ id: string }> };
type Row = { positionId?: string; method?: ElectionMethod; electedIds?: string[]; voteCounts?: Record<string, number> };

async function POST_handler(request: NextRequest, { params }: Ctx) {
  try {
    const c = await managerContext();
    if ("error" in c) return c.error;
    const meeting = (await c.db.collection(MEETINGS).findOne({ meetingId: (await params).id, orgType: c.org.orgType, orgId: c.org.orgId }, { projection: { _id: 0 } })) as MeetingDoc | null;
    if (!meeting) return NextResponse.json({ error: "Meeting not found" }, { status: 404 });
    if (meeting.resultsDeclaredAt) return NextResponse.json({ error: "Results were already declared" }, { status: 409 });
    if (meeting.status !== "noticed") return NextResponse.json({ error: "Send the meeting notice before declaring results" }, { status: 409 });
    const b = (await request.json().catch(() => null)) as { results?: Row[] } | null;
    if (!b || !Array.isArray(b.results) || b.results.length === 0) return NextResponse.json({ error: "Enter at least one result" }, { status: 400 });

    const noms = (await c.db.collection(NOMINATIONS).find({ meetingId: meeting.meetingId }).toArray()) as unknown as NominationDoc[];
    const by = { access: c.access, isSuperAdmin: c.isSuper, memberId: c.me, name: c.session.name };
    const ordered = electionOrder(meeting.positions);
    const out: { positionId: string; title: string; method: string; elected: { memberId: string; name?: string; status: string; error?: string }[] }[] = [];

    for (const pos of ordered) {
      const row = b.results.find((r) => r.positionId === pos.positionId);
      if (!row) continue;
      const ids = [...new Set((row.electedIds ?? []).map(String))];
      if (ids.length > pos.seats) return NextResponse.json({ error: `${pos.title}: only ${pos.seats} seat(s)` }, { status: 400 });
      const method: ElectionMethod = ids.length === 0 ? "vacant" : (row.method ?? "unopposed");
      const result = { positionId: pos.positionId, title: pos.title, method, elected: [] as { memberId: string; name?: string; status: string; error?: string }[] };
      for (const id of ids) {
        const n = noms.find((x) => x.positionId === pos.positionId && x.nomineeId === id && isValid(x));
        if (!n) { result.elected.push({ memberId: id, status: "failed", error: "Not a valid nominee for this position" }); continue; }
        const end = termEnd(meeting.meetingAt, pos);
        const holding = await c.db.collection("members").findOne({ memberId: id, roleHoldings: { $elemMatch: { roleKey: pos.roleKey, orgId: meeting.orgId, status: { $in: [null, "active"] } } } }, { projection: { memberId: 1 } });
        let status = "invited";
        if (holding) {
          // Returning holder: carry the role on to the new term.
          await c.db.collection("members").updateOne(
            { memberId: id },
            { $set: { "roleHoldings.$[h].expiresAt": new Date(end + "T23:59:59.000Z").toISOString(), "roleHoldings.$[h].termLabel": meeting.title } },
            { arrayFilters: [{ "h.roleKey": pos.roleKey, "h.orgId": meeting.orgId }] },
          );
          status = "re-elected";
        } else {
          const r = await createAppointment(c.db, by, { roleKey: pos.roleKey, memberId: id }, { termLabel: meeting.title, expiresAt: end, fromMeeting: true });
          if (!r.ok) { result.elected.push({ memberId: id, name: n.nomineeName, status: "failed", error: r.error }); continue; }
        }
        await c.db.collection(POSITION_TERMS).updateMany(
          { orgId: meeting.orgId, roleKey: pos.roleKey, memberId: { $ne: id }, endDate: null, scheduledEndDate: { $lte: new Date(new Date(meeting.meetingAt).getTime() + 86_400_000).toISOString() } },
          { $set: { endDate: meeting.meetingAt, endReason: "TERM_EXPIRED" } },
        );
        await c.db.collection(POSITION_TERMS).insertOne({
          termId: newId("TRM"), orgType: meeting.orgType, orgId: meeting.orgId, roleKey: pos.roleKey, positionId: pos.positionId, memberId: id, memberName: n.nomineeName,
          startDate: meeting.meetingAt, scheduledEndDate: new Date(end + "T23:59:59.000Z").toISOString(), endDate: null,
          appointedAt: meeting.meetingId, method, isCasualVacancyFill: !!pos.remainderEnds, endReason: null, createdAt: new Date().toISOString(), createdBy: c.me,
        });
        if (pos.vacancyId) await c.db.collection(VACANCIES).updateOne({ vacancyId: pos.vacancyId }, { $set: { status: "filled", filledAt: new Date().toISOString(), filledByMeetingId: meeting.meetingId, filledById: id } });
        result.elected.push({ memberId: id, name: n.nomineeName, status });
      }
      out.push(result);
    }

    await c.db.collection(MEETINGS).updateOne({ meetingId: meeting.meetingId }, { $set: {
      status: "held", resultsDeclaredAt: new Date().toISOString(), declaredBy: c.me,
      results: out.map((r) => ({ ...r, voteCounts: b.results!.find((x) => x.positionId === r.positionId)?.voteCounts ?? null })),
    } });
    return NextResponse.json({ ok: true, results: out, vacant: out.filter((r) => r.method === "vacant" || r.elected.some((e) => e.status === "failed")).length });
  } catch (e) {
    console.error("meeting results error:", e);
    return NextResponse.json({ error: "Failed to record the results" }, { status: 500 });
  }
}
export const POST = auditedRoute(POST_handler);
