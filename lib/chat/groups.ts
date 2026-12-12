// Which chats a person is in. Nobody joins or is added by hand in this first version: team chats come from the team
// rosters, club chats from the clubs those teams belong to, and parents/guardians join their child's team chats.
// The list is worked out each time the person opens chat, so someone removed from a roster leaves the chat.

import type { Db } from "mongodb";
import { childrenOf, isMinor } from "@/lib/access/guardians";
import type { ChatRole } from "@/lib/chat/rules";
import { orgChatsFromHoldings, type OrgInfo } from "@/lib/chat/orgGroups";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export const CHAT_GROUPS = "chat_groups";
export const CHAT_MEMBERS = "chat_members";
export const CHAT_MESSAGES = "chat_messages";
export const CHAT_REPORTS = "chat_reports";
export const CHAT_ATTACHMENTS = "chat_attachments";

export type GroupKind = "team" | "club" | "committee" | "association";
export type Wanted = { groupId: string; kind: GroupKind; name: string; clubId: string; associationId?: string; season: string; hasStaff: boolean; role: ChatRole };

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const idsOf = (p: Doc | undefined | null) => (p ? [p.id, p.playerId, p.memberId].filter(Boolean).map(String) : []);
const staffOf = (t: Doc): string[] => [t.coach, t.assistantCoach, t.manager, ...(Array.isArray(t.staff) ? t.staff : [])].flatMap((s) => idsOf(s as Doc));

/** The team chats one person is on (as player or staff) in their most recent season. Pure over the roster documents. */
export function teamChatsFromRosters(rosters: Doc[], memberId: string, clubName: (clubId: string) => string): Wanted[] {
  const latest = rosters.map((r) => String(r.season ?? "")).sort().pop() ?? "";
  const out: Wanted[] = [];
  for (const r of rosters) {
    if (String(r.season ?? "") !== latest) continue;
    for (const t of (r.teams ?? []) as Doc[]) {
      const staff = staffOf(t);
      const isStaff = staff.includes(memberId);
      const isPlayer = ((t.players ?? []) as Doc[]).some((p) => idsOf(p).includes(memberId));
      if (!isStaff && !isPlayer) continue;
      const club = clubName(String(r.clubId ?? ""));
      out.push({
        groupId: `team:${r.id}:${slug(String(t.name ?? "team"))}`,
        kind: "team",
        name: `${club ? `${club} · ` : ""}${t.name ?? "Team"}`,
        clubId: String(r.clubId ?? ""),
        season: latest,
        hasStaff: staff.length > 0,
        role: isStaff ? "moderator" : "member",
      });
    }
  }
  return out;
}

async function rostersFor(db: Db, memberId: string): Promise<Doc[]> {
  return (await db.collection("teamRosters").find({
    $or: [{ "teams.players.id": memberId }, { "teams.players.playerId": memberId }, { "teams.players.memberId": memberId },
      { "teams.coach.memberId": memberId }, { "teams.assistantCoach.memberId": memberId }, { "teams.manager.memberId": memberId }, { "teams.staff.memberId": memberId }],
  }).limit(100).toArray()) as Doc[];
}

export async function wantedGroups(db: Db, memberId: string): Promise<{ wanted: Wanted[]; minor: boolean; first: unknown; last: unknown }> {
  const me = (await db.collection("members").findOne({ memberId }, { projection: { personalInfo: 1, roleHoldings: 1 } })) as Doc | null;
  const minor = isMinor(me?.personalInfo?.dateOfBirth);
  const kids = minor ? [] : await childrenOf(db, memberId);
  const own = await rostersFor(db, memberId);
  const kidRosters = (await Promise.all(kids.map(async (k) => ({ id: String(k.memberId), rosters: await rostersFor(db, String(k.memberId)) })))).filter((k) => k.rosters.length);

  const clubIds = [...new Set([...own, ...kidRosters.flatMap((k) => k.rosters)].map((r) => String(r.clubId ?? "")).filter(Boolean))];
  const clubs = clubIds.length ? await db.collection("clubs").find({ id: { $in: clubIds } }, { projection: { id: 1, name: 1 } }).toArray() : [];
  const clubName = (id: string) => String(clubs.find((c) => c.id === id)?.name ?? "");

  const wanted = new Map<string, Wanted>();
  for (const w of teamChatsFromRosters(own, memberId, clubName)) wanted.set(w.groupId, w);
  for (const k of kidRosters) {
    for (const w of teamChatsFromRosters(k.rosters, k.id, clubName)) if (!wanted.has(w.groupId)) wanted.set(w.groupId, { ...w, role: "guardian" });
  }
  // Club-wide chats: adults only, for the clubs of the teams they are on.
  if (!minor) {
    for (const w of [...wanted.values()].filter((x) => x.kind === "team" && x.role !== "guardian")) {
      const id = `club:${w.clubId}`;
      if (w.clubId && !wanted.has(id)) wanted.set(id, { groupId: id, kind: "club", name: `${clubName(w.clubId) || "Club"} · Everyone`, clubId: w.clubId, season: w.season, hasStaff: true, role: "member" });
    }
  }
  // Committee and association chats from the positions this person holds (adults only).
  if (!minor && Array.isArray(me?.roleHoldings) && me.roleHoldings.length) {
    const orgIds = [...new Set((me.roleHoldings as Doc[]).map((h) => String(h.orgId ?? "")).filter(Boolean))];
    const [cl, as] = await Promise.all([
      db.collection("clubs").find({ $or: [{ id: { $in: orgIds } }, { clubId: { $in: orgIds } }] }, { projection: { id: 1, clubId: 1, name: 1, parentAssociationId: 1 } }).toArray(),
      db.collection("associations").find({ associationId: { $in: orgIds } }, { projection: { associationId: 1, name: 1 } }).toArray(),
    ]);
    const orgs = new Map<string, OrgInfo>();
    for (const a of as) orgs.set(String(a.associationId), { orgType: "association", id: String(a.associationId), name: String(a.name ?? a.associationId), associationId: "" });
    for (const c of cl) {
      const id = String(c.id ?? c.clubId);
      orgs.set(id, { orgType: "club", id, name: String(c.name ?? id), associationId: String(c.parentAssociationId ?? "") });
    }
    // An affiliated club's association is needed by name even if the person holds nothing there.
    const missing = [...orgs.values()].map((o) => o.associationId).filter((id) => id && !orgs.has(id));
    if (missing.length) for (const a of await db.collection("associations").find({ associationId: { $in: missing } }, { projection: { associationId: 1, name: 1 } }).toArray()) orgs.set(String(a.associationId), { orgType: "association", id: String(a.associationId), name: String(a.name ?? a.associationId), associationId: "" });
    for (const w of orgChatsFromHoldings(me.roleHoldings as Doc[], orgs)) if (!wanted.has(w.groupId)) wanted.set(w.groupId, w);
  }
  return { wanted: [...wanted.values()], minor, first: me?.personalInfo?.firstName, last: me?.personalInfo?.lastName };
}

/** Makes the chat groups and this person's place in them match the rosters. Returns what they are in. */
export async function ensureMemberGroups(db: Db, memberId: string): Promise<{ wanted: Wanted[]; minor: boolean; first: unknown; last: unknown }> {
  const res = await wantedGroups(db, memberId);
  const now = new Date().toISOString();
  // Someone an administrator took out of a team chat by hand stays out, even though the roster would add them.
  const out = new Set((await db.collection(CHAT_MEMBERS).find({ memberId, status: "removed" }, { projection: { groupId: 1 } }).toArray()).map((m) => String(m.groupId)));
  for (const w of res.wanted) {
    if (out.has(w.groupId)) continue;
    await db.collection(CHAT_GROUPS).updateOne(
      { groupId: w.groupId },
      { $setOnInsert: { groupId: w.groupId, kind: w.kind, createdAt: now }, $set: { name: w.name, clubId: w.clubId, associationId: w.associationId ?? "", season: w.season, hasStaff: w.hasStaff, auto: true } },
      { upsert: true },
    );
    await db.collection(CHAT_MEMBERS).updateOne(
      { groupId: w.groupId, memberId },
      { $setOnInsert: { groupId: w.groupId, memberId, joinedAt: now, lastReadAt: now, muted: false, status: "active", role: w.role }, $set: { auto: true } },
      { upsert: true },
    );
    // A club-wide or association chat never goes without an administrator: if it has none, the first adult to open it becomes one.
    if ((w.kind === "club" || w.kind === "association") && w.role !== "moderator" && !res.minor && !(await db.collection(CHAT_MEMBERS).findOne({ groupId: w.groupId, role: "moderator", status: { $nin: ["invited", "removed"] } }, { projection: { _id: 1 } }))) {
      await db.collection(CHAT_MEMBERS).updateOne({ groupId: w.groupId, memberId }, { $set: { role: "moderator", manualRole: true } });
    }
    // The roster decides coach/manager = administrator, unless an administrator set this person's role by hand.
    await db.collection(CHAT_MEMBERS).updateOne({ groupId: w.groupId, memberId, manualRole: { $ne: true } }, { $set: { role: w.role } });
  }
  await db.collection(CHAT_MEMBERS).deleteMany({ memberId, auto: true, status: { $ne: "removed" }, groupId: { $nin: res.wanted.map((w) => w.groupId) } });
  return res;
}
