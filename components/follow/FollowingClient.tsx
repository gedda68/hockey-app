"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { FOLLOWS_CHANGED } from "@/components/follow/FollowingBadge";
import { FOLLOW_KINDS, KIND_LABELS, type FollowKind, type FollowRow } from "@/lib/follows/follows";

type Item = FollowRow & { href: string | null; badge: number };

/** Everything the member follows, grouped, with unread counts and what each one tells them about. */
export default function FollowingClient() {
  const [items, setItems] = useState<Item[] | null>(null);
  const [total, setTotal] = useState(0);

  const load = useCallback(() => {
    fetch("/api/member/follows", { credentials: "include", cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (j) { setItems(j.follows ?? []); setTotal(j.totalBadge ?? 0); } })
      .catch(() => undefined);
  }, []);
  useEffect(() => { load(); }, [load]);

  const send = async (method: string, path: string, body?: unknown) => {
    const res = await fetch(path, { method, credentials: "include", headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined }).catch(() => null);
    if (!res || !res.ok) { toast.error("Couldn't save that. Try again."); return false; }
    return true;
  };
  const set = async (f: Item, patch: { goals?: boolean; results?: boolean }) => {
    setItems((cur) => cur && cur.map((x) => (x.followId === f.followId ? { ...x, ...patch } : x)));
    if (!(await send("PATCH", "/api/member/follows", { kind: f.kind, targetId: f.targetId, ...patch }))) load();
  };
  const unfollow = async (f: Item) => {
    setItems((cur) => cur && cur.filter((x) => x.followId !== f.followId));
    if (!(await send("DELETE", `/api/member/follows?kind=${f.kind}&targetId=${encodeURIComponent(f.targetId)}`))) load();
  };
  const seen = async (f?: Item) => {
    await send("PATCH", "/api/member/follows", f ? { action: "seen", kind: f.kind, targetId: f.targetId } : { action: "seen" });
    load();
    window.dispatchEvent(new Event(FOLLOWS_CHANGED));
  };

  if (items === null) return <p className="text-sm text-white/70">Loading…</p>;
  if (items.length === 0) {
    return (
      <div className="rounded-2xl border border-white/10 bg-black/20 p-5 text-white">
        <p className="font-black">You&apos;re not following anything yet.</p>
        <p className="mt-1 text-sm text-white/70">Use the Follow button on a match, team, competition or player page, then you&apos;ll get goal alerts and results here.</p>
        <p className="mt-3 flex flex-wrap gap-3 text-sm font-bold">
          <Link className="underline" href="/competitions/matches">Matches</Link>
          <Link className="underline" href="/competitions/leagues">Competitions</Link>
          <Link className="underline" href="/tournaments">Tournaments</Link>
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 text-white">
      {total > 0 && (
        <p className="flex items-center justify-between rounded-2xl bg-red-600/20 px-4 py-3 text-sm font-bold">
          <span>{total} new live update{total === 1 ? "" : "s"}</span>
          <button type="button" onClick={() => seen()} className="underline">Mark all seen</button>
        </p>
      )}
      {FOLLOW_KINDS.map((kind: FollowKind) => {
        const list = items.filter((i) => i.kind === kind);
        if (list.length === 0) return null;
        return (
          <section key={kind} aria-label={KIND_LABELS[kind].many}>
            <h2 className="text-xs font-black uppercase tracking-widest text-white/60">{KIND_LABELS[kind].many}</h2>
            <ul className="mt-2 space-y-2">
              {list.map((f) => (
                <li key={f.followId} className="rounded-2xl border border-white/10 bg-black/20 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="min-w-0 truncate font-black">
                      {f.href ? <Link href={f.href} onClick={() => f.badge && seen(f)} className="hover:underline">{f.name}</Link> : f.name}
                    </p>
                    {f.badge > 0 && <span aria-label={`${f.badge} new`} className="flex h-6 min-w-6 items-center justify-center rounded-full bg-red-500 px-1.5 text-xs font-black">{f.badge > 9 ? "9+" : f.badge}</span>}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-4 text-xs font-bold">
                    <label className="flex items-center gap-1.5"><input type="checkbox" checked={f.goals} onChange={(e) => set(f, { goals: e.target.checked })} /> Goals</label>
                    <label className="flex items-center gap-1.5"><input type="checkbox" checked={f.results} onChange={(e) => set(f, { results: e.target.checked })} /> Results</label>
                    <button type="button" onClick={() => unfollow(f)} className="ml-auto text-white/70 underline hover:text-white">Stop following</button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
