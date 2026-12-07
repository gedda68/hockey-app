// POST /api/admin/accounts/org-admins — super admin only. Creates an administrator login for every association
// and club that has none. Returns the temporary passwords ONCE; they are not stored in readable form.
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { requireAccountAdmin } from "@/lib/auth/accountServer";
import { ensureOrgAdmins } from "@/lib/auth/orgAdmins";

export async function POST(request: NextRequest) {
  const db = await getDatabase();
  const ctx = await requireAccountAdmin(db);
  if (ctx instanceof NextResponse) return ctx;
  if (ctx.actor.role !== "super-admin") return NextResponse.json({ error: "Only a super admin can do this." }, { status: 403 });
  const body = await request.json().catch(() => ({}));
  const result = await ensureOrgAdmins(db, ctx.actor, { dryRun: body.dryRun === true });
  return NextResponse.json({ ...result, dryRun: body.dryRun === true });
}
