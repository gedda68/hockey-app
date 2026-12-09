// The one "Back" control used across the site: a small pill button with an arrow, instead of a bare text link.
// Use `href` for navigation or `onClick` for a back step inside a page; `tone="onDark"` when it sits on a coloured banner.

import Link from "next/link";
import { ArrowLeft } from "lucide-react";

const BASE = "inline-flex w-fit items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold shadow-sm transition focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500";
const TONES = {
  light: "border-slate-300 bg-white text-slate-700 hover:bg-slate-50 hover:text-[var(--brand-ink,#06054e)]",
  onDark: "border-white/40 bg-white/15 text-white hover:bg-white/25",
} as const;

export default function BackLink({
  href, onClick, children = "Back", tone = "light", className = "",
}: {
  href?: string; onClick?: () => void; children?: React.ReactNode; tone?: keyof typeof TONES; className?: string;
}) {
  const cls = `${BASE} ${TONES[tone]} ${className}`;
  const inner = (<><ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" />{children}</>);
  if (href !== undefined) return <Link href={href} className={cls}>{inner}</Link>;
  return <button type="button" onClick={onClick} className={cls}>{inner}</button>;
}
