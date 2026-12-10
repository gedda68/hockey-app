// lib/auth/idleNotice.ts — after an idle sign-out the person lands on the home page with ?reason=idle. The page shows a
// short notice, then the address goes back to the plain home page.
export const IDLE_NOTICE_MS = 4000;

export const isIdleLanding = (search: string): boolean => new URLSearchParams(search).get("reason") === "idle";

/** The same address without the idle marker (other parameters are kept). */
export function withoutIdleMarker(pathname: string, search: string, hash = ""): string {
  const p = new URLSearchParams(search);
  p.delete("reason");
  const q = p.toString();
  return `${pathname}${q ? `?${q}` : ""}${hash}`;
}
