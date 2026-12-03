// Descriptions written before the rich editor are plain text with line breaks; show those as paragraphs.

const HAS_TAGS = /<\/?[a-z][\s\S]*?>/i;
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function descriptionToHtml(text: string | undefined | null): string {
  const s = (text ?? "").trim();
  if (!s) return "";
  if (HAS_TAGS.test(s)) return s;
  return s.split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`).join("");
}
