// Where uploaded files live.
//
// On Vercel the server's disk is wiped on every deploy and each request may run on a different machine, so uploads
// must go to Vercel Blob. When BLOB_READ_WRITE_TOKEN is set (it is added when a Blob store is connected to the project)
// files go there and the stored value is a full https address. With no token, files are written under public/ as
// before, so a laptop works with no setup and the stored value is a site-relative path like /uploads/players/1-a.jpg.
//
// Either way callers keep the returned address and read it back unchanged.

import { mkdir, unlink, writeFile } from "fs/promises";
import path from "path";
import { del, put } from "@vercel/blob";

export const blobEnabled = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN?.trim());

const BLOB_HOST = /^https:\/\/[a-z0-9-]+\.public\.blob\.vercel-storage\.com\//i;

/** True when this address is a file we stored in Vercel Blob. */
export const isBlobUrl = (url: unknown): boolean => typeof url === "string" && BLOB_HOST.test(url);

/** True for anything this app stored itself: a Blob address, or a local /uploads or /icons path. */
export const isOurUpload = (url: unknown): boolean =>
  isBlobUrl(url) || (typeof url === "string" && (url.startsWith("/uploads/") || url.startsWith("/icons/")));

/** Plain path segments only: never "..", never an empty or odd name. */
export function cleanRelPath(rel: string): string | null {
  const parts = rel.split("/").filter(Boolean);
  if (parts.length < 2 || parts.length > 6) return null;
  for (const p of parts) if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,150}$/.test(p) || p.includes("..")) return null;
  return parts.join("/");
}

/**
 * Saves a file and returns its address.
 * @param rel path under the site, such as "uploads/players/1700000000-ab12-photo.jpg" or "icons/clubs/crest.png"
 */
export async function storeFile(rel: string, bytes: Buffer | Uint8Array, contentType: string): Promise<string> {
  const clean = cleanRelPath(rel);
  if (!clean) throw new Error("Invalid upload path");
  const buf = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
  if (blobEnabled()) {
    const blob = await put(clean, buf, { access: "public", contentType, addRandomSuffix: true });
    return blob.url;
  }
  const filepath = path.join(process.cwd(), "public", ...clean.split("/"));
  await mkdir(path.dirname(filepath), { recursive: true });
  await writeFile(filepath, buf);
  return `/${clean}`;
}

/** Removes a stored file. True when something was removed; false when there was nothing to remove or the address isn't ours. */
export async function deleteStored(url: unknown): Promise<boolean> {
  if (isBlobUrl(url)) {
    try { await del(url as string); return true; } catch { return false; }
  }
  if (typeof url !== "string" || !isOurUpload(url)) return false;
  const clean = cleanRelPath(url.split("?")[0].split("#")[0].replace(/^\//, ""));
  if (!clean) return false;
  try { await unlink(path.join(process.cwd(), "public", ...clean.split("/"))); return true; } catch { return false; }
}

const SAFE_TYPES = new Set([
  "image/jpeg", "image/png", "image/gif", "image/webp", "application/pdf", "text/plain", "text/csv",
  "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
]);
/** The type to serve a file as: what the browser said if it's an ordinary document or picture, else a download. */
export const contentTypeFor = (claimed: string | undefined) => (claimed && SAFE_TYPES.has(claimed) ? claimed : "application/octet-stream");

/** True when this stored address sits under the given folder, whether it's a local path or a Blob address (e.g. "uploads/news"). */
export function isUnder(url: unknown, folder: string): boolean {
  if (typeof url !== "string") return false;
  return isBlobUrl(url) ? url.includes(`/${folder}/`) : url.startsWith(`/${folder}/`);
}
