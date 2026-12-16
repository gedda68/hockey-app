"use client";

// Sends a sample of visitors' page timings (counts only, no identity) so the page-speed budget can be checked against real use.
import { useReportWebVitals } from "next/web-vitals";

const SAMPLE = 0.2;
const keep = typeof Math.random === "function" ? Math.random() < SAMPLE : false;

export default function WebVitals() {
  useReportWebVitals((m) => {
    if (!keep || !["LCP", "INP", "CLS", "FCP", "TTFB"].includes(m.name)) return;
    const body = JSON.stringify({ name: m.name, value: m.value, path: window.location.pathname });
    try {
      if (navigator.sendBeacon) navigator.sendBeacon("/api/public/web-vitals", new Blob([body], { type: "application/json" }));
      else void fetch("/api/public/web-vitals", { method: "POST", body, keepalive: true, headers: { "Content-Type": "application/json" } });
    } catch { /* timing is optional */ }
  });
  return null;
}
