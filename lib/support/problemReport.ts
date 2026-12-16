// lib/support/problemReport.ts
// "Report a problem": what a report holds, how it is cleaned, and the email admins get. Pure.
import { z } from "zod";

export const PROBLEM_REPORTS = "problem_reports";
export const KINDS = ["broken", "slow", "wrong", "other"] as const;
export const KIND_LABEL: Record<(typeof KINDS)[number], string> = { broken: "Something is broken", slow: "Something is slow", wrong: "Something looks wrong", other: "Something else" };
export const STATUSES = ["new", "seen", "resolved"] as const;
export type ProblemStatus = (typeof STATUSES)[number];

export const ProblemInput = z.object({
  kind: z.enum(KINDS).default("other"),
  message: z.string().trim().min(5, "Tell us a little about what went wrong").max(2000),
  path: z.string().max(500).optional(),
  contactOk: z.boolean().optional(),
  clubId: z.string().trim().max(80).optional(),
  associationId: z.string().trim().max(80).optional(),
});

/** The page the person was on, as a path only: no host, no query string and no fragment, which can carry tokens or names. */
export function cleanPath(raw: unknown): string {
  const s = String(raw ?? "").trim();
  if (!s) return "";
  let p = s;
  try { p = s.startsWith("/") ? s : new URL(s).pathname; } catch { return ""; }
  p = p.split("?")[0].split("#")[0];
  return p.startsWith("/") ? p.slice(0, 200) : "";
}

/** A short browser/device description, without the long identifying tail. */
export function cleanAgent(raw: unknown): string {
  return String(raw ?? "").replace(/[^\x20-\x7E]/g, "").slice(0, 160);
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

export function reportEmail(r: { kind: keyof typeof KIND_LABEL; message: string; path: string; by?: string; scopeName?: string }, url: string): { subject: string; html: string; text: string } {
  const label = KIND_LABEL[r.kind] ?? KIND_LABEL.other;
  const lines = [`${label}${r.scopeName ? ` (${r.scopeName})` : ""}`, r.path ? `Page: ${r.path}` : "", r.by ? `From: ${r.by}` : "From: someone not signed in", "", r.message, "", `See all reports: ${url}`].filter((l, i) => l !== "" || i > 2);
  return {
    subject: `Problem reported: ${label}`,
    text: lines.join("\n"),
    html: `<p><strong>${esc(label)}</strong>${r.scopeName ? ` (${esc(r.scopeName)})` : ""}</p>${r.path ? `<p>Page: ${esc(r.path)}</p>` : ""}<p>${r.by ? `From: ${esc(r.by)}` : "From someone not signed in"}</p><p style="white-space:pre-wrap">${esc(r.message)}</p><p><a href="${esc(url)}">See all reports</a></p>`,
  };
}
