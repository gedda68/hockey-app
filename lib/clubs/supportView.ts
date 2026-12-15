// lib/clubs/supportView.ts
// The club support view: one read-only picture of a club for association staff who are helping it.
// The checklist is pure; the loader gathers the club's facts, admins and recent changes.

import type { Db } from "mongodb";
import { loadClubFacts } from "@/lib/clubs/dashboardServer";
import type { ClubFacts } from "@/lib/clubs/dashboard";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export type SetupCheck = { id: string; label: string; done: boolean; fix: string };

/** Is the club set up? Each line says what to do when it isn't. */
export function setupChecklist(club: Doc, o: { teams: number; admins: number }): SetupCheck[] {
  const has = (v: unknown) => typeof v === "string" && v.trim().length > 0;
  return [
    { id: "association", label: "Belongs to an association", done: has(club.parentAssociationId), fix: "Choose the parent association on the club's edit page." },
    { id: "logo", label: "Logo uploaded", done: has(club.logo) || has(club.branding?.logo), fix: "Upload the logo under the club's edit page." },
    { id: "colours", label: "Club colours chosen", done: has(club.colors?.primary), fix: "Pick primary and secondary colours; the club's pages use them." },
    { id: "contact", label: "Contact email", done: has(club.contact?.email) || has(club.email), fix: "Add a contact email so the public site and emails have a reply address." },
    { id: "ground", label: "Home ground", done: has(club.homeGround), fix: "Add the home ground so fixtures and the website show a venue." },
    { id: "teams", label: "At least one team", done: o.teams > 0, fix: "Create the club's teams for the season." },
    { id: "admins", label: "At least one club administrator", done: o.admins > 0, fix: "Give a club official an admin login (Admin handover) so the club can run itself." },
  ];
}

export type ClubSupport = {
  club: { clubId: string; name: string; slug: string; parentAssociationId: string; active: boolean };
  setup: { checks: SetupCheck[]; done: number; total: number };
  admins: { name: string; email: string; role: string; lastLogin: string | null }[];
  facts: ClubFacts | null;
  recent: { when: string; who: string; summary: string; category: string }[];
};

export async function loadClubSupport(db: Db, club: Doc, now: Date = new Date()): Promise<ClubSupport> {
  const clubId = String(club.id ?? club.clubId ?? club.slug);
  const slug = String(club.slug ?? clubId);
  const refs = [...new Set([clubId, slug, String(club.clubId ?? "")].filter(Boolean))];

  const [teams, users, facts, audit] = await Promise.all([
    db.collection("teams").countDocuments({ clubId, status: { $ne: "archived" } }),
    db.collection("users").find({ active: { $ne: false }, $or: [{ clubId: { $in: refs } }, { "roles.scopeId": { $in: refs } }] }, { projection: { name: 1, firstName: 1, lastName: 1, email: 1, role: 1, roles: 1, lastLogin: 1 } }).limit(50).toArray() as Promise<Doc[]>,
    loadClubFacts(db, { clubId, slug, refs }, now).catch(() => null),
    db.collection("platform_audit_log").find({ $or: [{ "scope.clubId": { $in: refs } }, { resourceId: { $in: refs } }] }, { projection: { _id: 0, timestamp: 1, userEmail: 1, summary: 1, category: 1 } }).sort({ timestamp: -1 }).limit(15).toArray(),
  ]);

  const admins = users.map((u) => ({
    name: String(u.name ?? (`${u.firstName ?? ""} ${u.lastName ?? ""}`.trim() || u.email || "")),
    email: String(u.email ?? ""),
    role: String(u.role ?? u.roles?.find((r: Doc) => refs.includes(String(r.scopeId)))?.role ?? ""),
    lastLogin: u.lastLogin ? new Date(u.lastLogin).toISOString() : null,
  }));
  const checks = setupChecklist(club, { teams, admins: admins.length });
  return {
    club: { clubId, name: String(club.name ?? clubId), slug, parentAssociationId: String(club.parentAssociationId ?? ""), active: club.active !== false },
    setup: { checks, done: checks.filter((c) => c.done).length, total: checks.length },
    admins,
    facts,
    recent: audit.map((a) => ({ when: String(a.timestamp), who: String(a.userEmail ?? ""), summary: String(a.summary ?? ""), category: String(a.category ?? "") })),
  };
}
