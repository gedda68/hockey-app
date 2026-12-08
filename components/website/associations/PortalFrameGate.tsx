"use client";

// Puts a page inside the association frame, except sign-in style pages that stand alone.

import { usePathname } from "next/navigation";

const STANDALONE = ["/login", "/two-step", "/change-password", "/forgot-password", "/reset-password"];
export const inPortalFrame = (pathname: string | null | undefined) =>
  // /clubs (the directory) is framed; a single club's pages (/clubs/<club>/…) use the club banner instead.
  !pathname?.startsWith("/clubs/") && !STANDALONE.some((p) => pathname === p || pathname?.startsWith(`${p}/`));

export default function PortalFrameGate({
  top, left, right, bottom, background, children,
}: {
  top: React.ReactNode; left: React.ReactNode; right: React.ReactNode; bottom: React.ReactNode;
  background?: string; children: React.ReactNode;
}) {
  const pathname = usePathname();
  if (!inPortalFrame(pathname)) return <>{children}</>;
  const sticky = "lg:sticky lg:top-[calc(var(--public-header-height)+0.75rem)] lg:max-h-[calc(100vh-var(--public-header-height)-4.5rem)] lg:self-start lg:overflow-y-auto";
  return (
    <div style={{ background }} className="min-h-screen">
      <div className="mx-auto grid max-w-[96rem] gap-4 px-4 py-4 sm:px-6 lg:grid-cols-[15rem_minmax(0,1fr)_20rem]">
        <aside aria-label="Site menu" className={`hidden lg:block ${sticky}`}>{left}</aside>
        <div className="min-w-0 space-y-4">
          {top}
          <div className="min-w-0 overflow-hidden rounded-3xl">{children}</div>
        </div>
        <aside aria-label="News, nominations and ladder" className={sticky}>{right}</aside>
      </div>
      {bottom}
    </div>
  );
}
