/** lib/email/templates/shiftChanged.ts — a volunteer shift they signed up for has moved with its match, or no longer applies. */
import { APP_URL } from "@/lib/email/client";

export interface ShiftChangedOptions { name: string; clubName: string; label: string; kind: "moved" | "cancelled"; was: string; now?: string; location?: string }

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function buildShiftChangedEmail(o: ShiftChangedOptions): { subject: string; html: string; text: string } {
  const url = `${APP_URL.replace(/\/$/, "")}/admin/my-shifts`;
  const lines = o.kind === "moved"
    ? [`Hi ${o.name || "there"},`, `The ${o.label.toLowerCase()} shift you signed up for at ${o.clubName} has moved because the match changed.`, `Was: ${o.was}`, `Now: ${o.now}${o.location ? ` at ${o.location}` : ""}`, "If the new time doesn't suit you, open My shifts and ask for cover."]
    : [`Hi ${o.name || "there"},`, `The ${o.label.toLowerCase()} shift you signed up for at ${o.clubName} (${o.was}) is no longer needed because the match isn't on that day.`, "You don't need to do anything. If it is rescheduled, the club will put a new shift up."];
  const title = o.kind === "moved" ? `Shift time changed: ${o.label}` : `Shift cancelled: ${o.label}`;
  return {
    subject: title,
    html: `<div style="font-family:Arial,sans-serif;max-width:520px;color:#334155"><h2 style="color:#06054e;margin:0 0 8px">${esc(title)}</h2>${lines.map((l) => `<p>${esc(l)}</p>`).join("")}<p><a href="${esc(url)}" style="background:#14b8a6;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold;display:inline-block">Open My shifts</a></p></div>`,
    text: `${lines.join("\n\n")}\n\nMy shifts: ${url}`,
  };
}
