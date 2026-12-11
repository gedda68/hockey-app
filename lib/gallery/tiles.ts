/** Home-page gallery tiles (client-safe: no server imports). */

export type GalleryItem = {
  id: string;
  type: "image" | "video";
  /** Image URL, or the page link the video came from (YouTube / Vimeo). */
  url: string;
  caption?: string;
};

export type GalleryTile = {
  id: string;
  title: string;
  subtitle?: string;
  /** Tailwind gradient used when the cover is a video */
  gradient?: string;
  items: GalleryItem[];
};

export const TILE_GRADIENTS = [
  "from-emerald-600 to-[#06054e]",
  "from-amber-500 to-orange-700",
  "from-sky-600 to-indigo-900",
  "from-violet-600 to-[#06054e]",
  "from-rose-600 to-[#06054e]",
  "from-teal-600 to-slate-900",
  "from-cyan-600 to-[#06054e]",
];

export const MAX_TILES = 12;
export const MAX_ITEMS_PER_TILE = 40;

/** Turns a YouTube or Vimeo link into a safe embed address, or null. */
export function videoEmbedUrl(link: string): string | null {
  let u: URL;
  try { u = new URL(link.trim()); } catch { return null; }
  if (u.protocol !== "https:") return null;
  const host = u.hostname.replace(/^www\./, "");
  if (host === "youtu.be") {
    const id = u.pathname.slice(1).split("/")[0];
    return /^[\w-]{6,20}$/.test(id) ? `https://www.youtube-nocookie.com/embed/${id}` : null;
  }
  if (host === "youtube.com" || host === "m.youtube.com") {
    const id = u.searchParams.get("v") ?? u.pathname.match(/^\/(?:embed|shorts)\/([\w-]{6,20})/)?.[1];
    return id && /^[\w-]{6,20}$/.test(id) ? `https://www.youtube-nocookie.com/embed/${id}` : null;
  }
  if (host === "vimeo.com") {
    const id = u.pathname.match(/^\/(\d{5,12})/)?.[1];
    return id ? `https://player.vimeo.com/video/${id}` : null;
  }
  return null;
}

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** Cleans whatever the editor sends: drops bad items, empty ids, over-long text. */
export function sanitizeTiles(input: unknown): GalleryTile[] {
  if (!Array.isArray(input)) return [];
  const tiles: GalleryTile[] = [];
  for (const raw of input.slice(0, MAX_TILES)) {
    if (!raw || typeof raw !== "object") continue;
    const r = raw as Record<string, unknown>;
    const title = text(r.title, 60);
    if (!title) continue;
    const items: GalleryItem[] = [];
    for (const it of (Array.isArray(r.items) ? r.items : []).slice(0, MAX_ITEMS_PER_TILE)) {
      if (!it || typeof it !== "object") continue;
      const i = it as Record<string, unknown>;
      const url = text(i.url, 500);
      if (i.type === "video") {
        if (!videoEmbedUrl(url)) continue;
      } else if (!/^\/icons\/home-gallery\/[\w./-]+$/.test(url) || url.includes("..")) continue;
      items.push({
        id: text(i.id, 40) || `i${items.length}-${Math.random().toString(36).slice(2, 7)}`,
        type: i.type === "video" ? "video" : "image",
        url,
        caption: text(i.caption, 120) || undefined,
      });
    }
    tiles.push({
      id: text(r.id, 40) || `t${tiles.length}-${Math.random().toString(36).slice(2, 7)}`,
      title,
      subtitle: text(r.subtitle, 60) || undefined,
      gradient: TILE_GRADIENTS.includes(r.gradient as string) ? (r.gradient as string) : TILE_GRADIENTS[tiles.length % TILE_GRADIENTS.length],
      items,
    });
  }
  return tiles;
}

/** Tiles shown on the public page: only those with at least one photo or movie. */
export function visibleTiles(tiles: GalleryTile[]): GalleryTile[] {
  return tiles.filter((t) => t.items.length > 0);
}
