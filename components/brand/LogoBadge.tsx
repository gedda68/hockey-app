"use client";
// A round logo badge used in the site header and footer.
// - tries each URL in turn until one loads, then shows initials
// - roughly square logos stretch to fill the circle; wide/tall ones stay whole so they aren't cropped
// - light (white) logos get a dark backing so they stay visible

import { useState } from "react";

function isLight(img: HTMLImageElement): boolean {
  try {
    const c = document.createElement("canvas"); c.width = c.height = 24;
    const ctx = c.getContext("2d"); if (!ctx) return false;
    ctx.drawImage(img, 0, 0, 24, 24);
    const d = ctx.getImageData(0, 0, 24, 24).data;
    let n = 0, sum = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 40) { n++; sum += (d[i] + d[i + 1] + d[i + 2]) / 3; }
    return n > 20 && sum / n > 200;
  } catch { return false; } // cross-origin: can't inspect
}

export function LogoBadge({ urls, name, initials, className = "h-11 w-11", textClass = "text-xs" }: {
  urls: string[]; name: string; initials: string; className?: string; textClass?: string;
}) {
  const [i, setI] = useState(0);
  const [light, setLight] = useState(false);
  const [fill, setFill] = useState(false);
  return (
    <span className={`flex shrink-0 items-center justify-center overflow-hidden rounded-full ${light ? "bg-[var(--brand-frame,#06054e)]" : "bg-white"} ${className}`}>
      {i < urls.length
        // eslint-disable-next-line @next/next/no-img-element -- logo URL
        ? <img
            src={urls[i]} alt={name}
            onError={() => setI(i + 1)}
            onLoad={(e) => {
              const im = e.currentTarget; const r = im.naturalWidth / Math.max(1, im.naturalHeight);
              setFill(r > 0.8 && r < 1.25); setLight(isLight(im));
            }}
            className={`h-full w-full ${fill ? "object-cover" : "object-contain p-0.5"}`}
          />
        // The initials are only a picture of the name, so say the name.
        : <span role="img" aria-label={name} className={`${textClass} font-black text-[var(--brand-ink,#06054e)]`}><span aria-hidden>{initials}</span></span>}
    </span>
  );
}
