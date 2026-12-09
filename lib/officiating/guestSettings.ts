// lib/officiating/guestSettings.ts — an official can choose whether other associations may offer them matches as a guest.
// Stored as guestAvailable on each of their register rows (absent means yes). Both the draw and the allocation list
// already leave out anyone who has switched it off.
import type { Db } from "mongodb";

const REGISTER = "association_official_register";

export interface GuestSetting { onRegister: boolean; guestAvailable: boolean; associations: number }

export async function getGuestSetting(db: Db, memberId: string): Promise<GuestSetting> {
  const rows = (await db.collection(REGISTER).find({ memberId, isActive: { $ne: false } }, { projection: { guestAvailable: 1 } }).limit(20).toArray()) as { guestAvailable?: boolean }[];
  return { onRegister: rows.length > 0, associations: rows.length, guestAvailable: rows.length === 0 ? true : rows.some((r) => r.guestAvailable !== false) };
}

export async function setGuestSetting(db: Db, memberId: string, guestAvailable: boolean): Promise<number> {
  const r = await db.collection(REGISTER).updateMany({ memberId, isActive: { $ne: false } }, { $set: { guestAvailable, guestAvailableUpdatedAt: new Date().toISOString() } });
  return r.matchedCount;
}
