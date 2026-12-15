// lib/admin/globalSearch.ts — pure helpers for the "Search everything" box in the admin header.
// Pages come from the person's own menu. People and clubs come from the existing member and club lists,
// which already apply each person's access and scope, so nobody finds more here than they can open elsewhere.

export type SearchHit = { kind: "page" | "member" | "club"; key: string; title: string; subtitle?: string; href: string };

type MenuLike = { label: string; href: string; description?: string; subItems?: MenuLike[] };

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/** Every page in the menu (including sub-pages), once each, with where it sits. */
export function flattenMenu(items: MenuLike[]): { label: string; href: string; description?: string; parent?: string }[] {
  const out: { label: string; href: string; description?: string; parent?: string }[] = [];
  const seen = new Set<string>();
  const walk = (list: MenuLike[], parent?: string) => {
    for (const it of list) {
      if (it.href && it.href !== "#" && !seen.has(it.href)) {
        seen.add(it.href);
        out.push({ label: it.label, href: it.href, description: it.description, parent });
      }
      if (it.subItems?.length) walk(it.subItems, it.label);
    }
  };
  walk(items);
  return out;
}

/** Pages whose name, group or description contains every word typed. Names that start with the text come first. */
export function matchPages(items: MenuLike[], query: string, max = 8): SearchHit[] {
  const words = norm(query).split(" ").filter(Boolean);
  if (!words.length) return [];
  const scored: { hit: SearchHit; score: number }[] = [];
  for (const p of flattenMenu(items)) {
    const label = norm(p.label);
    const hay = `${label} ${norm(p.parent ?? "")} ${norm(p.description ?? "")}`;
    if (!words.every((w) => hay.includes(w))) continue;
    const score = label.startsWith(words[0]!) ? 0 : label.includes(words[0]!) ? 1 : 2;
    scored.push({ hit: { kind: "page", key: `page:${p.href}`, title: p.label, subtitle: p.parent ?? p.description, href: p.href }, score });
  }
  return scored.sort((a, b) => a.score - b.score).slice(0, max).map((s) => s.hit);
}

type MemberRow = { memberId?: string; personalInfo?: { firstName?: string; lastName?: string; displayName?: string }; membership?: { clubName?: string; status?: string }; protected?: boolean };

export function memberHits(rows: MemberRow[] | undefined, max = 5): SearchHit[] {
  const out: SearchHit[] = [];
  for (const m of rows ?? []) {
    if (!m.memberId) continue;
    const name = (m.personalInfo?.displayName || `${m.personalInfo?.firstName ?? ""} ${m.personalInfo?.lastName ?? ""}`).trim() || m.memberId;
    const sub = [m.memberId, m.membership?.clubName, m.membership?.status].filter(Boolean).join(" · ");
    out.push({ kind: "member", key: `member:${m.memberId}`, title: name, subtitle: sub, href: `/admin/members/${encodeURIComponent(m.memberId)}` });
    if (out.length >= max) break;
  }
  return out;
}

type ClubRow = { id?: string; name?: string; shortName?: string };

export function clubHits(rows: ClubRow[] | undefined, max = 4): SearchHit[] {
  const out: SearchHit[] = [];
  for (const c of rows ?? []) {
    if (!c.id || !c.name) continue;
    out.push({ kind: "club", key: `club:${c.id}`, title: c.name, subtitle: c.shortName, href: `/admin/clubs/${encodeURIComponent(c.id)}` });
    if (out.length >= max) break;
  }
  return out;
}

export const MIN_QUERY = 2;
