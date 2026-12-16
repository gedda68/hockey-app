// lib/uploads/removeFile.ts
// Removes one public file (a profile photo, say) named by its URL. Only files under the uploads and icons
// folders can be removed, and only through plain path segments, so a stored value can never point elsewhere.

import { unlink } from "fs/promises";
import path from "path";
import { deleteStored, isBlobUrl, isPrivateRef } from "@/lib/uploads/storage";

const ROOTS = ["icons", "uploads"];

/** The path on disk for a public URL like /uploads/players/1-a.jpg, or null if it is not a plain file under a known folder. */
export function publicFilePath(url: unknown, cwd = process.cwd()): string | null {
  if (typeof url !== "string") return null;
  const clean = url.split("?")[0].split("#")[0];
  if (!clean.startsWith("/")) return null;
  const parts = clean.split("/").filter((p) => p !== "");
  if (parts.length < 2 || !ROOTS.includes(parts[0])) return null;
  for (const p of parts) if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,120}$/.test(p) || p.includes("..")) return null;
  return path.join(cwd, "public", ...parts);
}

/** true when a file was removed; false when there was nothing to remove or the URL is not ours. */
export async function removePublicFile(url: unknown): Promise<boolean> {
  if (isBlobUrl(url) || isPrivateRef(url)) return deleteStored(url);
  const p = publicFilePath(url);
  if (!p) return false;
  try { await unlink(p); return true; } catch { return false; }
}
