// Turns an address (or a pasted Google Maps link) into a safe map embed. The server sanitiser enforces the same rule via isMapSrc.

export const isMapSrc = (src: string): boolean => {
  try {
    const u = new URL(src);
    return u.protocol === "https:" && u.hostname === "www.google.com" && u.pathname.startsWith("/maps");
  } catch { return false; }
};

export function mapHtml(input: string): string | null {
  const text = input.trim();
  if (!text || text.length > 300) return null;
  let src = "";
  if (/^<iframe/i.test(text)) {
    // "Share > Embed a map" code from Google Maps: take just its address.
    const m = /src="([^"]+)"/i.exec(text);
    src = m && isMapSrc(m[1].replace(/&amp;/g, "&")) ? m[1].replace(/&amp;/g, "&") : "";
  } else if (/^https?:\/\//i.test(text)) {
    let u: URL;
    try { u = new URL(text); } catch { return null; }
    if (u.protocol !== "https:") return null;
    if (isMapSrc(text) && u.searchParams.get("output") === "embed") src = text;
    else if (u.hostname === "www.google.com" && u.pathname.startsWith("/maps")) {
      const place = /\/maps\/place\/([^/]+)/.exec(u.pathname)?.[1] ?? u.searchParams.get("q") ?? "";
      if (place) src = `https://www.google.com/maps?q=${encodeURIComponent(decodeURIComponent(place.replace(/\+/g, " ")))}&output=embed`;
    }
  } else {
    src = `https://www.google.com/maps?q=${encodeURIComponent(text)}&output=embed`;
  }
  if (!src) return null;
  return `<iframe src="${src.replace(/"/g, "%22")}" title="Map" width="560" height="315"></iframe><p></p>`;
}
