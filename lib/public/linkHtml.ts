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
