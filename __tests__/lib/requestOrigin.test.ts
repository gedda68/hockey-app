import { describe, expect, it } from "vitest";
import { requestOrigin } from "@/lib/shop/origin";

const req = (h: Record<string, string>) => ({ headers: new Headers(h), nextUrl: { origin: "http://localhost:3001" } });
describe("requestOrigin", () => {
  it("keeps the club's own domain", () => {
    expect(requestOrigin(req({ host: "chc.localhost:3001" }))).toBe("http://chc.localhost:3001");
    expect(requestOrigin(req({ "x-forwarded-host": "shop.chc.org.au", "x-forwarded-proto": "https" }))).toBe("https://shop.chc.org.au");
  });
  it("uses https for a real domain with no proxy header, and falls back on a bad host", () => {
    expect(requestOrigin(req({ host: "chc.example.com" }))).toBe("https://chc.example.com");
    expect(requestOrigin(req({ host: "evil.com/<x>" }))).toBe("http://localhost:3001");
  });
});
