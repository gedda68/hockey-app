// GET /api/public/tickets/{code}/wallet/{apple|google|samsung}
// apple: a .pkpass file. google and samsung: a redirect to the wallet's "add" page. 501 when that wallet isn't set up.
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { TICKETS } from "@/lib/shop/server";
import { applePass, googleSaveUrl, samsungSaveUrl, ticketUrl, walletSupport, type Ticket } from "@/lib/shop/tickets";

export async function GET(request: NextRequest, { params }: { params: Promise<{ code: string; kind: string }> }) {
  const { code, kind } = await params;
  if (!/^[A-Za-z0-9_-]{22}$/.test(code) || !["apple", "google", "samsung"].includes(kind)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const t = (await (await getDatabase()).collection(TICKETS).findOne({ code })) as unknown as Ticket | null;
  if (!t || t.status === "void") return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!walletSupport()[kind as "apple" | "google" | "samsung"]) return NextResponse.json({ error: "That wallet isn't set up yet." }, { status: 501 });
  const url = ticketUrl(request.nextUrl.origin, code);
  try {
    if (kind === "apple") return new NextResponse(new Uint8Array(await applePass(t, url)), { headers: { "Content-Type": "application/vnd.apple.pkpass", "Content-Disposition": `attachment; filename="ticket-${t.ticketId}.pkpass"` } });
    if (kind === "google") return NextResponse.redirect(await googleSaveUrl(t, url, request.nextUrl.origin));
    return NextResponse.redirect(await samsungSaveUrl(t, url));
  } catch (e) {
    console.error(`wallet ${kind} error:`, e);
    return NextResponse.json({ error: "Couldn't make the wallet pass." }, { status: 500 });
  }
}
