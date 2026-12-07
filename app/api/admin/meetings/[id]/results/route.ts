/**
 * POST /api/admin/meetings/[id]/results
 *   { results: [{ positionId, method: "unopposed" | "ballot" | "floor" | "vacant", electedIds: ["MBR-…"], voteCounts?: {memberId: n} }] }
 * The Returning Officer's declared results. Each elected person is invited to the role (they accept it as usual) with a
 * term that ends at the close of the AGM in the final year, or at the end of the vacated term for a casual fill.
 * A returning holder has their term extended. Positions nobody filled are recorded as vacant for a special meeting.
 */
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { NextRequest, NextResponse } from "next/server";
import { managerContext, MEETINGS, NOMINATIONS } from "@/lib/meetings/server";
import { isValid, type MeetingDoc, type NominationDoc } from "@/lib/meetings/nominate";
import { electionOrder, type ElectionMethod } from "@/lib/meetings/meetings";
import { electPerson } from "@/lib/meetings/elect";

type Ctx = { params: Promise<{ id: string }> };
type Row = { positionId?: string; method?: ElectionMethod; electedIds?: string[]; voteCounts?: Record<string, number> };

async function POST_handler(request: NextRequest, { params }: Ctx) {
  const areaDenied = await areaGuard("comms", "POST");
  if (areaDenied) return areaDenied;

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
    const out: { positionId: string; title: string; method: string; elected: { memberId: string; nominationId?: string; name?: string; status: string; error?: string }[] }[] = [];

    for (const pos of ordered) {
      const row = b.results.find((r) => r.positionId === pos.positionId);
      if (!row) continue;
      const ids = [...new Set((row.electedIds ?? []).map(String))];
      if (ids.length > pos.seats) return NextResponse.json({ error: `${pos.title}: only ${pos.seats} seat(s)` }, { status: 400 });
      const method: ElectionMethod = ids.length === 0 ? "vacant" : (row.method ?? "unopposed");
      const result = { positionId: pos.positionId, title: pos.title, method, elected: [] as { memberId: string; nominationId?: string; name?: string; status: string; error?: string }[] };
      for (const id of ids) {
        // A nominee who isn't a member yet is chosen as "nom:<nominationId>"; they get the role once they have joined.
        const n = noms.find((x) => x.positionId === pos.positionId && isValid(x) && (id.startsWith("nom:") ? `nom:${x.nominationId}` === id : x.nomineeId === id));
        if (!n) { result.elected.push({ memberId: id, status: "failed", error: "Not a valid nominee for this position" }); continue; }
        if (!n.nomineeId) { result.elected.push({ memberId: "", nominationId: n.nominationId, name: n.nomineeName, status: "needs-membership" }); continue; }
        const r = await electPerson(c.db, by, c.me, meeting, pos, n.nomineeId, n.nomineeName, method);
        result.elected.push(r.status === "failed" ? { memberId: id, name: n.nomineeName, status: "failed", error: r.error } : { memberId: id, name: n.nomineeName, status: r.status });
      }
      out.push(result);
    }

    await c.db.collection(MEETINGS).updateOne({ meetingId: meeting.meetingId }, { $set: {
      status: "held", resultsDeclaredAt: new Date().toISOString(), declaredBy: c.me,
      results: out.map((r) => ({ ...r, voteCounts: b.results!.find((x) => x.positionId === r.positionId)?.voteCounts ?? null })),
    } });
    return NextResponse.json({ ok: true, results: out, vacant: out.filter((r) => r.method === "vacant" || r.elected.some((e) => e.status === "failed")).length, needMembership: out.flatMap((r) => r.elected).filter((e) => e.status === "needs-membership").length });
  } catch (e) {
    console.error("meeting results error:", e);
    return NextResponse.json({ error: "Failed to record the results" }, { status: 500 });
  }
}
export const POST = auditedRoute(POST_handler);
