// Turns a pasted video address into safe embed HTML for page content. The server sanitiser enforces the same host list.

const YT = /^(?:www\.|m\.)?(?:youtube\.com|youtu\.be)$/i;

export function videoHtml(input: string): string | null {
  let u: URL;
  try { u = new URL(input.trim()); } catch { return null; }
  if (u.protocol !== "https:") return null;
  const host = u.hostname.toLowerCase();
  let src = "";
  if (YT.test(host)) {
    const id = host.endsWith("youtu.be") ? u.pathname.slice(1) : u.pathname.startsWith("/embed/") || u.pathname.startsWith("/shorts/") ? u.pathname.split("/")[2] : u.searchParams.get("v") ?? "";
    if (/^[A-Za-z0-9_-]{11}$/.test(id)) src = `https://www.youtube-nocookie.com/embed/${id}`;
  } else if (host === "vimeo.com" || host === "www.vimeo.com" || host === "player.vimeo.com") {
    const id = u.pathname.split("/").filter(Boolean).find((p) => /^\d+$/.test(p));
    if (id) src = `https://player.vimeo.com/video/${id}`;
  } else if (/\.(mp4|webm|ogg)$/i.test(u.pathname)) {
    return `<video controls preload="metadata" playsinline src="${u.href.replace(/"/g, "%22")}"></video><p></p>`;
  }
  return src ? `<iframe src="${src}" title="Video" width="560" height="315" allowfullscreen></iframe><p></p>` : null;
}
