// lib/share.ts — the words that go with a shared link: a score, a match, an event. Pure.

export function scoreText(i: { home: string; away: string; homeScore?: number | null; awayScore?: number | null; status?: string; disputed?: boolean }): string {
  const played = typeof i.homeScore === "number" && typeof i.awayScore === "number";
  const state = /live/i.test(i.status ?? "") ? "Live" : /final|full|complete/i.test(i.status ?? "") ? "Full time" : "";
  if (!played) return `${i.home} v ${i.away}`;
  return `${i.home} ${i.homeScore}–${i.awayScore} ${i.away}${state ? `, ${state}` : ""}${i.disputed ? " (result under review)" : ""}`;
}

export function eventText(i: { name: string; when?: string; where?: string }): string {
  return [i.name, i.when, i.where].filter(Boolean).join(" · ");
}

export type ShareResult = "shared" | "copied" | "cancelled" | "failed";

/** Opens the phone's share sheet when there is one, otherwise copies the link. */
export async function shareLink(i: { title: string; text?: string; url?: string }, nav: Pick<Navigator, "share" | "clipboard"> | null | undefined = typeof navigator === "undefined" ? undefined : navigator): Promise<ShareResult> {
  const url = i.url || (typeof window !== "undefined" ? window.location.href : "");
  if (!nav) return "failed";
  try {
    if (typeof nav.share === "function") { await nav.share({ title: i.title, text: i.text, url }); return "shared"; }
  } catch (e) {
    if (e instanceof Error && e.name === "AbortError") return "cancelled";
  }
  try { await nav.clipboard.writeText(i.text ? `${i.text} ${url}` : url); return "copied"; } catch { return "failed"; }
}
