// GET /api/public/tickets/{code}/qr[?format=png]   the ticket's QR code (SVG by default).
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { TICKETS } from "@/lib/shop/server";
import { qrPng, qrSvg, ticketUrl } from "@/lib/shop/tickets";

export async function GET(request: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!/^[A-Za-z0-9_-]{22}$/.test(code) || !(await (await getDatabase()).collection(TICKETS).findOne({ code }, { projection: { _id: 1 } }))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const url = ticketUrl(request.nextUrl.origin, code);
  const headers = { "Cache-Control": "private, max-age=3600" };
  if (request.nextUrl.searchParams.get("format") === "png") return new NextResponse(new Uint8Array(await qrPng(url)), { headers: { ...headers, "Content-Type": "image/png" } });
  return new NextResponse(await qrSvg(url), { headers: { ...headers, "Content-Type": "image/svg+xml" } });
}
