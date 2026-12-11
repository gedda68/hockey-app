import { getDatabase } from "@/lib/mongodb";
import type { PublicTenantPayload } from "@/lib/tenant/portalHost";
import { homeGallerySegmentFromTenant } from "@/lib/tenant/homeGalleryScope";
import { sanitizeTiles, type GalleryTile } from "@/lib/gallery/tiles";

export const GALLERY_TILES = "home_gallery_tiles";

/** null = this site has never set up tiles (the public page then uses the older random gallery). */
export async function loadTilesForSegment(segment: string): Promise<GalleryTile[] | null> {
  const db = await getDatabase();
  const doc = await db.collection(GALLERY_TILES).findOne({ segment });
  return doc ? sanitizeTiles(doc.tiles) : null;
}

export async function saveTilesForSegment(segment: string, tiles: GalleryTile[], by?: string) {
  const db = await getDatabase();
  await db.collection(GALLERY_TILES).updateOne(
    { segment },
    { $set: { segment, tiles, updatedAt: new Date().toISOString(), updatedBy: by ?? null } },
    { upsert: true },
  );
}

export async function loadTilesForTenant(tenant: PublicTenantPayload | null) {
  return loadTilesForSegment(homeGallerySegmentFromTenant(tenant));
}
