import { describe, it, expect } from "vitest";
import { IngestSchema, accuracyStats, eventFromSuggestion, wasCorrected, type SuggestionRow } from "@/lib/competitions/matchSuggestions";

const row = (o: Partial<SuggestionRow> = {}): SuggestionRow => ({
  suggestionId: "abc", fixtureId: "fx", seasonCompetitionId: "sc", owningAssociationId: "as", source: "ai:v1", externalId: "x1", status: "proposed",
  kind: "goal", teamId: "H", memberId: "m1", assistMemberId: null, outcome: null, minute: 12, period: 1, confidence: 0.9, videoTimeSec: 700, clipUrl: null, createdAt: "t", ...o,
});

describe("ingest validation", () => {
  const ok = { fixtureId: "fx", source: "ai:v1", suggestions: [{ externalId: "1", kind: "goal", teamId: "H", confidence: 0.8 }] };
  it("accepts a minimal suggestion", () => expect(IngestSchema.safeParse(ok).success).toBe(true));
  it("rejects confidence outside 0–1, unknown kinds and plain-http clips", () => {
    const bad = (s: object) => IngestSchema.safeParse({ ...ok, suggestions: [{ ...ok.suggestions[0], ...s }] }).success;
    expect(bad({ confidence: 1.2 })).toBe(false);
    expect(bad({ kind: "hat_trick" })).toBe(false);
    expect(bad({ clipUrl: "http://x.test/a.mp4" })).toBe(false);
    expect(bad({ clipUrl: "https://x.test/a.mp4" })).toBe(true);
  });
  it("rejects an empty list and unknown fields", () => {
    expect(IngestSchema.safeParse({ ...ok, suggestions: [] }).success).toBe(false);
    expect(IngestSchema.safeParse({ ...ok, extra: 1 }).success).toBe(false);
  });
});

describe("confirming", () => {
  it("builds the event with a fixed id, so confirming twice adds it once", () => {
    expect(eventFromSuggestion(row())).toMatchObject({ eventId: "ai-abc", kind: "goal", teamId: "H", memberId: "m1", minute: 12 });
  });
  it("applies the person's corrections", () => {
    expect(eventFromSuggestion(row(), { memberId: "m2", minute: 13 })).toMatchObject({ memberId: "m2", minute: 13 });
  });
  it("counts who/what changes as a correction but not the minute", () => {
    expect(wasCorrected(row(), { memberId: "m2" })).toBe(true);
    expect(wasCorrected(row(), { memberId: "m1", minute: 40 })).toBe(false);
    expect(wasCorrected(row(), {})).toBe(false);
  });
});

describe("accuracy", () => {
  it("is null until something is decided", () => {
    expect(accuracyStats([row()]).accuracyPct).toBeNull();
  });
  it("counts only unchanged confirmations as right, and splits by confidence", () => {
    const a = accuracyStats([
      row({ status: "confirmed", confidence: 0.95 }),
      row({ status: "confirmed", confidence: 0.92, corrected: true }),
      row({ status: "rejected", confidence: 0.6 }),
      row({ status: "confirmed", confidence: 0.6 }),
      row({ status: "proposed" }),
    ]);
    expect(a).toMatchObject({ proposed: 1, confirmed: 3, rejected: 1, exact: 2, corrected: 1, accuracyPct: 50 });
    expect(a.byConfidence.find((b) => b.band === "90–100%")).toMatchObject({ decided: 2, accuracyPct: 50 });
    expect(a.byConfidence.find((b) => b.band === "50–69%")).toMatchObject({ decided: 2, accuracyPct: 50 });
  });
});
