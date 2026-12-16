// Where uploaded files live.
//
// On Vercel the server's disk is wiped on every deploy and each request may run on a different machine, so uploads
// must go to Vercel Blob. When BLOB_READ_WRITE_TOKEN is set (it is added when a Blob store is connected to the project)
// files go there and the stored value is a full https address. With no token, files are written under public/ as
// before, so a laptop works with no setup and the stored value is a site-relative path like /uploads/players/1-a.jpg.
//
// Either way callers keep the returned address and read it back unchanged.

import { mkdir, readFile, unlink, writeFile } from "fs/promises";
import path from "path";
import { del, get, put } from "@vercel/blob";

export const blobEnabled = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN?.trim());

const BLOB_HOST = /^https:\/\/[a-z0-9-]+\.public\.blob\.vercel-storage\.com\//i;

/** True when this address is a file we stored in Vercel Blob. */
export const isBlobUrl = (url: unknown): boolean => typeof url === "string" && BLOB_HOST.test(url);

/** Private files (member photos and documents) are stored as /api/files/<path> and only served through that gated route. */
export const PRIVATE_PREFIX = "/api/files/";
export const isPrivateRef = (url: unknown): boolean => typeof url === "string" && url.startsWith(PRIVATE_PREFIX);

/** True for anything this app stored itself: a Blob address, a private file, or a local /uploads or /icons path. */
export const isOurUpload = (url: unknown): boolean =>
  isBlobUrl(url) || isPrivateRef(url) || (typeof url === "string" && (url.startsWith("/uploads/") || url.startsWith("/icons/")));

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

const privateDir = () => path.join(process.cwd(), "private-uploads");

/**
 * Saves a private file (a member photo or document) where the public can't fetch it by address, and returns the
 * reference to keep: /api/files/<path>. With Blob connected it goes in as a private blob; otherwise under private-uploads/.
 * @param rel such as "members/1700000000-ab12-photo.jpg"
 */
export async function storePrivate(rel: string, bytes: Buffer | Uint8Array, contentType: string): Promise<string> {
  const clean = cleanRelPath(rel);
  if (!clean) throw new Error("Invalid upload path");
  const buf = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
  if (blobEnabled()) {
    const blob = await put(`private/${clean}`, buf, { access: "private", contentType, addRandomSuffix: true });
    return `${PRIVATE_PREFIX}${blob.pathname.replace(/^private\//, "")}`;
  }
  const filepath = path.join(privateDir(), ...clean.split("/"));
  await mkdir(path.dirname(filepath), { recursive: true });
  await writeFile(filepath, buf);
  return `${PRIVATE_PREFIX}${clean}`;
}

/** The path part of a private reference, or null when it isn't one or isn't plain path segments. */
export function privateKey(ref: unknown): string | null {
  if (!isPrivateRef(ref)) return null;
  return cleanRelPath((ref as string).slice(PRIVATE_PREFIX.length).split("?")[0].split("#")[0]);
}

/** Reads a private file: the bytes and the type to serve it as, or null when it isn't there. */
export async function readPrivate(ref: string): Promise<{ data: Uint8Array; contentType: string } | null> {
  const key = privateKey(ref);
  if (!key) return null;
  if (blobEnabled()) {
    try {
      const r = await get(`private/${key}`, { access: "private" });
      if (r && r.statusCode === 200 && r.stream) {
        const data = new Uint8Array(await new Response(r.stream).arrayBuffer());
        return { data, contentType: r.blob.contentType || "application/octet-stream" };
      }
    } catch { /* fall through to local */ }
  }
  try {
    const data = new Uint8Array(await readFile(path.join(privateDir(), ...key.split("/"))));
    return { data, contentType: "application/octet-stream" };
  } catch { return null; }
}

/** Removes a stored file. True when something was removed; false when there was nothing to remove or the address isn't ours. */
export async function deleteStored(url: unknown): Promise<boolean> {
  const priv = privateKey(url);
  if (priv) {
    if (blobEnabled()) { try { await del(`private/${priv}`); return true; } catch { /* try local */ } }
    try { await unlink(path.join(privateDir(), ...priv.split("/"))); return true; } catch { return false; }
  }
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
