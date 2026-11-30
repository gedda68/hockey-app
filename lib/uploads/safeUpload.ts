// lib/uploads/safeUpload.ts
// Checks for files saved to the public folder (logos, gallery images, player photos): the real type is read
// from the file's first bytes (never the browser's claim or the file name), SVG is refused because it can
// carry script, and the folder name is limited to plain segments so it cannot climb out of the uploads folder.

export type PublicImageType = "image/jpeg" | "image/png" | "image/gif" | "image/webp";
export type PublicFileType = PublicImageType | "application/pdf";

const EXT: Record<PublicFileType, string> = { "image/jpeg": "jpg", "image/png": "png", "image/gif": "gif", "image/webp": "webp", "application/pdf": "pdf" };

const startsWith = (b: Uint8Array, sig: number[], at = 0) => sig.every((v, i) => b[at + i] === v);

/** The real type of the bytes, or null when they are not a JPEG, PNG, GIF, WebP or PDF. */
export function sniffPublicFile(b: Uint8Array): PublicFileType | null {
  if (b.length < 12) return null;
  if (startsWith(b, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (startsWith(b, [0x47, 0x49, 0x46, 0x38])) return "image/gif";
  if (startsWith(b, [0x52, 0x49, 0x46, 0x46]) && startsWith(b, [0x57, 0x45, 0x42, 0x50], 8)) return "image/webp";
  if (startsWith(b, [0x25, 0x50, 0x44, 0x46, 0x2d])) return "application/pdf";
  return null;
}

export const extensionFor = (t: PublicFileType): string => EXT[t];

/**
 * Folder path for an upload, as clean segments, or null if any segment could escape the uploads folder
 * (dots, slashes, drive letters, empty parts). Segments may be letters, digits, dashes and underscores.
 */
export function safeCategory(raw: string | null | undefined, fallback = "clubs"): string[] | null {
  const text = (raw ?? "").trim() || fallback;
  const parts = text.replace(/\\/g, "/").split("/").filter((p) => p !== "");
  if (!parts.length || parts.length > 6) return null;
  for (const p of parts) if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(p)) return null;
  return parts;
}

/** A readable file stem from the uploaded name, safe to put in a URL. */
export function safeStem(name: string): string {
  const stem = name.replace(/\.[^.]*$/, "").replace(/[^a-zA-Z0-9-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40);
  return stem || "file";
}
