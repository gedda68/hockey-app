import { createHash } from "crypto";

/** Stable id for a partner row (name + URL), with no end-user personal information. */
export function partnerRefFromRow(name: string, url?: string): string {
  const n = name.trim().toLowerCase();
  const u = (url ?? "").trim().toLowerCase();
  return createHash("sha256").update(`${n}|${u}`, "utf8").digest("hex").slice(0, 20);
}
