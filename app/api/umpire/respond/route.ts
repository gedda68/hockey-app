/**
 * GET  /api/umpire/respond?token=...&action=accept|decline  → shows a confirmation page. Changes nothing.
 * POST /api/umpire/respond  (form: token, action)           → records the response.
 *
 * Token-based accept/decline for officials who are assigned via email link.
 * This is intentionally unauthenticated (possession of the token is the auth).
 * The link only ever opens a confirmation page: mail scanners and link previews fetch links with GET,
 * and those must not accept or decline an assignment on the umpire's behalf.
 *
 * It updates both:
 * - `umpire_assignments` (source of truth for token + audit)
 * - `league_fixtures.umpires[slotIndex]` (existing read paths)
 */

import { NextRequest, NextResponse } from "next/server";
import clientPromise, { getDatabaseName } from "@/lib/mongodb";
import { mergeUmpireSlotAllocationStatus } from "@/lib/member/umpireSelfService";

const ASSIGNMENTS_COL = "umpire_assignments";
const FIXTURES_COL = "league_fixtures";

const HTML_HEADERS = {
  "Content-Type": "text/html; charset=utf-8",
  // The token is in the URL: keep it out of caches, referrers and search indexes.
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
};

function page(title: string, body: string, status = 200) {
  return new NextResponse(htmlPage(title, body), { status, headers: HTML_HEADERS });
}

function htmlPage(title: string, body: string) {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(title)}</title>
  </head>
  <body style="font-family: Arial, sans-serif; background:#f1f5f9; margin:0; padding:40px 16px;">
    <div style="max-width:680px;margin:0 auto;background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:28px 24px;box-shadow:0 4px 24px rgba(0,0,0,0.06);">
      <h1 style="margin:0 0 10px;color:#0f172a;font-size:20px;">${escapeHtml(title)}</h1>
      <div style="color:#334155;font-size:14px;line-height:1.55;">${body}</div>
    </div>
  </body>
</html>`;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

type Loaded =
  | { response: NextResponse }
  | { assignment: Record<string, unknown>; db: Awaited<ReturnType<typeof getDb>> };

async function getDb() {
  const client = await clientPromise;
  return client.db(getDatabaseName());
}

function parseAction(v: unknown): "accept" | "decline" | null {
  return v === "accept" || v === "decline" ? v : null;
}

/** Validates the token and returns the assignment, or the error page to show. */
async function loadAssignment(token: string): Promise<Loaded> {
  if (!token || token.length !== 64) {
    return { response: page("Invalid link", "<p>This response link is invalid.</p>", 400) };
  }
  const db = await getDb();
  const assignment = (await db.collection(ASSIGNMENTS_COL).findOne({
    responseToken: token,
  })) as Record<string, unknown> | null;
  if (!assignment) {
    return {
      response: page(
        "Link not found",
        "<p>This response link may have already been used or replaced by a newer assignment.</p>",
        404,
      ),
    };
  }
  const expMs = Date.parse(String(assignment.tokenExpiresAt ?? ""));
  if (!Number.isFinite(expMs) || expMs < Date.now()) {
    return { response: page("Link expired", "<p>This response link has expired.</p>", 410) };
  }
  const slotIndex = Number(assignment.slotIndex ?? -999);
  if (
    !String(assignment.fixtureId ?? "") ||
    !String(assignment.seasonCompetitionId ?? "") ||
    !Number.isInteger(slotIndex) || slotIndex < 0 ||
    !String(assignment.umpireId ?? "")
  ) {
    return {
      response: page(
        "Invalid assignment",
        "<p>This assignment record is incomplete. Please contact your officiating coordinator.</p>",
        500,
      ),
    };
  }
  return { assignment, db };
}

// ── GET: confirmation page only ──────────────────────────────────────────────
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const token = searchParams.get("token")?.trim() || "";
  const action = parseAction(searchParams.get("action")?.trim());
  if (token.length === 64 && !action) {
    return page("Invalid action", "<p>This response link is invalid.</p>", 400);
  }

  const loaded = await loadAssignment(token);
  if ("response" in loaded) return loaded.response;
  const { assignment, db } = loaded;

  // Describe the match so the umpire knows what they are confirming (best-effort).
  let detail = "";
  try {
    const fx = (await db.collection(FIXTURES_COL).findOne({
      fixtureId: String(assignment.fixtureId),
      seasonCompetitionId: String(assignment.seasonCompetitionId),
    })) as Record<string, unknown> | null;
    if (fx) {
      const when = fx.scheduledStart ? new Date(String(fx.scheduledStart)).toLocaleString("en-AU", { timeZone: "Australia/Brisbane", dateStyle: "full", timeStyle: "short" }) : "";
      const parts = [fx.round != null ? `Round ${fx.round}` : "", when, fx.venueName ? String(fx.venueName) : ""].filter(Boolean);
      if (parts.length) detail = `<p style="margin:0 0 14px;font-weight:bold;">${escapeHtml(parts.join(" · "))}</p>`;
    }
  } catch {
    /* the confirmation still works without the match details */
  }

  const current = String(assignment.allocationStatus ?? "assigned");
  const note = current === "accepted" || current === "declined"
    ? `<p style="margin:0 0 14px;color:#64748b;">You have currently <strong>${current}</strong> this assignment. You can change your response below.</p>`
    : "";
  const btn = (value: "accept" | "decline", label: string, primary: boolean) =>
    `<button type="submit" name="action" value="${value}" style="cursor:pointer;border:0;border-radius:10px;padding:12px 22px;font-size:14px;font-weight:bold;margin-right:10px;${
      primary ? "background:#06054e;color:#fff;" : "background:#e2e8f0;color:#0f172a;"
    }">${label}</button>`;
  return page(
    "Your match assignment",
    `${detail}${note}<p style="margin:0 0 16px;">Please confirm your response.</p>
     <form method="POST" action="/api/umpire/respond">
       <input type="hidden" name="token" value="${escapeHtml(token)}" />
       ${btn("accept", "Accept", action === "accept")}${btn("decline", "Decline", action === "decline")}
     </form>`,
  );
}

// ── POST: record the response ────────────────────────────────────────────────
export async function POST(request: NextRequest) {
  let token = "";
  let action: "accept" | "decline" | null = null;
  try {
    const form = await request.formData();
    token = String(form.get("token") ?? "").trim();
    action = parseAction(String(form.get("action") ?? "").trim());
  } catch {
    return page("Invalid request", "<p>This response could not be read. Please use the link in your email.</p>", 400);
  }
  if (token.length === 64 && !action) {
    return page("Invalid action", "<p>This response link is invalid.</p>", 400);
  }

  const loaded = await loadAssignment(token);
  if ("response" in loaded) return loaded.response;
  const { assignment, db } = loaded;
  if (!action) return page("Invalid action", "<p>This response link is invalid.</p>", 400);

  const fixtureId = String(assignment.fixtureId);
  const seasonCompetitionId = String(assignment.seasonCompetitionId);
  const slotIndex = Number(assignment.slotIndex);
  const umpireId = String(assignment.umpireId);
  const nowIso = new Date().toISOString();
  const newStatus = action === "accept" ? "accepted" : "declined";

  // Idempotency: if already in the requested state, just show success.
  const currentStatus = String(assignment.allocationStatus ?? "assigned");
  if (currentStatus === newStatus) {
    const msg = newStatus === "accepted" ? "You have already accepted this assignment." : "You have already declined this assignment.";
    return page("Response recorded", `<p>${escapeHtml(msg)}</p>`);
  }

  const set: Record<string, unknown> = { allocationStatus: newStatus, updatedAt: nowIso };
  if (newStatus === "accepted") set.dateAccepted = nowIso;
  if (newStatus === "declined") set.dateDeclined = nowIso;
  await db.collection(ASSIGNMENTS_COL).updateOne({ responseToken: token }, { $set: set });

  // Update fixture slot (best-effort; keep assignment as source of truth)
  const fixture = (await db.collection(FIXTURES_COL).findOne({
    fixtureId,
    seasonCompetitionId,
  })) as Record<string, unknown> | null;
  const fixtureUmpires = (fixture as { umpires?: unknown[] } | null)?.umpires;
  if (fixture && Array.isArray(fixtureUmpires)) {
    const umpires = [...fixtureUmpires];
    if (slotIndex < umpires.length) {
      const slot = umpires[slotIndex] as Record<string, unknown>;
      const uid = slot?.umpireId != null ? String(slot.umpireId) : "";
      if (uid === umpireId) {
        umpires[slotIndex] = mergeUmpireSlotAllocationStatus(slot, newStatus, nowIso);
        await db.collection(FIXTURES_COL).updateOne(
          { fixtureId, seasonCompetitionId },
          { $set: { umpires, updatedAt: nowIso, updatedBy: "umpire-token" } },
        );
      }
    }
  }

  const okMsg = newStatus === "accepted"
    ? "Thanks — you have accepted this assignment."
    : "Thanks — you have declined this assignment.";
  return page("Response recorded", `<p>${escapeHtml(okMsg)}</p>`);
}
