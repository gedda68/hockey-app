// lib/shop/tickets.ts — event tickets: a QR code for the door, and passes for Apple Wallet, Google Wallet and Samsung Wallet.
// Each wallet is switched on by its own settings and left out of the ticket page until they are present.
import { randomBytes } from "node:crypto";
import QRCode from "qrcode";
import { importPKCS8, SignJWT } from "jose";
import { PKPass } from "passkit-generator";
import { ICONS } from "@/lib/shop/walletAssets";

export interface Ticket {
  ticketId: string; code: string; orderId: string; scopeType: "club" | "association"; scopeId: string; productId: string;
  eventName: string; eventDate?: string; eventPlace?: string; variantLabel: string; tierLabel: string;
  holder: string; dob?: string; age?: number; ageBased: boolean;
  status: "valid" | "checked_in" | "void"; checkedInAt?: string; createdAt: string; orgName?: string;
}

/** An unguessable code for a ticket. The QR code carries a link containing it. */
export const newTicketCode = (): string => randomBytes(16).toString("base64url");
export const ticketUrl = (origin: string, code: string): string => `${origin}/ticket/${code}`;
/** The code in a scanned QR value: a full ticket link, or the bare code. */
export function codeFromScan(v: string): string | null {
  const m = v.trim().match(/(?:\/ticket\/)?([A-Za-z0-9_-]{22})\/?$/);
  return m ? m[1] : null;
}
export const qrSvg = (url: string): Promise<string> => QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M", width: 320 });
export const qrPng = (url: string): Promise<Buffer> => QRCode.toBuffer(url, { margin: 2, errorCorrectionLevel: "M", width: 640 });

// ── Which wallets are set up ─────────────────────────────────────────────────

const env = (k: string) => process.env[k]?.trim() || "";
const b64 = (k: string) => (env(k) ? Buffer.from(env(k), "base64") : null);
export function walletSupport(): { apple: boolean; google: boolean; samsung: boolean } {
  return {
    apple: !!(env("APPLE_PASS_TYPE_ID") && env("APPLE_TEAM_ID") && env("APPLE_PASS_SIGNER_CERT") && env("APPLE_PASS_SIGNER_KEY") && env("APPLE_WWDR_CERT")),
    google: !!(env("GOOGLE_WALLET_ISSUER_ID") && env("GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL") && env("GOOGLE_WALLET_PRIVATE_KEY")),
    samsung: !!(env("SAMSUNG_WALLET_CERTIFICATE_ID") && env("SAMSUNG_WALLET_PARTNER_ID") && env("SAMSUNG_WALLET_CARD_ID") && env("SAMSUNG_WALLET_PRIVATE_KEY")),
  };
}

// ── Apple Wallet (.pkpass) ───────────────────────────────────────────────────
//   APPLE_PASS_TYPE_ID, APPLE_TEAM_ID, APPLE_PASS_SIGNER_CERT, APPLE_PASS_SIGNER_KEY (both PEM, base64-encoded),
//   APPLE_PASS_KEY_PASSPHRASE (if the key has one), APPLE_WWDR_CERT (Apple's WWDR intermediate certificate, PEM, base64)

export async function applePass(t: Ticket, url: string, certs?: { wwdr: Buffer; signerCert: Buffer; signerKey: Buffer; signerKeyPassphrase?: string; passTypeId: string; teamId: string }): Promise<Buffer> {
  const c = certs ?? { wwdr: b64("APPLE_WWDR_CERT")!, signerCert: b64("APPLE_PASS_SIGNER_CERT")!, signerKey: b64("APPLE_PASS_SIGNER_KEY")!, signerKeyPassphrase: env("APPLE_PASS_KEY_PASSPHRASE") || undefined, passTypeId: env("APPLE_PASS_TYPE_ID"), teamId: env("APPLE_TEAM_ID") };
  const pass = new PKPass(
    { "icon.png": Buffer.from(ICONS[29], "base64"), "icon@2x.png": Buffer.from(ICONS[58], "base64"), "icon@3x.png": Buffer.from(ICONS[87], "base64") },
    { wwdr: c.wwdr, signerCert: c.signerCert, signerKey: c.signerKey, ...(c.signerKeyPassphrase ? { signerKeyPassphrase: c.signerKeyPassphrase } : {}) },
    { serialNumber: t.ticketId, passTypeIdentifier: c.passTypeId, teamIdentifier: c.teamId, organizationName: t.orgName ?? "Hockey", description: `${t.eventName} ticket`, backgroundColor: "rgb(6, 5, 78)", foregroundColor: "rgb(255, 255, 255)", labelColor: "rgb(200, 200, 255)" },
  );
  pass.type = "eventTicket";
  pass.primaryFields.push({ key: "event", label: "EVENT", value: t.eventName });
  if (t.eventDate) { pass.secondaryFields.push({ key: "when", label: "WHEN", value: new Date(t.eventDate), dateStyle: "PKDateStyleMedium", timeStyle: "PKDateStyleShort" }); pass.setRelevantDate(new Date(t.eventDate)); }
  if (t.eventPlace) pass.secondaryFields.push({ key: "where", label: "WHERE", value: t.eventPlace });
  pass.auxiliaryFields.push({ key: "holder", label: "NAME", value: t.holder }, { key: "type", label: "TICKET", value: `${t.variantLabel} (${t.tierLabel})` });
  pass.setBarcodes({ message: url, format: "PKBarcodeFormatQR", messageEncoding: "iso-8859-1", altText: t.code.slice(0, 8) });
  return pass.getAsBuffer();
}

// ── Google Wallet ────────────────────────────────────────────────────────────
//   GOOGLE_WALLET_ISSUER_ID, GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL, GOOGLE_WALLET_PRIVATE_KEY (PEM; \n allowed)
// The class and the ticket travel inside the signed link, so no calls to Google are needed to hand one out.

export async function googleSaveUrl(t: Ticket, url: string, origin: string, cfg?: { issuerId: string; email: string; privateKey: string }): Promise<string> {
  const c = cfg ?? { issuerId: env("GOOGLE_WALLET_ISSUER_ID"), email: env("GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL"), privateKey: env("GOOGLE_WALLET_PRIVATE_KEY").replace(/\\n/g, "\n") };
  const safe = (s: string) => s.replace(/[^A-Za-z0-9._-]/g, "_");
  const classId = `${c.issuerId}.event_${safe(t.productId)}`;
  const loc = (v: string) => ({ defaultValue: { language: "en-AU", value: v } });
  const eventClass = { id: classId, issuerName: t.orgName ?? "Hockey", reviewStatus: "UNDER_REVIEW", eventName: loc(t.eventName), ...(t.eventPlace ? { venue: { name: loc(t.eventPlace), address: loc(t.eventPlace) } } : {}), ...(t.eventDate ? { dateTime: { start: new Date(t.eventDate).toISOString() } } : {}) };
  const obj = { id: `${c.issuerId}.ticket_${safe(t.ticketId)}`, classId, state: "ACTIVE", ticketHolderName: t.holder, ticketType: loc(`${t.variantLabel} (${t.tierLabel})`), barcode: { type: "QR_CODE", value: url, alternateText: t.code.slice(0, 8) } };
  const key = await importPKCS8(c.privateKey, "RS256");
  const jwt = await new SignJWT({ iss: c.email, aud: "google", typ: "savetowallet", origins: [origin], payload: { eventTicketClasses: [eventClass], eventTicketObjects: [obj] } }).setProtectedHeader({ alg: "RS256", typ: "JWT" }).setIssuedAt().sign(key);
  return `https://pay.google.com/gp/v/save/${jwt}`;
}

// ── Samsung Wallet ───────────────────────────────────────────────────────────
//   SAMSUNG_WALLET_CERTIFICATE_ID, SAMSUNG_WALLET_PARTNER_ID, SAMSUNG_WALLET_CARD_ID, SAMSUNG_WALLET_PRIVATE_KEY (PKCS8 PEM)
// Needs an approved Samsung Wallet partner account and card template. Follows Samsung's "Add to Wallet" link format; confirm
// the attribute names against your approved card template. (Samsung phones can also use Google Wallet.)

export async function samsungSaveUrl(t: Ticket, url: string, cfg?: { certificateId: string; partnerId: string; cardId: string; privateKey: string }): Promise<string> {
  const c = cfg ?? { certificateId: env("SAMSUNG_WALLET_CERTIFICATE_ID"), partnerId: env("SAMSUNG_WALLET_PARTNER_ID"), cardId: env("SAMSUNG_WALLET_CARD_ID"), privateKey: env("SAMSUNG_WALLET_PRIVATE_KEY").replace(/\\n/g, "\n") };
  const key = await importPKCS8(c.privateKey, "RS256");
  const start = t.eventDate ? new Date(t.eventDate).getTime() : undefined;
  const cdata = await new SignJWT({ card: { type: "ticket", subType: "entrances", data: [{ refId: t.ticketId, createdAt: Date.now(), language: "en", attributes: { title: t.eventName, ...(start ? { startDate: start } : {}), ...(t.eventPlace ? { location: t.eventPlace } : {}), "user": t.holder, "grade": `${t.variantLabel} (${t.tierLabel})`, "barcode.value": url, "barcode.serialType": "QRCODE", "barcode.ptFormat": "QRCODE" } }] } })
    .setProtectedHeader({ alg: "RS256", cty: "CARD", ver: "3", certificateId: c.certificateId, partnerId: c.partnerId, utc: Date.now() } as never).sign(key);
  return `https://a.swallet.link/atw/v3/${encodeURIComponent(c.certificateId)}/${encodeURIComponent(c.cardId)}#Clip?cdata=${cdata}`;
}

// ── Door check-in ────────────────────────────────────────────────────────────

export type CheckIn =
  | { result: "ok"; unpaid: boolean; checkAge: boolean }
  | { result: "already"; at?: string }
  | { result: "void" };

/** What the door should do with a scanned ticket. A ticket whose order isn't paid yet still gets in, but the door is told to take payment. */
export function evaluateCheckIn(t: Pick<Ticket, "status" | "checkedInAt" | "ageBased">, orderStatus: string): CheckIn {
  if (t.status === "void" || orderStatus === "cancelled" || orderStatus === "refunded") return { result: "void" };
  if (t.status === "checked_in") return { result: "already", at: t.checkedInAt };
  return { result: "ok", unpaid: orderStatus === "awaiting_payment", checkAge: t.ageBased };
}
