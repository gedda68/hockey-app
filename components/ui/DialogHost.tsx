"use client";

// Shows the dialogs asked for by askConfirm() and askText() (lib/ui/dialogs.ts). Mounted once in the root layout.

import { useEffect, useRef, useState } from "react";
import { answerDialog, isDangerous, registerDialogHost, type DialogRequest } from "@/lib/ui/dialogs";

export default function DialogHost() {
  const [req, setReq] = useState<DialogRequest | null>(null);
  const [text, setText] = useState("");
  const okRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    registerDialogHost((r) => { setReq(r); setText(r?.initial ?? ""); });
    return () => registerDialogHost(null);
  }, []);
  useEffect(() => { if (req) (req.kind === "text" ? inputRef.current : okRef.current)?.focus(); }, [req]);
  if (!req) return null;

  const cancel = () => answerDialog(req.id, req.kind === "confirm" ? false : null);
  const ok = () => answerDialog(req.id, req.kind === "confirm" ? true : text);
  const danger = req.kind === "confirm" && isDangerous(req.message);

  return (
    <div className="fixed inset-0 z-[100000] flex items-center justify-center bg-black/50 p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) cancel(); }}>
      <div role="alertdialog" aria-modal="true" aria-labelledby="dlg-msg" onKeyDown={(e) => { if (e.key === "Escape") cancel(); }} className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
        <p id="dlg-msg" className="whitespace-pre-line text-sm font-bold text-slate-800">{req.message}</p>
        {req.kind === "text" && (
          <input ref={inputRef} aria-labelledby="dlg-msg" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") ok(); }} className="mt-4 w-full rounded-xl border-2 border-slate-200 px-3 py-2 text-sm" />
        )}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={cancel} className="rounded-xl border-2 border-slate-200 px-4 py-2 text-sm font-black text-slate-700">Cancel</button>
          <button ref={okRef} type="button" onClick={ok} className={`rounded-xl px-4 py-2 text-sm font-black text-white ${danger ? "bg-red-600" : "bg-[#06054e]"}`}>{req.kind === "confirm" ? (danger ? "Yes, continue" : "OK") : "OK"}</button>
        </div>
      </div>
    </div>
  );
}
