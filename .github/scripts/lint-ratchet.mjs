// Lint ratchet: ESLint warnings are tolerated tech debt, but the count may never grow.
//   node .github/scripts/lint-ratchet.mjs lint.json          → fail if warnings > baseline
//   node .github/scripts/lint-ratchet.mjs lint.json --update → rewrite the baseline (only ever lower it)
import { readFileSync, writeFileSync } from "node:fs";

const [report, flag] = process.argv.slice(2);
const baselineFile = new URL("../lint-baseline.json", import.meta.url);
const results = JSON.parse(readFileSync(report, "utf8"));
const errors = results.reduce((n, f) => n + f.errorCount, 0);
const warnings = results.reduce((n, f) => n + f.warningCount, 0);
const baseline = JSON.parse(readFileSync(baselineFile, "utf8")).warnings;

if (flag === "--update") {
  writeFileSync(baselineFile, JSON.stringify({ warnings }, null, 2) + "\n");
  console.log(`Baseline set to ${warnings} warnings (was ${baseline}).`);
  process.exit(0);
}
console.log(`ESLint: ${errors} errors, ${warnings} warnings (baseline ${baseline}).`);
if (errors > 0) { console.error("Lint errors must be zero."); process.exit(1); }
if (warnings > baseline) {
  console.error(`Warnings rose by ${warnings - baseline}. Fix them, don't add new ones.`);
  process.exit(1);
}
if (warnings < baseline) console.log(`Warnings fell by ${baseline - warnings}: run with --update and commit the lower baseline.`);
