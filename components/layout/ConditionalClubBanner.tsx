"use client";

import { usePathname } from "next/navigation";

/** Shows the club banner on every public page of a club portal (not admin). */
export default function ConditionalClubBanner({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  if (pathname?.startsWith("/admin") || pathname?.startsWith("/overlay")) return null;
  return <>{children}</>;
}
