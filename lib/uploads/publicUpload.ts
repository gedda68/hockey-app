// Which uploaded files may be served to anyone (public-site content only).
import path from "path";

const ROOT = path.join(process.cwd(), "public", "uploads");
const PUBLIC_DIRS = new Set(["news", "events"]);
export const TYPES: Record<string, string> = {
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".gif": "image/gif",
  ".pdf": "application/pdf", ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xls": "application/vnd.ms-excel",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".mp4": "video/mp4", ".webm": "video/webm", ".mp3": "audio/mpeg",
};

/** Resolves a request path to a file inside the public upload folders, or null. */
export function resolveUpload(segments: string[]): string | null {
  if (segments.length < 2 || !PUBLIC_DIRS.has(segments[0])) return null;
  if (segments.some((s) => !s || s === "." || s === ".." || /[\\/\0]/.test(s))) return null;
  const file = path.join(ROOT, ...segments);
  if (!file.startsWith(ROOT + path.sep)) return null;
  return TYPES[path.extname(file).toLowerCase()] ? file : null;
}

