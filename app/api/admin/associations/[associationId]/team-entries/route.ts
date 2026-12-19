/**
 * Association side: review team entries.
 *   GET   ?seasonCompetitionId=&status=   → entries for this association's competitions, with the club's name
 *   PATCH { entryIds: string[], decision, note? } does the same for several entries at once (up to 100).
 *   PATCH { entryId, decision: "approve" | "decline" | "waitlist", note?, divisionId? }
 *         Approving places the team in the division and invoices the club the entry fee. Declining or waitlisting needs a reason.
 */
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { requireAnyPermission, requireResourceAccess } from "@/lib/auth/middleware";
import { ENTRIES, decideEntry, type Decision } from "@/lib/teamEntries";

type Params = { params: Promise<{ associationId: string }> };
const PERMS = ["competitions.manage", "competitions.fixtures"] as const;

export async function GET(request: NextRequest, { params }: Params): Promise<NextResponse> {
  try {
    const areaDenied = await areaGuard("competitions", "GET");
    if (areaDenied) return areaDenied;
    const { response } = await requireAnyPermission(request, [...PERMS]);
    if (response) return response;
    const { associationId } = await params;
    const scope = await requireResourceAccess(request, "association", associationId);
    if (scope.response) return scope.response;
    const sp = new URL(request.url).searchParams;
    const q: Record<string, unknown> = { associationId };
    if (sp.get("seasonCompetitionId")) q.seasonCompetitionId = sp.get("seasonCompetitionId");
    if (sp.get("status")) q.status = sp.get("status");
    const db = await getDatabase();
    const entries = await db.collection(ENTRIES).find(q, { projection: { _id: 0 } }).sort({ submittedAt: -1 }).limit(300).toArray();
    const clubIds = [...new Set(entries.map((e) => String(e.clubId)))];
    const clubs = clubIds.length ? await db.collection("clubs").find({ $or: [{ id: { $in: clubIds } }, { clubId: { $in: clubIds } }] }, { projection: { id: 1, clubId: 1, name: 1 } }).toArray() : [];
    const name = new Map<string, string>();
    for (const c of clubs) { if (c.id) name.set(String(c.id), String(c.name)); if (c.clubId) name.set(String(c.clubId), String(c.name)); }
    return NextResponse.json({ entries: entries.map((e) => ({ ...e, clubName: name.get(String(e.clubId)) ?? String(e.clubId) })) });
  } catch (e) {
    console.error("team-entries (association) GET error:", e);
    return NextResponse.json({ error: "Failed to load" }, { status: 500 });
  }
}

async function PATCH_handler(request: NextRequest, { params }: Params): Promise<NextResponse> {
  const areaDenied = await areaGuard("competitions", "PATCH");
  if (areaDenied) return areaDenied;
  try {
    const { user, response } = await requireAnyPermission(request, [...PERMS]);
    if (response) return response;
    const { associationId } = await params;
    const scope = await requireResourceAccess(request, "association", associationId);
    if (scope.response) return scope.response;
    const b = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const decision = String(b?.decision ?? "") as Decision;
    if (!["approve", "decline", "waitlist"].includes(decision)) return NextResponse.json({ error: "Choose approve, decline or waitlist" }, { status: 400 });
    const db = await getDatabase();
    const ids = Array.isArray(b?.entryIds) ? (b.entryIds as unknown[]).map(String).slice(0, 100) : [];
    if (ids.length) {
      // Bulk: the same decision for each entry; one failure doesn't stop the rest.
      const results: { entryId: string; ok: boolean; error?: string; invoiceId?: string | null }[] = [];
      for (const entryId of ids) {
        const one = await decideEntry(db, { associationId, entryId, decision, note: String(b?.note ?? ""), by: String(user.userId ?? "") });
        results.push(one.ok ? { entryId, ok: true, invoiceId: one.invoiceId ?? null } : { entryId, ok: false, error: one.error });
      }
      return NextResponse.json({ results, done: results.filter((x) => x.ok).length, failed: results.filter((x) => !x.ok).length });
    }
    const r = await decideEntry(db, { associationId, entryId: String(b?.entryId ?? ""), decision, note: String(b?.note ?? ""), divisionId: b?.divisionId ? String(b.divisionId) : undefined, by: String(user.userId ?? "") });
    return r.ok ? NextResponse.json({ status: r.status, invoiceId: r.invoiceId ?? null }) : NextResponse.json({ error: r.error }, { status: r.status });
  } catch (e) {
    console.error("team-entries (association) PATCH error:", e);
    return NextResponse.json({ error: "Failed to save" }, { status: 500 });
  }
}

export const PATCH = auditedRoute(PATCH_handler);
