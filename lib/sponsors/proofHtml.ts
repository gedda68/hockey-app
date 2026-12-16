// lib/sponsors/proofHtml.ts — a one-page proof of delivery for a booked sponsor: what was agreed and what was delivered.
// A page the club can send or print to PDF. Pure.

import { PACE_LABELS, PLACEMENT_LABELS, type Booking, type DeliveryDetail } from "@/lib/sponsors/bookings";

const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const n = (v: number) => v.toLocaleString("en-AU");
const dateText = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-AU", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export interface ProofPage { orgName: string; booking: Booking; delivery: DeliveryDetail; color?: string; generatedAt: Date }

/** One plain sentence a sponsor can read first. */
export function proofSummary(b: Booking, d: DeliveryDetail): string {
  const shown = `${n(d.impressions)} time${d.impressions === 1 ? "" : "s"}`;
  if (d.state === "upcoming") return `This booking starts on ${dateText(b.startDate)}. Nothing has been shown yet.`;
  if (!d.agreed) return `Your logo was shown ${shown} and visited ${n(d.clicks)} time${d.clicks === 1 ? "" : "s"} ${d.state === "ended" ? "over the booking" : "so far"}.`;
  if (d.impressions >= d.agreed) return `Delivered in full: your logo was shown ${shown} against the ${n(d.agreed)} agreed.`;
  if (d.state === "ended") return `Your logo was shown ${shown} against the ${n(d.agreed)} agreed (${d.percent}%). The booking has ended ${n(d.agreed - d.impressions)} short of the agreed number.`;
  return `So far your logo has been shown ${shown} (${d.percent}% of the ${n(d.agreed)} agreed), with ${d.daysLeft} day${d.daysLeft === 1 ? "" : "s"} left.`;
}

export function renderProofOfDelivery(p: ProofPage): string {
  const b = p.booking, d = p.delivery, color = /^#[0-9a-f]{6}$/i.test(p.color ?? "") ? p.color! : "#06054e";
  const max = Math.max(1, ...d.daily.map((x) => x.impressions));
  const W = 720, H = 140, bw = W / Math.max(1, d.daily.length);
  const bars = d.daily.map((x, i) => `<rect x="${(i * bw).toFixed(2)}" y="${(H - (x.impressions / max) * H).toFixed(2)}" width="${Math.max(1, bw - 1).toFixed(2)}" height="${((x.impressions / max) * H).toFixed(2)}" fill="${color}" opacity="0.85"><title>${esc(x.day)}: ${x.impressions} shown, ${x.clicks} clicks</title></rect>`).join("");
  const sources = ([["site", "Public website"], ["portal", "Members' portal"]] as const).filter(([k]) => d.bySource[k].impressions || d.bySource[k].clicks).map(([k, label]) => `<tr><td>${label}</td><td>${n(d.bySource[k].impressions)}</td><td>${n(d.bySource[k].clicks)}</td></tr>`).join("");
  const pct = d.percent === null ? 0 : Math.min(100, d.percent);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(b.partnerName)} proof of delivery</title><style>
body{font-family:Arial,Helvetica,sans-serif;color:#334155;max-width:760px;margin:24px auto;padding:0 16px}
h1{color:${color};margin:0 0 4px;font-size:26px}.sub{color:#64748b;margin:0 0 16px}.lead{font-size:16px;font-weight:bold;color:#0f172a;margin:0 0 20px}
.cards{display:flex;gap:12px;flex-wrap:wrap;margin:0 0 20px}.card{flex:1;min-width:150px;border:2px solid #e2e8f0;border-radius:14px;padding:14px}
.card b{display:block;font-size:30px;color:${color}}.card span{font-size:12px;font-weight:bold;text-transform:uppercase;letter-spacing:.05em;color:#64748b}
.bar{height:14px;border-radius:99px;background:#e2e8f0;overflow:hidden;margin:6px 0 20px}.bar i{display:block;height:100%;background:${color}}
table{width:100%;border-collapse:collapse;margin:8px 0 20px}th,td{text-align:left;padding:8px;border-bottom:1px solid #e2e8f0;font-size:14px}th{font-size:12px;text-transform:uppercase;color:#64748b}
h2{font-size:16px;margin:20px 0 6px}.foot{font-size:12px;color:#94a3b8;margin-top:28px}@media print{body{margin:0}}
</style></head><body>
<h1>${esc(b.partnerName)}</h1>
<p class="sub">Proof of delivery from ${esc(p.orgName)} · ${esc(dateText(b.startDate))} to ${esc(dateText(b.endDate))}</p>
<p class="lead">${esc(proofSummary(b, d))}</p>
<div class="cards">
<div class="card"><b>${n(d.impressions)}</b><span>Times your logo was shown</span></div>
${d.agreed ? `<div class="card"><b>${n(d.agreed)}</b><span>Agreed</span></div>` : ""}
<div class="card"><b>${n(d.clicks)}</b><span>Visits to your website</span></div>
</div>
${d.agreed ? `<div class="bar" role="img" aria-label="${pct}% delivered"><i style="width:${pct}%"></i></div>` : ""}
<h2>The booking</h2>
<table><tbody>
<tr><td>Dates</td><td>${esc(dateText(b.startDate))} to ${esc(dateText(b.endDate))} (${d.totalDays} day${d.totalDays === 1 ? "" : "s"})</td></tr>
<tr><td>Where it appears</td><td>${esc(PLACEMENT_LABELS[b.placement])}</td></tr>
${d.agreed ? `<tr><td>Agreed shows</td><td>${n(d.agreed)}</td></tr>` : ""}
<tr><td>Status</td><td>${esc(d.state === "ended" ? "Ended" : d.state === "running" ? "Running" : d.state === "upcoming" ? "Not started" : "Cancelled")}${d.agreed ? ` · ${esc(PACE_LABELS[d.pace])}` : ""}</td></tr>
</tbody></table>
${d.daily.length ? `<h2>Shown each day</h2><svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Daily shows">${bars}</svg>` : ""}
${sources ? `<h2>Where it was seen</h2><table><thead><tr><th>Where</th><th>Shown</th><th>Clicks</th></tr></thead><tbody>${sources}</tbody></table>` : ""}
<p class="foot">Counts are page views and link clicks, added up by day, taken from ${esc(p.orgName)}'s own records. No names, accounts or device details are recorded. Generated ${esc(p.generatedAt.toLocaleDateString("en-AU", { day: "numeric", month: "long", year: "numeric", timeZone: "Australia/Brisbane" }))}.</p>
</body></html>`;
}
