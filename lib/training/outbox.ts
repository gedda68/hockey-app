// lib/training/outbox.ts — on a training site nothing is really sent. Messages are kept here so trainees can see
// what would have gone out, and to whom, without anyone receiving anything.
import type { Db } from "mongodb";

export const TRAINING_OUTBOX = "training_outbox";
export interface Captured { channel: string; to: string; subject?: string; body: string; link?: string }

/** Keeps a message that would have been sent. Never throws: a failure to record shouldn't break the action being practised. */
export async function captureOutbound(db: Db, m: Captured): Promise<void> {
  try {
    await db.collection(TRAINING_OUTBOX).insertOne({ ...m, body: m.body.slice(0, 4000), at: new Date().toISOString() });
  } catch (e) {
    console.error("training outbox capture failed:", e);
  }
}

/** Strips tags so an email body reads as text in the outbox. */
export const plain = (html: string): string => html.replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
