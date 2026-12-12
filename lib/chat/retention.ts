// Chat is kept for RETENTION_DAYS, then deleted: messages, pictures, the records of resolved reports, and chat alerts.
// Open reports are kept until someone has dealt with them, because they are the record of a concern. Pictures that were
// added but never sent are removed after a day. Run daily by /api/cron/chat-retention.

import type { Db } from "mongodb";
import { CHAT_ATTACHMENTS, CHAT_MESSAGES, CHAT_REPORTS } from "@/lib/chat/groups";
import { RETENTION_DAYS } from "@/lib/chat/rules";

const DAY = 86_400_000;
export type RetentionResult = { messages: number; pictures: number; unsentPictures: number; reports: number; alerts: number };

export async function runChatRetention(db: Db, now: Date = new Date()): Promise<RetentionResult> {
  const iso = now.toISOString();
  const dayAgo = new Date(now.getTime() - DAY).toISOString();
  const reportCutoff = new Date(now.getTime() - RETENTION_DAYS * DAY).toISOString();
  const [messages, pictures, unsent, reports, alerts] = await Promise.all([
    db.collection(CHAT_MESSAGES).deleteMany({ expiresAt: { $lte: iso } }),
    db.collection(CHAT_ATTACHMENTS).deleteMany({ expiresAt: { $lte: iso } }),
    db.collection(CHAT_ATTACHMENTS).deleteMany({ linked: { $ne: true }, createdAt: { $lte: dayAgo } }),
    db.collection(CHAT_REPORTS).deleteMany({ status: { $in: ["dismissed", "actioned"] }, resolvedAt: { $lte: reportCutoff } }),
    db.collection("member_notifications").deleteMany({ source: "chat", expiresAt: { $lte: iso } }),
  ]);
  return { messages: messages.deletedCount, pictures: pictures.deletedCount, unsentPictures: unsent.deletedCount, reports: reports.deletedCount, alerts: alerts.deletedCount };
}
