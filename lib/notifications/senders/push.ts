// lib/notifications/senders/push.ts — a notification as a web push to the member's installed devices.
// Uses the VAPID keys (see lib/push/vapidConfig.ts) and the subscriptions saved by /api/member/push/subscribe.
// Lock screens are public: notifications about fees, approvals and membership say only that there's something to open.

import type { Db } from "mongodb";
import webpush from "web-push";
import { getVapidKeys } from "@/lib/push/vapidConfig";
import type { ChannelSender } from "@/lib/notifications/channels";
import type { FanPushSubscription } from "@/lib/member/fanPreferences";

export const pushConfigured = () => getVapidKeys() !== null;

/** Categories whose details stay off the lock screen. */
export const PRIVATE_PUSH_CATEGORIES = ["fees", "approvals", "membership"];

export function pushPayload(n: { title: string; message: string; category?: string; link?: string; dedupeKey?: string }) {
  const hide = PRIVATE_PUSH_CATEGORIES.includes(String(n.category ?? ""));
  return {
    title: hide ? "You have a new notification" : n.title,
    body: hide ? "Open the app to read it." : n.message.slice(0, 160),
    url: n.link && n.link.startsWith("/") ? n.link : "/admin/notifications",
    tag: n.dedupeKey?.slice(0, 60),
  };
}

let configured = false;
function ensureVapid(): boolean {
  const keys = getVapidKeys();
  if (!keys) return false;
  if (!configured) { webpush.setVapidDetails(keys.subject, keys.publicKey, keys.privateKey); configured = true; }
  return true;
}

async function subscriptionsFor(db: Db, memberId: string): Promise<FanPushSubscription[]> {
  const m = await db.collection("members").findOne({ memberId }, { projection: { "fanPreferences.pushSubscriptions": 1 } });
  const list = (m as { fanPreferences?: { pushSubscriptions?: FanPushSubscription[] } } | null)?.fanPreferences?.pushSubscriptions;
  return Array.isArray(list) ? list.filter((s) => s?.endpoint && s.keys?.p256dh && s.keys?.auth) : [];
}

export const sendNotificationPush: ChannelSender = async (n, to, db) => {
  if (!ensureVapid()) return;
  const subs = await subscriptionsFor(db, to.memberId);
  if (!subs.length) throw new Error("No device is subscribed to push");
  const body = JSON.stringify(pushPayload(n as never));
  let delivered = 0;
  for (const sub of subs) {
    try {
      await webpush.sendNotification({ endpoint: sub.endpoint, keys: sub.keys }, body, { TTL: 60 * 60 * 12 });
      delivered++;
    } catch (e) {
      const status = e && typeof e === "object" && "statusCode" in e ? (e as { statusCode?: number }).statusCode : undefined;
      if (status === 404 || status === 410) await db.collection("members").updateOne({ memberId: to.memberId }, { $pull: { "fanPreferences.pushSubscriptions": { endpoint: sub.endpoint } } } as never);
    }
  }
  if (!delivered) throw new Error("No device could be reached");
};
