"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth/AuthContext";
import type { FollowKind } from "@/lib/follows/follows";

/** Follow / Following toggle. Signed-out visitors are sent to sign in. */
export default function FollowButton({ kind, targetId, label }: { kind: FollowKind; targetId: string; label?: string }) {
  const { user } = useAuth();
  const isMember = Boolean(user?.memberId);
  const [on, setOn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const qs = `kind=${kind}&targetId=${encodeURIComponent(targetId)}`;

  useEffect(() => {
    if (!isMember || !targetId) return;
    let live = true;
    fetch(`/api/member/follows?${qs}`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (live && j) setOn(!!j.following); })
      .catch(() => undefined);
    return () => { live = false; };
  }, [isMember, qs, targetId]);

  if (!targetId) return null;
  const base = "inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-black transition-colors";
  if (!isMember) {
    return <Link href="/login" className={`${base} border-white/25 text-white/80 hover:bg-white/10`}>☆ {label ?? "Follow"} (sign in)</Link>;
  }

  const toggle = async () => {
    setBusy(true);
    const res = await fetch(on ? `/api/member/follows?${qs}` : "/api/member/follows", {
      method: on ? "DELETE" : "POST", credentials: "include", headers: { "Content-Type": "application/json" },
      body: on ? undefined : JSON.stringify({ kind, targetId }),
    }).catch(() => null);
    setBusy(false);
    if (!res || !res.ok) { const j = await res?.json().catch(() => ({})); toast.error(j?.error || "Couldn't update that. Try again."); return; }
    setOn(!on);
    toast.success(on ? "Stopped following" : "Following. You'll get live goal alerts.");
  };

  return (
    <button type="button" disabled={busy || on === null} onClick={toggle} aria-pressed={!!on}
      className={`${base} ${on ? "border-emerald-300 bg-emerald-500/20 text-emerald-100" : "border-white/25 text-white hover:bg-white/10"} disabled:opacity-50`}>
      {on ? "★ Following" : "☆"} {label ?? (on ? "" : "Follow")}
    </button>
  );
}
