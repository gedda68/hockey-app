import { afterEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { generateKeyPairSync } from "node:crypto";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { decodeJwt, decodeProtectedHeader } from "jose";
import { applePass, codeFromScan, evaluateCheckIn, googleSaveUrl, newTicketCode, qrPng, qrSvg, samsungSaveUrl, ticketUrl, walletSupport, type Ticket } from "@/lib/shop/tickets";

const t: Ticket = { ticketId: "TKT-1", code: "A".repeat(22), orderId: "ORD-1", scopeType: "club", scopeId: "c1", productId: "prod-1", eventName: "Club dinner", eventDate: "2026-12-20T09:00:00.000Z", eventPlace: "Clubhouse", variantLabel: "Adult", tierLabel: "Member", holder: "Sam Lee", ageBased: false, status: "valid", createdAt: "2026-12-01T00:00:00Z", orgName: "Northside HC" };
const url = ticketUrl("https://club.example", t.code);
const pem = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } }).privateKey;

afterEach(() => vi.unstubAllEnvs());

describe("ticket codes and QR", () => {
  it("makes 22-character codes that read back from a scan", () => {
    const c = newTicketCode();
    expect(c).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(newTicketCode()).not.toBe(c);
    expect(codeFromScan(ticketUrl("https://x.org", c))).toBe(c);
    expect(codeFromScan(`  ${c}  `)).toBe(c);
    expect(codeFromScan("hello")).toBeNull();
    expect(codeFromScan(`${ticketUrl("https://x.org", c)}/`)).toBe(c);
  });
  it("draws the QR code as SVG and PNG", async () => {
    expect(await qrSvg(url)).toContain("<svg");
    expect((await qrPng(url)).subarray(1, 4).toString()).toBe("PNG");
  });
});

describe("check-in verdicts", () => {
  it("lets a valid ticket in and flags unpaid and age-checked tickets", () => {
    expect(evaluateCheckIn({ status: "valid", ageBased: false }, "paid")).toEqual({ result: "ok", unpaid: false, checkAge: false });
    expect(evaluateCheckIn({ status: "valid", ageBased: true }, "awaiting_payment")).toEqual({ result: "ok", unpaid: true, checkAge: true });
  });
  it("turns away used, void, cancelled and refunded tickets", () => {
    expect(evaluateCheckIn({ status: "checked_in", checkedInAt: "T", ageBased: false }, "paid")).toEqual({ result: "already", at: "T" });
    expect(evaluateCheckIn({ status: "void", ageBased: false }, "paid")).toEqual({ result: "void" });
    expect(evaluateCheckIn({ status: "valid", ageBased: false }, "refunded")).toEqual({ result: "void" });
    expect(evaluateCheckIn({ status: "valid", ageBased: false }, "cancelled")).toEqual({ result: "void" });
  });
});

describe("wallets", () => {
  it("reports which wallets are set up", () => {
    expect(walletSupport()).toEqual({ apple: false, google: false, samsung: false });
    vi.stubEnv("GOOGLE_WALLET_ISSUER_ID", "1"); vi.stubEnv("GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL", "a@b.iam"); vi.stubEnv("GOOGLE_WALLET_PRIVATE_KEY", "k");
    expect(walletSupport().google).toBe(true);
  });
  it("signs a Google Wallet save link carrying the class and the ticket", async () => {
    const link = await googleSaveUrl(t, url, "https://club.example", { issuerId: "3388", email: "svc@proj.iam.gserviceaccount.com", privateKey: pem });
    expect(link).toMatch(/^https:\/\/pay\.google\.com\/gp\/v\/save\/ey/);
    const claims = decodeJwt(link.split("/save/")[1]) as { iss: string; aud: string; typ: string; origins: string[]; payload: { eventTicketObjects: { barcode: { type: string; value: string }; classId: string; ticketHolderName: string }[]; eventTicketClasses: { id: string; eventName: { defaultValue: { value: string } } }[] } };
    expect(claims).toMatchObject({ iss: "svc@proj.iam.gserviceaccount.com", aud: "google", typ: "savetowallet", origins: ["https://club.example"] });
    expect(claims.payload.eventTicketObjects[0]).toMatchObject({ barcode: { type: "QR_CODE", value: url }, ticketHolderName: "Sam Lee", classId: claims.payload.eventTicketClasses[0].id });
    expect(claims.payload.eventTicketClasses[0].eventName.defaultValue.value).toBe("Club dinner");
  });
  it("signs a Samsung Wallet link with the barcode and partner headers", async () => {
    const link = await samsungSaveUrl(t, url, { certificateId: "CERT", partnerId: "P1", cardId: "CARD1", privateKey: pem });
    expect(link).toMatch(/^https:\/\/a\.swallet\.link\/atw\/v3\/CERT\/CARD1#Clip\?cdata=ey/);
    const jwt = link.split("cdata=")[1];
    expect(decodeProtectedHeader(jwt)).toMatchObject({ alg: "RS256", cty: "CARD", ver: "3", certificateId: "CERT", partnerId: "P1" });
    const card = (decodeJwt(jwt) as { card: { data: { attributes: Record<string, string> }[] } }).card.data[0].attributes;
    expect(card).toMatchObject({ title: "Club dinner", "barcode.value": url, user: "Sam Lee" });
  });
  it("builds a signed .pkpass for Apple Wallet", async () => {
    const dir = mkdtempSync(join(tmpdir(), "pass-"));
    try {
      execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", join(dir, "k.pem"), "-out", join(dir, "c.pem"), "-subj", "/CN=Test Pass/", "-days", "2"], { stdio: "ignore" });
    } catch { return; } // no openssl on this machine: skip
    const cert = readFileSync(join(dir, "c.pem")), key = readFileSync(join(dir, "k.pem"));
    const buf = await applePass(t, url, { wwdr: cert, signerCert: cert, signerKey: key, passTypeId: "pass.org.example.ticket", teamId: "TEAM123456" });
    expect(buf.subarray(0, 2).toString()).toBe("PK"); // a zip
    const text = buf.toString("latin1");
    for (const name of ["pass.json", "manifest.json", "signature", "icon.png"]) expect(text).toContain(name);
  });
});
