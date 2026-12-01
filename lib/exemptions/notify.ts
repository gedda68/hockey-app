// lib/exemptions/notify.ts — tells a member about their exemption request (in-app, plus whatever channels they have on).
import type { Db } from "mongodb";
import { loadPrefs, storeCandidates } from "@/lib/notifications/engine";

export async function notifyMember(db: Db, memberId: string, n: { key: string; title: string; message: string; clubId?: string; link?: string; type?: string }): Promise<void> {
  if (!memberId) return;
  try {
    const m = await db.collection("members").findOne({ memberId }, { projection: { contact: 1 } });
    const now = new Date();
    const { prefs } = await loadPrefs(db, memberId);
    await storeCandidates(db, memberId, [{
      dedupeKey: `${n.type ?? "exemption"}:${n.key}`, level: "personal", category: "membership", type: n.type ?? "exemption",
      title: n.title, message: n.message, link: n.link ?? "/admin/exemptions", eventAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + 30 * 86400000).toISOString(), clubId: n.clubId,
    }], { email: m?.contact?.primaryEmail ?? m?.contact?.email ?? null, mobile: m?.contact?.mobile ?? m?.contact?.phone ?? null }, prefs, now);
  } catch (e) {
    console.error("exemption notify failed", e);
  }
}
