// The address the customer is actually on (their club or association domain), so links we build for them - the payment page,
// card and PayPal return links, the order email - stay on that domain. nextUrl.origin can report the server's own host
// (localhost) instead, which is the wrong site.

export function requestOrigin(request: { headers: Headers; nextUrl: { origin: string } }): string {
  const host = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() || request.headers.get("host") || "";
  if (!/^[A-Za-z0-9.-]+(:\d{1,5})?$/.test(host)) return request.nextUrl.origin;
  const local = /^([^.]+\.)*localhost(:\d+)?$/i.test(host) || /^127\.0\.0\.1(:\d+)?$/.test(host);
  const proto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  return `${proto === "http" || proto === "https" ? proto : local ? "http" : "https"}://${host}`;
}
