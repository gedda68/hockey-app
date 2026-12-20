import type { MetadataRoute } from "next";
import { isTrainingMode } from "@/lib/dbName";
import { requestMetadataBase } from "@/lib/tenant/requestMetadataBase";

export default async function robots(): Promise<MetadataRoute.Robots> {
  const base = await requestMetadataBase();
  const sitemap = new URL("/sitemap.xml", base).href;
  // A training site is never for search engines.
  if (isTrainingMode()) return { rules: [{ userAgent: "*", disallow: "/" }] };

  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: [
          "/admin/", "/api/",
          // Signed-in tools, orders and sign-in steps, and personal profiles (players, officials, people).
          "/my-", "/change-password", "/two-step", "/shop-order/", "/league/login", "/league/join", "/league/verify",
          "/nominate", "/nomination-status", "/competitions/my-fixtures",
          "/competitions/players/", "/competitions/people/", "/competitions/officials/",
        ],
      },
    ],
    sitemap,
  };
}
