// lib/security/cspReport.ts — turns a browser's content-security-policy violation report into one short, privacy-safe line.
// Only the rule that was hit and the host of what was blocked are kept; no page address, query, or visitor detail.

export interface CspLine { directive: string; blocked: string; sample?: string }

const clip = (v: unknown, n: number) => String(v ?? "").slice(0, n);

function blockedHost(v: unknown): string {
  const s = clip(v, 300);
  if (!s) return "inline";
  if (["inline", "eval", "data", "blob", "self"].includes(s)) return s;
  try { return new URL(s).host || s; } catch { return clip(s, 60); }
}

/** Accepts both report formats: the older {"csp-report": {...}} and the newer Reporting API list. Anything else gives []. */
export function parseCspReports(body: unknown): CspLine[] {
  const out: CspLine[] = [];
  const items = Array.isArray(body) ? body : [body];
  for (const it of items.slice(0, 10)) {
    if (!it || typeof it !== "object") continue;
    const o = it as Record<string, unknown>;
    const r = (o["csp-report"] ?? (o.type === "csp-violation" ? o.body : null)) as Record<string, unknown> | null;
    if (!r || typeof r !== "object") continue;
    const directive = clip(r["effective-directive"] ?? r.effectiveDirective ?? r["violated-directive"] ?? r.violatedDirective, 40).split(" ")[0] || "unknown";
    const blocked = blockedHost(r["blocked-uri"] ?? r.blockedURL ?? r.blockedUri);
    const sample = clip(r["script-sample"] ?? r.sample, 0);
    out.push({ directive, blocked, ...(sample ? { sample } : {}) });
  }
  return out;
}
