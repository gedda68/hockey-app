// GET /api/member/chat/contacts?q= — people I can message or add to a group (already share a chat with me, 16 or over).

import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { contactList } from "@/lib/chat/contacts";
import { chatMemberId, noAuth } from "@/lib/chat/server";

export async function GET(request: NextRequest) {
  const me = await chatMemberId();
  if (!me) return noAuth();
  try {
    const q = request.nextUrl.searchParams.get("q") ?? "";
    return NextResponse.json({ contacts: await contactList(await getDatabase(), me, q.slice(0, 60)) }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("GET chat contacts:", e);
    return NextResponse.json({ error: "Couldn't load contacts" }, { status: 500 });
  }
}
