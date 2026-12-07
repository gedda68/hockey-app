// lib/auth/devices.ts
// Recognising the device and place a login is used from, so a sign-in from somewhere new can be pointed out.
// A device is the browser and operating system (not a tracking id): "Chrome on Windows". Pure.

import { createHash } from "node:crypto";

export interface KnownDevice { id: string; label: string; country?: string; firstSeen: Date; lastSeen: Date }
export const MAX_KNOWN_DEVICES = 10;

export function describeDevice(ua: string | null | undefined): { browser: string; os: string; label: string } {
  const s = String(ua ?? "");
  const browser =
    /Edg\//.test(s) ? "Edge" : /OPR\/|Opera/.test(s) ? "Opera" : /Firefox\//.test(s) ? "Firefox"
    : /Chrome\//.test(s) || /CriOS\//.test(s) ? "Chrome" : /Safari\//.test(s) ? "Safari" : s ? "A browser" : "Unknown browser";
  const os =
    /Windows/.test(s) ? "Windows" : /iPhone|iPad|iPod|iOS/.test(s) ? "iOS" : /Android/.test(s) ? "Android"
    : /Mac OS X|Macintosh/.test(s) ? "macOS" : /CrOS/.test(s) ? "ChromeOS" : /Linux/.test(s) ? "Linux" : "unknown system";
  return { browser, os, label: `${browser} on ${os}` };
}

/** The same browser and system on the same login give the same id. */
export const deviceId = (accountKey: string, ua: string | null | undefined) => {
  const d = describeDevice(ua);
  return createHash("sha256").update(`${accountKey}|${d.browser}|${d.os}`).digest("hex").slice(0, 16);
};

export interface SignInAssessment {
  /** Nothing is flagged on a login's very first sign-in (there is nothing to compare with). */
  firstEver: boolean;
  newDevice: boolean;
  newCountry: boolean;
  /** Worth telling the person about. */
  warn: boolean;
  label: string;
  updated: KnownDevice[];
}

export function assessSignIn(
  known: KnownDevice[],
  now: Date,
  x: { accountKey: string; userAgent?: string | null; country?: string | null },
): SignInAssessment {
  const id = deviceId(x.accountKey, x.userAgent);
  const { label } = describeDevice(x.userAgent);
  const country = x.country ? String(x.country).toUpperCase() : undefined;
  const firstEver = known.length === 0;
  const seen = known.find((k) => k.id === id);
  const newDevice = !firstEver && !seen;
  const newCountry = !firstEver && !!country && !known.some((k) => k.country === country);

  const rest = known.filter((k) => k.id !== id);
  const entry: KnownDevice = { id, label, country: country ?? seen?.country, firstSeen: seen?.firstSeen ?? now, lastSeen: now };
  const updated = [entry, ...rest].slice(0, MAX_KNOWN_DEVICES);
  return { firstEver, newDevice, newCountry, warn: newDevice || newCountry, label, updated };
}

/** "Brisbane, AU", "AU", or "" when unknown. */
export function placeLabel(city?: string | null, country?: string | null): string {
  const c = city ? decodeURIComponent(String(city)) : "";
  return [c, country ? String(country).toUpperCase() : ""].filter(Boolean).join(", ");
}
