import { describe, expect, it } from "vitest";
import { MENTOR_AREAS, MentorReportBodySchema, averageRating, mentorReportProblem } from "@/lib/officiating/mentorReport";

const full = Object.fromEntries(MENTOR_AREAS.map((a) => [a.key, { positive: "Good" }]));

describe("umpire mentor reports", () => {
  it("covers the agreed areas", () => {
    expect(MENTOR_AREAS.map((a) => a.key)).toEqual(["positioning", "rules", "demeanor", "interaction", "teamwork", "other"]);
  });

  it("needs a rating and feedback in every area but 'other' to be handed in", () => {
    expect(mentorReportProblem({ rating: 7, areas: full })).toBeNull();
    expect(mentorReportProblem({ rating: null, areas: full })).toMatch(/rating/);
    const { teamwork: _t, ...rest } = full; void _t;
    expect(mentorReportProblem({ rating: 7, areas: rest })).toMatch(/Working with the other umpire/);
    expect(mentorReportProblem({ rating: 7, areas: { ...full, rules: { positive: "", recommended: "Learn the 2026 changes" } } })).toBeNull();
    expect(mentorReportProblem({ rating: 7, areas: { ...rest, teamwork: { positive: "  ", recommended: "" } } })).toMatch(/Working with/);
  });

  it("keeps the rating between 1 and 10", () => {
    const base = { fixtureId: "f", seasonCompetitionId: "s", umpireId: "u" };
    expect(MentorReportBodySchema.safeParse({ ...base, rating: 10 }).success).toBe(true);
    expect(MentorReportBodySchema.safeParse({ ...base, rating: 0 }).success).toBe(false);
    expect(MentorReportBodySchema.safeParse({ ...base, rating: 11 }).success).toBe(false);
    expect(MentorReportBodySchema.safeParse({ ...base, rating: 7.5 }).success).toBe(false);
    expect(MentorReportBodySchema.safeParse({ ...base, areas: { unknown: { positive: "x" } } }).success).toBe(false);
  });

  it("averages ratings to one decimal", () => {
    expect(averageRating([7, 8, 8])).toBe(7.7);
    expect(averageRating([])).toBeNull();
    expect(averageRating([null, 6])).toBe(6);
  });
});
