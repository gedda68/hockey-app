"use client";
// Shows whether a club is active and lets an administrator deactivate or reactivate it. History is always kept.

import { askConfirm } from "@/lib/ui/dialogs";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Power, PauseCircle, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth/AuthContext";
import { canChangeLifecycle } from "@/lib/access/lifecycle";

export default function ClubStatusPanel({ clubRef, name, active: initial, deactivatedAt, deactivatedReason }: {
  clubRef: string; name: string; active?: boolean; deactivatedAt?: string; deactivatedReason?: string;
}) {
  const router = useRouter();
  const { user } = useAuth();
  const [active, setActive] = useState(initial !== false);
  const [busy, setBusy] = useState(false);
  const canToggle = canChangeLifecycle(user?.role);

  const toggle = async () => {
    const next = !active;
    const msg = next
      ? `Reactivate ${name}? It will appear in its association again.`
      : `Deactivate ${name}? Its history is kept, but it will no longer appear in the association's clubs, menus or pickers.`;
    if (!(await askConfirm(msg))) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/clubs/${encodeURIComponent(clubRef)}/status`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ active: next }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) { toast.error(data.error || "Could not change the club's status"); return; }
      setActive(next);
      toast.success(next ? `${name} reactivated` : `${name} deactivated`);
      router.refresh();
    } finally { setBusy(false); }
  };

  return (
    <div className={`flex flex-col gap-3 rounded-2xl border-2 p-5 sm:flex-row sm:items-center sm:justify-between ${active ? "border-green-200 bg-green-50" : "border-slate-300 bg-slate-100"}`}>
      <div className="flex items-start gap-3">
        {active ? <CheckCircle2 className="mt-0.5 text-green-600" size={22} /> : <PauseCircle className="mt-0.5 text-slate-500" size={22} />}
        <div>
          <p className="font-black text-[var(--brand-ink,#06054e)]">{active ? "Active club" : "Deactivated club"}</p>
          <p className="text-sm font-bold text-slate-500">
            {active
              ? "Shown in its association's clubs, menus and pickers."
              : `Hidden from its association. History is kept${deactivatedAt ? ` (since ${new Date(deactivatedAt).toLocaleDateString("en-AU")})` : ""}${deactivatedReason ? `: ${deactivatedReason}` : ""}.`}
          </p>
        </div>
      </div>
      {canToggle && (
        <button type="button" onClick={() => void toggle()} disabled={busy}
          className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-black transition disabled:opacity-50 ${active ? "bg-red-600 text-white hover:bg-red-700" : "bg-green-600 text-white hover:bg-green-700"}`}>
          <Power size={16} /> {active ? "Deactivate club" : "Reactivate club"}
        </button>
      )}
    </div>
  );
}
