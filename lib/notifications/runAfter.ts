// Runs slow, non-essential work (sending notifications) after the response has gone out. Outside a request
// (tests, scripts) it simply runs. A failure here never reaches the person who made the change.

import { after } from "next/server";

export function runAfter(work: () => Promise<unknown>): void {
  const safe = () => work().catch((e) => console.error("[runAfter]", e));
  try {
    after(safe);
  } catch {
    void safe();
  }
}
