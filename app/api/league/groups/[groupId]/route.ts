/** DELETE /api/league/groups/[groupId] → leave a private group (the owner leaving closes it for everyone) */
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { getFanSession } from "@/lib/fan/session";
import { leaveGroup } from "@/lib/fantasy/boards";

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ groupId: string }> }): Promise<NextResponse> {
  const fan = await getFanSession();
  if (!fan) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  await leaveGroup(await getDatabase(), fan.fanId, (await params).groupId);
  return NextResponse.json({ ok: true });
}
