// Pictures in chat: what is accepted, judged by the file's own bytes and not the name or type the sender claims. Pure.

export const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
export type ImageMime = "image/jpeg" | "image/png" | "image/webp" | "image/gif";

/** The real type of the picture, or null when it isn't a JPEG, PNG, WebP or GIF. */
export function sniffImage(b: Uint8Array): ImageMime | null {
  if (b.length < 12) return null;
  const at = (i: number, s: string) => [...s].every((ch, k) => b[i + k] === ch.charCodeAt(0));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x89 && at(1, "PNG") && b[4] === 0x0d && b[5] === 0x0a) return "image/png";
  if (at(0, "GIF87a") || at(0, "GIF89a")) return "image/gif";
  if (at(0, "RIFF") && at(8, "WEBP")) return "image/webp";
  return null;
}
