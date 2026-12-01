// GET /api/payments/paypal/return?attempt=ATT-...   where PayPal sends the payer back after approving. Takes the money,
// marks the payments paid, and sends the payer on to the page they started from.
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { finishPayPal } from "@/lib/payments/server";

export async function GET(request: NextRequest) {
  const attempt = request.nextUrl.searchParams.get("attempt") ?? "";
  try {
    const r = await finishPayPal(await getDatabase(), attempt);
    const to = r.ok ? r.returnPath : "/";
    const path = /^\/[^/\\]/.test(to) || to === "/" ? to : "/"; // only ever back to a page on this site
    const url = new URL(path, request.nextUrl.origin);
    url.searchParams.set(r.ok ? "paid" : "payment_error", r.ok ? "1" : r.error);
    return NextResponse.redirect(url);
  } catch (e) {
    console.error("paypal return error:", e);
    return NextResponse.redirect(new URL("/?payment_error=PayPal", request.nextUrl.origin));
  }
}
