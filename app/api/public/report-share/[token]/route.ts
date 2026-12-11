// A saved report opened by its private link: view only, one report, until the link expires or is switched off.
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { rateLimitResponse } from "@/lib/rateLimit";
import { openShare } from "@/lib/insights/share";

export async function GET(request: NextRequest, ctx: { params: Promise<{ token: string }> }) {
  const limited = rateLimitResponse(request, "report-share");
  if (limited) return limited;
  const { token } = await ctx.params;
  const r = await openShare(await getDatabase(), token);
  if (!r) return NextResponse.json({ error: "This link has expired or been switched off" }, { status: 404, headers: { "Cache-Control": "no-store" } });
  return NextResponse.json(r, { headers: { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" } });
}
