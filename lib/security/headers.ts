// lib/security/headers.ts — response headers sent on every page and route (wired up in next.config.ts).
// The content security policy is report-only: the browser logs what it would block (see the console) but blocks nothing,
// so it can be tightened from real evidence before it is enforced.

type Header = { key: string; value: string };

/** Where the site legitimately loads things from. Anything else shows up as a report-only violation. */
export const CSP_REPORT_ONLY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://js.stripe.com https://www.paypal.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https://api.stripe.com https://*.public.blob.vercel-storage.com",
  "frame-src 'self' https://js.stripe.com https://www.youtube.com https://www.youtube-nocookie.com https://player.vimeo.com https://www.google.com https://maps.google.com https://www.paypal.com",
  "media-src 'self' blob: https:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
  // Where the browser sends what it would have blocked (a log line only; see app/api/public/csp-report).
  "report-uri /api/public/csp-report",
].join("; ");

export function securityHeaders(o: { production: boolean }): Header[] {
  const h: Header[] = [
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "X-Frame-Options", value: "SAMEORIGIN" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    // Nothing here uses the camera, microphone or location; payment is allowed for the checkout.
    { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(self)" },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
    { key: "Content-Security-Policy-Report-Only", value: CSP_REPORT_ONLY },
  ];
  // Browsers only honour this over HTTPS; kept out of local development so http://localhost is never pinned.
  if (o.production) h.push({ key: "Strict-Transport-Security", value: "max-age=31536000" });
  return h;
}
