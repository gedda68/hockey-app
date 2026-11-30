import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Hockey",
    short_name: "Hockey",
    description: "Fixtures, results, nominations and notifications for your club and association.",
    start_url: "/admin/dashboard",
    scope: "/",
    display: "standalone",
    background_color: "#06054e",
    theme_color: "#06054e",
    icons: [
      { src: "/icons/app-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/app-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/app-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
