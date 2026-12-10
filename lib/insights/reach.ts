// lib/insights/reach.ts
// How well notifications get through: delivery by channel and category, why deliveries failed, and how many in-app
// notifications were read. Email, SMS and push opens are not tracked, deliberately: no tracking pixels.
import { summarize, type DeliveryRow } from "@/lib/notifications/deliveryLog";

type Delivery = Pick<DeliveryRow, "memberId" | "channel" | "status" | "at" | "dedupeKey" | "category"> & { error?: string };
type Inbox = { type?: string; createdAt: string; readAt?: string | null };

export interface ReachReport {
  from: string; to: string;
  channels: { channel: string; sent: number; failed: number; successPct: number | null }[];
  categories: { category: string; sent: number; failed: number; successPct: number | null }[];
  errors: { error: string; count: number }[];
  inApp: { total: number; read: number; readPct: number | null; readWithin2DaysPct: number | null; byType: { type: string; total: number; readPct: number | null }[] };
  notes: string[];
}
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : null);

export function reachReport(o: { from: string; to: string; deliveries: Delivery[]; inbox: Inbox[] }): ReachReport {
  const rows = summarize(o.deliveries);
  const ch = new Map<string, { sent: number; failed: number }>(), cat = new Map<string, { sent: number; failed: number }>();
  for (const r of rows) {
    for (const [m, k] of [[ch, r.channel], [cat, r.category]] as const) { const v = m.get(k) ?? { sent: 0, failed: 0 }; v.sent += r.sent; v.failed += r.failed; m.set(k, v); }
  }
  const list = <K extends string>(m: Map<string, { sent: number; failed: number }>, key: K) => [...m].map(([k, v]) => ({ [key]: k, ...v, successPct: pct(v.sent, v.sent + v.failed) }) as { sent: number; failed: number; successPct: number | null } & Record<K, string>).sort((a, b) => b.sent + b.failed - (a.sent + a.failed));
  const errs = new Map<string, number>();
  for (const d of o.deliveries) if (d.status === "failed") { const e = (d.error ?? "No reason given").replace(/\d{6,}/g, "…").slice(0, 80); errs.set(e, (errs.get(e) ?? 0) + 1); }
  const read = o.inbox.filter((n) => n.readAt).length;
  const fast = o.inbox.filter((n) => n.readAt && new Date(n.readAt).getTime() - new Date(n.createdAt).getTime() <= 2 * 86_400_000).length;
  const types = new Map<string, { total: number; read: number }>();
  for (const n of o.inbox) { const k = n.type || "other"; const v = types.get(k) ?? { total: 0, read: 0 }; v.total++; if (n.readAt) v.read++; types.set(k, v); }
  return {
    from: o.from, to: o.to,
    channels: list(ch, "channel"), categories: list(cat, "category"),
    errors: [...errs].map(([error, count]) => ({ error, count })).sort((a, b) => b.count - a.count).slice(0, 8),
    inApp: { total: o.inbox.length, read, readPct: pct(read, o.inbox.length), readWithin2DaysPct: pct(fast, o.inbox.length), byType: [...types].map(([type, v]) => ({ type, total: v.total, readPct: pct(v.read, v.total) })).sort((a, b) => b.total - a.total).slice(0, 12) },
    notes: ["Delivery means the message was handed to the email, SMS or push service. It does not mean it was opened: opens are not tracked on those channels, to protect privacy.", "Read rates are only available for in-app notifications. Notifications that have expired or been dismissed before reading count as unread.", "Deliveries are kept for 90 days."],
  };
}
