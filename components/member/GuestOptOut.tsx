// Whether other associations may offer you matches as a guest official.
"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

interface Setting { onRegister: boolean; guestAvailable: boolean; associations: number }

export default function GuestOptOut() {
  const [s, setS] = useState<Setting | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await fetch("/api/member/guest-settings", { credentials: "include" }).catch(() => null);
    setS(r?.ok ? await r.json() : null);
  }, []);
  useEffect(() => { void load(); }, [load]);

  if (!s || !s.onRegister) return null;

  const change = async (guestAvailable: boolean) => {
    setBusy(true);
    try {
      const r = await fetch("/api/member/guest-settings", { method: "PUT", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ guestAvailable }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "Failed");
      toast.success(guestAvailable ? "Other associations can offer you matches" : "You will only be offered matches by your own association");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-2xl border-2 border-slate-100 bg-white p-5 shadow-sm">
      <h2 className="text-xs font-black uppercase tracking-widest text-slate-400">Umpiring for other associations</h2>
      <label className="mt-3 flex cursor-pointer items-start gap-3">
        <input type="checkbox" className="mt-1 h-5 w-5 accent-teal-600" checked={s.guestAvailable} disabled={busy} onChange={(e) => void change(e.target.checked)} />
        <span>
          <span className="block text-sm font-black text-slate-800">I am happy to be offered matches by other associations</span>
          <span className="block text-xs font-semibold text-slate-500">When switched off, only your own association will allocate you. Matches you are already allocated to are not affected.</span>
        </span>
      </label>
    </section>
  );
}
