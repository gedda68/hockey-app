// Map with a pin for an event, from its venue address (or the short location text). Uses the same keyless Google
// Maps embed as the club contact card. Shows nothing until there is a place to look up (address, suburb, venue name or location text).

export interface EventMapPlace {
  name?: string;
  address?: string;
  suburb?: string;
  state?: string;
  postcode?: string;
  /** Short location text, used when there is no street address or suburb */
  location?: string;
}

export function mapQuery(p: EventMapPlace): string {
  const hasAddress = Boolean(p.address?.trim() || p.suburb?.trim());
  const parts = hasAddress
    ? [p.name, p.address, p.suburb, p.state, p.postcode, "Australia"]
    : [p.location || p.name, "Australia"];
  return parts.map((x) => (x ?? "").trim()).filter(Boolean).join(", ");
}

export function hasMappablePlace(p: EventMapPlace): boolean {
  return Boolean(p.address?.trim() || p.suburb?.trim() || p.location?.trim() || p.name?.trim());
}

export default function EventMap({ place, height = 260, className = "" }: { place: EventMapPlace; height?: number; className?: string }) {
  if (!hasMappablePlace(place)) return null;
  const q = encodeURIComponent(mapQuery(place));
  return (
    <div className={`overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 ${className}`}>
      <iframe
        title="Event location map"
        src={`https://maps.google.com/maps?q=${q}&z=15&ie=UTF8&output=embed`}
        width="100%"
        height={height}
        style={{ border: 0, display: "block" }}
        loading="lazy"
        referrerPolicy="no-referrer-when-downgrade"
        allowFullScreen
      />
      <a
        href={`https://www.google.com/maps/search/?api=1&query=${q}`}
        target="_blank"
        rel="noopener noreferrer"
        className="block bg-white px-3 py-2 text-center text-xs font-black uppercase tracking-wide text-slate-600 hover:text-[var(--brand-ink,#06054e)]"
      >
        Open in Google Maps ↗
      </a>
    </div>
  );
}
