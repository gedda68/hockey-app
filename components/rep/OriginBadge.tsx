// A small badge showing where a selected player came from: the club (city/regional teams) or the association (state teams),
// in that organisation's logo and colours.
import type { Player } from "@/app/(admin)/admin/types";

type Origin = NonNullable<Player["origin"]>;

export default function OriginBadge({ origin, fallbackName }: { origin?: Origin; fallbackName?: string }) {
  if (!origin) return fallbackName ? <span className="text-[10px] font-bold uppercase text-slate-400 tracking-tighter">{fallbackName}</span> : null;
  const initials = origin.name.split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
  return (
    <span
      className="inline-flex max-w-full items-center gap-1.5 rounded-full py-0.5 pl-0.5 pr-2 text-[10px] font-black uppercase tracking-tight"
      style={{ backgroundColor: origin.primary, color: origin.secondary, border: `1.5px solid ${origin.secondary}` }}
      title={`${origin.kind === "club" ? "Club" : "Association"}: ${origin.name}`}
    >
      <span className="flex h-5 w-5 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white text-[8px]" style={{ color: origin.primary }}>
        {origin.logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={origin.logo} alt="" className="h-full w-full object-contain" />
        ) : initials}
      </span>
      <span className="truncate">{origin.name}</span>
    </span>
  );
}
