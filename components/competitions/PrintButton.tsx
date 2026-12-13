"use client";

import { Printer } from "lucide-react";

export default function PrintButton() {
  return (
    <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-xl bg-[var(--brand-ink,#06054e)] px-4 py-2 text-sm font-black text-white print:hidden">
      <Printer size={16} aria-hidden /> Print or save as PDF
    </button>
  );
}
