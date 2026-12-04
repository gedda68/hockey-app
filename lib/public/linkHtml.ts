// Builds a safe <a> for page content from the link dialog (display text, address, open-in-new-page).

const OK = /^(https:\/\/|http:\/\/|mailto:|tel:|\/)/i;
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Trimmed address if it is an allowed kind of link, otherwise null. */
export function cleanLinkUrl(url: string): string | null {
  const u = url.trim();
  return OK.test(u) && !/\s/.test(u) ? u : null;
}

export function linkHtml(input: { text: string; url: string; newPage: boolean }): string | null {
  const url = cleanLinkUrl(input.url);
  if (!url) return null;
  const text = input.text.trim() || url.replace(/^(https?:\/\/|mailto:|tel:)/i, "");
  return `<a href="${esc(url)}"${input.newPage ? ' target="_blank" rel="noopener noreferrer"' : ""}>${esc(text)}</a>`;
}

/** The kinds of link people can add, with what to type for each. */
export const LINK_TYPES = [
  { id: "https", label: "Web page (secure)", prefix: "https://", example: "https://www.example.com/page" },
  { id: "http", label: "Web page (http)", prefix: "http://", example: "http://www.example.com" },
  { id: "mailto", label: "Email address", prefix: "mailto:", example: "mailto:secretary@yourclub.com" },
  { id: "tel", label: "Phone number", prefix: "tel:", example: "tel:+61712345678" },
  { id: "site", label: "Page on this website", prefix: "/", example: "/clubs/your-club/contact" },
] as const;
export type LinkTypeId = (typeof LINK_TYPES)[number]["id"];

export function linkTypeOf(url: string): LinkTypeId {
  const u = url.trim().toLowerCase();
  return (LINK_TYPES.find((t) => t.id !== "site" && u.startsWith(t.prefix)) ?? (u.startsWith("/") ? LINK_TYPES[4] : LINK_TYPES[0])).id;
}

/** Switch the address to another kind of link, keeping what was typed after the old prefix. */
export function withLinkType(url: string, type: LinkTypeId): string {
  const rest = url.trim().replace(/^(https:\/\/|http:\/\/|mailto:|tel:)/i, "").replace(/^\/+/, type === "site" ? "" : "/");
  const t = LINK_TYPES.find((x) => x.id === type)!;
  return t.prefix + rest.replace(/^\/+/, "");
}
