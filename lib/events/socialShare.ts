// lib/events/socialShare.ts
// "Share on social media" for an event. There is no formal social connection in every deployment, so this never fails the
// save: it reports whether anything was queued, or why not.
import type { Db } from "mongodb";
import type { SessionData } from "@/lib/auth/session";
import { MAX_POST } from "@/lib/social/compose";
import { resolveOwner } from "@/lib/social/access";
import { ACCOUNTS, processDuePosts, queuePosts } from "@/lib/social/posts";

export type SocialShareResult =
  | { status: "queued"; queued: number }
  | { status: "not-connected" }
  | { status: "not-allowed"; reason: string }
  | { status: "not-public" };

const dayLabel = (d: unknown) => {
  const t = new Date(String(d));
  return Number.isNaN(t.getTime()) ? "" : t.toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Australia/Brisbane" });
};

/** The wording of the post. Pure. */
export function composeEventPost(e: { name?: string; startDate?: unknown; location?: string; shortDescription?: string }, link: string | null): { text: string; link: string | null } {
  const lines = [e.name ?? "Event", [dayLabel(e.startDate), e.location].filter(Boolean).join(" · "), e.shortDescription?.trim() ?? ""].filter(Boolean);
  return { text: lines.join("\n\n").slice(0, MAX_POST), link };
}

export async function shareEventToSocial(db: Db, session: SessionData, event: Record<string, any>, baseUrl: string): Promise<SocialShareResult> {
  if (event.visibility && event.visibility !== "public") return { status: "not-public" };
  const org = event.organization as { type?: string; id?: string } | undefined;
  const level = org?.type === "association" ? "association" : "club";
  const id = String(org?.id ?? "");
  const o = await resolveOwner(session, { level, id });
  if ("error" in o) return { status: "not-allowed", reason: o.error };
  const accounts = await db.collection(ACCOUNTS).find({ ownerLevel: o.owner.level, ownerId: o.owner.id, status: "active" }, { projection: { accountId: 1 } }).toArray();
  if (!accounts.length) return { status: "not-connected" };
  const { text, link } = composeEventPost(event, `${baseUrl.replace(/\/+$/, "")}/events/${event.slug ?? event.id ?? ""}`);
  const r = await queuePosts(db, o.owner, accounts.map((a) => String(a.accountId)), { text, link, postAt: new Date().toISOString(), source: { type: "custom", id: String(event.id ?? "") }, by: { id: session.userId, name: session.name } });
  if (r.queued) await processDuePosts(db);
  return r.queued ? { status: "queued", queued: r.queued } : { status: "not-connected" };
}
