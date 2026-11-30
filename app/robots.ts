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
        disallow: ["/admin/", "/api/"],
      },
    ],
    sitemap,
  };
}
