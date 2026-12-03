// POST /api/clubs/{clubId}/registration-fees   public: the fees from the fee schedule for what a new member will do.
// Body { membershipRoleIds: string[], dateOfBirth: "YYYY-MM-DD", seasonYear?: "2027" }
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { rateLimitResponse } from "@/lib/rateLimit";
import { activeLists } from "@/lib/registration/clubLists";
import { loadLevels, payable, quoteFor, roleKind } from "@/lib/registration/fees";
import { loadOpenRegistration } from "@/lib/registration/openRegistration";

export async function POST(request: NextRequest, { params }: { params: Promise<{ clubId: string }> }) {
  const limited = rateLimitResponse(request, "registration-fees");
  if (limited) return limited;
  const key = decodeURIComponent((await params).clubId).trim();
  const b = (await request.json().catch(() => ({}))) as { membershipRoleIds?: unknown; dateOfBirth?: unknown; seasonYear?: unknown };
  const dob = String(b.dateOfBirth ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob) || Number.isNaN(Date.parse(dob))) return NextResponse.json({ error: "Enter your date of birth first." }, { status: 400 });
  const db = await getDatabase();
  const open = await loadOpenRegistration(db, key);
  const club = open.ok ? open.club : ((await db.collection("clubs").findOne({ $or: [{ id: key }, { slug: key }] })) as Record<string, unknown> | null);
  if (!club) return NextResponse.json({ error: open.ok ? "Club not found" : open.error }, { status: open.ok ? 404 : open.status === 404 ? 404 : 200 });
  const year = new Date().getFullYear();
  const season = /^\d{4}$/.test(String(b.seasonYear ?? "")) && Math.abs(Number(b.seasonYear) - year) <= 2 ? Number(b.seasonYear) : Number(open.ok ? open.seasonYear : year);
  const lists = await activeLists(db, String(club.id));
  const ids = Array.isArray(b.membershipRoleIds) ? b.membershipRoleIds.filter((x): x is string => typeof x === "string").slice(0, 10) : [];
  const kinds = ids.map((id) => roleKind(lists.membershipRole.find((o) => o.id === id)?.name ?? id));
  const q = quoteFor(await loadLevels(db, club), { kinds, dateOfBirth: dob, season });
  const all = payable(q, undefined);
  return NextResponse.json({ category: q.category, categoryLabel: q.categoryLabel, seasonYear: String(season), lines: q.lines, totalDollars: all.totalDollars });
}
