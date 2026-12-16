//import type { NextConfig } from "next";
import { securityHeaders } from "./lib/security/headers";

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Development only: lets a phone on the same wifi open the site on this computer's address (for example
  // http://192.168.1.20:3001) without the dev server refusing its requests. Has no effect on a live site.
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*", "172.16.*.*", "172.17.*.*", "172.18.*.*", "172.19.*.*", "172.2*.*.*", "172.30.*.*", "172.31.*.*"],
  images: {
    // Remote club logos used by imported data (next/image needs each host listed)
    remotePatterns: [
      // Altius (hockeybrisbane.altius.live) — logos of clubs created by the Altius import
      { protocol: "https", hostname: "hockey-cdn.altius.live", pathname: "/**" },
      // Brisbane Hockey Association website (Revolutionise CDN) — BHA club logos
      { protocol: "https", hostname: "cdn.revolutionise.com.au", pathname: "/**" },
      // Files uploaded to Vercel Blob (photos, logos, news pictures)
      { protocol: "https", hostname: "*.public.blob.vercel-storage.com", pathname: "/**" },
    ],
  },
  async headers() {
    return [
      // Security headers on everything (see lib/security/headers.ts).
      { source: "/:path*", headers: securityHeaders({ production: process.env.NODE_ENV === "production" }) },
      // The service worker must always be fetched fresh, and may control the whole site.
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
      // CDN-friendly caching for uploaded media (immutable filenames).
      {
        source: "/uploads/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
    ];
  },
  async redirects() {
    return [
      {
        source: "/admin",
        destination: "/admin/dashboard",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
