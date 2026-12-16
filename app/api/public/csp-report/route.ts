// POST /api/public/csp-report — where browsers send content-security-policy violation reports (the policy is report-only).
// Each report becomes one log line: which rule, and the host of what would have been blocked. Nothing is stored.

import { NextRequest, NextResponse } from "next/server";
import { parseCspReports } from "@/lib/security/cspReport";

export async function POST(request: NextRequest) {
  try {
    const text = await request.text();
    if (text.length > 20_000) return new NextResponse(null, { status: 413 });
    let body: unknown = null;
    try { body = JSON.parse(text); } catch { /* not a report */ }
    for (const l of parseCspReports(body)) console.warn(`[csp] ${l.directive} would block ${l.blocked}`);
  } catch {
    // A report that can't be read is dropped; the browser doesn't retry or care.
  }
  return new NextResponse(null, { status: 204 });
}
