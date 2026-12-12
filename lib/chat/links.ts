// Finds web links in a message so they can be shown as links. Only http(s) links; each one is shown with its host
// so a link can't hide where it goes. Pure.

const URL_RE = /\bhttps?:\/\/[^\s<>"')\]]+/gi;
export type TextPart = { type: "text"; text: string } | { type: "link"; url: string; host: string; text: string };

export function splitLinks(text: string): TextPart[] {
  const out: TextPart[] = [];
  let last = 0;
  for (const m of text.matchAll(URL_RE)) {
    const raw = m[0].replace(/[.,;:!?]+$/, "");
    let host = "";
    try {
      const u = new URL(raw);
      if (u.protocol !== "http:" && u.protocol !== "https:") continue;
      host = u.hostname.replace(/^www\./, "");
    } catch {
      continue;
    }
    const at = m.index ?? 0;
    if (at > last) out.push({ type: "text", text: text.slice(last, at) });
    out.push({ type: "link", url: raw, host, text: raw });
    last = at + raw.length;
  }
  if (last < text.length) out.push({ type: "text", text: text.slice(last) });
  return out;
}
