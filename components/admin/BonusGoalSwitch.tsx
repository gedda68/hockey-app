"use client";

// Switch the bonus goal rule on or off for a competition or tournament that is already set up. It takes effect straight away
// and works at any time, even after play has started. (The same choice is also in the competition and tournament set-up.)
import { useEffect, useState } from "react";
import BonusGoalRule from "@/components/admin/BonusGoalRule";

export default function BonusGoalSwitch({ url }: { url: string }) {
  const [on, setOn] = useState<boolean | null>(null);
  const [msg, setMsg] = useState("");
  useEffect(() => {
    void (async () => {
      setOn(null);
      const r = await fetch(url, { credentials: "include" }).catch(() => null);
      const j = r && r.ok ? await r.json().catch(() => null) : null;
      setOn(j ? j.bonusGoal === true : null);
    })();
  }, [url]);
  if (on === null) return null;
  async function change(v: boolean) {
    setMsg("");
    const r = await fetch(url, { method: "PATCH", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bonusGoal: v }) }).catch(() => null);
    if (r?.ok) { setOn(v); setMsg(v ? "Bonus goal rule is on." : "Bonus goal rule is off."); }
    else { const j = r ? await r.json().catch(() => ({})) : {}; setMsg(j.error ?? "Could not save that."); }
  }
  return (
    <div className="space-y-1">
      <BonusGoalRule checked={on} onChange={(v) => void change(v)} />
      {msg && <p role="status" className="text-xs font-bold text-slate-600">{msg}</p>}
    </div>
  );
}
