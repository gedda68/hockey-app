// lib/home/personal.ts — the personal home screen for players and parents: the next game across the whole family, what is owed, what
// needs an answer or a signature, unread messages, and every child together. Pure: the screen loads the family account, coming-up and
// chat count, and this puts them together.
import type { FamilyView, PersonView, WaitingItem } from "@/lib/family/account";
import type { ComingUpItem } from "@/lib/comingUp/build";

export interface HomeInputs {
  family: FamilyView | null;
  upcoming?: ComingUpItem[];
  /** Unread notifications and unread chat messages. */
  unreadNotifications?: number; unreadChat?: number;
  now?: Date;
}
export interface NextGame { start: string; title: string; who: string | null; isMe: boolean; link: string; fromYou: boolean }
export interface HomeView {
  nextGame: NextGame | null;
  owing: { totalCents: number; byPerson: { name: string; cents: number }[] };
  attention: { who: string; text: string; link: string; kind: WaitingItem["kind"] }[];
  messages: { chat: number; notifications: number; total: number };
  /** Everyone in the family, you first, then children oldest to youngest. Empty when you have no children recorded. */
  children: PersonView[];
  hasChildren: boolean;
}

const MATCH = /^match:/;
const first = (n: string) => n.split(/\s+/)[0] ?? n;

export function buildHome(i: HomeInputs): HomeView {
  const now = (i.now ?? new Date()).toISOString();
  const people = i.family?.people ?? [];
  const me = people.find((p) => p.isMe);
  const kids = people.filter((p) => !p.isMe);

  const options: NextGame[] = [];
  // Matches you play, coach or manage (including rep and second-club games) come from coming-up, which names the opponent; listed first so
  // that when the family view has the same game, the richer wording wins.
  for (const u of i.upcoming ?? []) if (u.kind === "match" && MATCH.test(u.id) && u.at >= now) options.push({ start: u.at, title: u.title, who: null, isMe: true, link: !u.link || u.link === "/admin/dashboard" ? "/admin/coming-up" : u.link, fromYou: true });
  for (const p of people) if (p.nextMatch && p.nextMatch.start >= now) options.push({ start: p.nextMatch.start, title: p.nextMatch.teamName || "Match", who: p.isMe ? null : first(p.name), isMe: p.isMe, link: "/admin/coming-up", fromYou: p.isMe });
  options.sort((a, b) => a.start.localeCompare(b.start));
  const nextGame = options[0] ?? null;

  const owingPeople = people.filter((p) => p.owingCents > 0).map((p) => ({ name: p.isMe ? "You" : first(p.name), cents: p.owingCents }));
  const attention = people.flatMap((p) => p.waiting.map((w) => ({ who: p.isMe ? "You" : first(p.name), text: w.text, link: w.link, kind: w.kind })));
  const chat = Math.max(0, i.unreadChat ?? 0), notifications = Math.max(0, i.unreadNotifications ?? 0);

  return {
    nextGame,
    owing: { totalCents: i.family?.owingCents ?? me?.owingCents ?? 0, byPerson: owingPeople },
    attention,
    messages: { chat, notifications, total: chat + notifications },
    children: kids,
    hasChildren: kids.length > 0,
  };
}

/** True when there is nothing worth showing (so the screen can stay out of the way for people with no member record). */
export const isEmptyHome = (h: HomeView, hasFamily: boolean) => !hasFamily && !h.nextGame && h.messages.total === 0;
