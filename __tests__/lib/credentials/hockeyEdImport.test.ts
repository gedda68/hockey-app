import { describe, it, expect } from "vitest";
import { parseCsvToRows } from "@/lib/bulk-import/csvParse";
import {
  courseKey, detectColumns, isForever, matchMember, parseDate, parseRow, planImport, suggestMapping, summarise, unmappedCourses, type CourseMap, type MemberLite,
} from "@/lib/credentials/hockeyEdImport";
import { DEFAULT_LADDER } from "@/lib/credentials/rules";

const ladders = { coach: DEFAULT_LADDER, umpire: DEFAULT_LADDER, technical: DEFAULT_LADDER };
const members: MemberLite[] = [
  { memberId: "m1", memberNumber: "HA1001", email: "ann@x.org", firstName: "Ann", lastName: "Lee", dob: "1990-05-04" },
  { memberId: "m2", memberNumber: "HA1002", email: "bob@x.org", firstName: "Bob", lastName: "Ray", dob: "1985-01-02" },
  { memberId: "m3", memberNumber: "", email: "twin@x.org", firstName: "Sam", lastName: "Poe", dob: "2000-01-01" },
  { memberId: "m4", memberNumber: "", email: "twin2@x.org", firstName: "Sam", lastName: "Poe", dob: "2000-01-01" },
];
const map: CourseMap[] = [
  { courseKey: courseKey("Coach Level 1"), courseName: "Coach Level 1", kind: "coach", levelKey: "level-1" },
  { courseKey: courseKey("Umpire Level 2"), courseName: "Umpire Level 2", kind: "umpire", levelKey: "level-2" },
  { courseKey: courseKey("First Aid"), courseName: "First Aid", kind: "safety", scheme: "first-aid" },
  { courseKey: courseKey("Old Course"), courseName: "Old Course", kind: "coach", ignore: true },
];
const csv = (lines: string[]) => parseCsvToRows(["Member Number,Email,First Name,Last Name,Date of Birth,Course,Date Achieved,Expiry Date,Status", ...lines].join("\n"));
const plan = (lines: string[], role = "super-admin", existing: Parameters<typeof planImport>[0]["existing"] = []) => planImport({ rows: csv(lines), map, members, existing, ladders, role });

describe("dates", () => {
  it("reads the common formats in Australian order", () => {
    expect(parseDate("2026-03-05")).toBe("2026-03-05");
    expect(parseDate("5/3/2026")).toBe("2026-03-05");
    expect(parseDate("05-03-26")).toBe("2026-03-05");
    expect(parseDate("5 Mar 2026")).toBe("2026-03-05");
    expect(parseDate("2026-03-05T10:00:00Z")).toBe("2026-03-05");
    expect(parseDate("31/02/2026")).toBeNull();
    expect(parseDate("soon")).toBeNull();
  });
  it("treats blanks and 'never' wording as no expiry", () => {
    for (const s of ["", " ", "-", "N/A", "No expiry", "Lifetime", "never"]) expect(isForever(s)).toBe(true);
    expect(isForever("2027-01-01")).toBe(false);
  });
});

describe("reading rows", () => {
  it("finds columns by loose names", () => {
    const c = detectColumns({ "Membership No": "1", "Surname": "x", "Accreditation Name": "y", "Date Completed": "z", "Valid Until": "q" });
    expect(c.memberNumber).toBe("Membership No"); expect(c.lastName).toBe("Surname"); expect(c.course).toBe("Accreditation Name"); expect(c.achievedOn).toBe("Date Completed"); expect(c.expiresOn).toBe("Valid Until");
  });
  it("splits a single name column, including 'Last, First'", () => {
    expect(parseRow({ Name: "Lee, Ann" })).toMatchObject({ firstName: "Ann", lastName: "Lee" });
    expect(parseRow({ Name: "Ann Marie Lee" })).toMatchObject({ firstName: "Ann", lastName: "Marie Lee" });
  });
  it("keeps 'no expiry' apart from a bad expiry date", () => {
    expect(parseRow({ Course: "c", "Date Achieved": "1/1/2024", "Expiry Date": "Lifetime" })).toMatchObject({ noExpiry: true, expiresOn: null, dateProblem: undefined });
    expect(parseRow({ Course: "c", "Date Achieved": "1/1/2024", "Expiry Date": "next year" }).dateProblem).toMatch(/expiry/);
  });
});

describe("matching people", () => {
  it("prefers member number, then email, then name and birth date", () => {
    expect(matchMember({ memberNumber: "ha1001", email: "", firstName: "", lastName: "", dob: "" }, members)).toMatchObject({ ok: true, member: { memberId: "m1" } });
    expect(matchMember({ memberNumber: "zzz", email: "bob@x.org", firstName: "", lastName: "", dob: "" }, members)).toMatchObject({ ok: true, member: { memberId: "m2" } });
    expect(matchMember({ memberNumber: "", email: "", firstName: "ann", lastName: "LEE", dob: "1990-05-04" }, members)).toMatchObject({ ok: true, member: { memberId: "m1" } });
  });
  it("never picks between two people", () => {
    expect(matchMember({ memberNumber: "", email: "", firstName: "Sam", lastName: "Poe", dob: "2000-01-01" }, members)).toMatchObject({ ok: false, reason: "ambiguous" });
    expect(matchMember({ memberNumber: "", email: "nobody@x.org", firstName: "", lastName: "", dob: "" }, members)).toMatchObject({ ok: false, reason: "unmatched" });
  });
});

describe("planning an import", () => {
  it("adds a level with its renewal date, and lasting ones with none", () => {
    const [a, b] = plan(["HA1001,,Ann,Lee,,Coach Level 1,1/2/2024,1/2/2027,Completed", "HA1002,,Bob,Ray,,Umpire Level 2,1/2/2024,Never,Achieved"]);
    expect(a).toMatchObject({ outcome: "new", memberId: "m1", kind: "coach", levelKey: "level-1", levelRank: 2, issuedOn: "2024-02-01", expiresOn: "2027-02-01" });
    expect(b).toMatchObject({ outcome: "new", memberId: "m2", kind: "umpire", levelKey: "level-2", expiresOn: null });
  });
  it("maps a safety course to its requirement", () => {
    expect(plan(["HA1001,,Ann,Lee,,First Aid,1/2/2024,1/2/2027,Completed"])[0]).toMatchObject({ outcome: "new", kind: "safety", scheme: "first-aid" });
  });
  it("reports each reason a row can't be used", () => {
    const out = plan([
      "HA1001,,Ann,Lee,,Mystery Course,1/2/2024,,Completed",
      "HA1001,,Ann,Lee,,Old Course,1/2/2024,,Completed",
      "HA9999,,Zed,Nobody,,Coach Level 1,1/2/2024,,Completed",
      ",,Sam,Poe,2000-01-01,Coach Level 1,1/2/2024,,Completed",
      "HA1001,,Ann,Lee,,Coach Level 1,1/2/2024,,In progress",
      "HA1001,,Ann,Lee,,Coach Level 1,someday,,Completed",
      "HA1001,,Ann,Lee,,Coach Level 1,,,Completed",
    ]).map((r) => r.outcome);
    expect(out).toEqual(["unmapped", "ignored", "unmatched", "ambiguous", "not_completed", "bad_date", "no_date"]);
  });
  it("only lets the right verifying office import each kind", () => {
    const rows = ["HA1001,,Ann,Lee,,Coach Level 1,1/2/2024,,Completed", "HA1002,,Bob,Ray,,Umpire Level 2,1/2/2024,,Completed"];
    expect(plan(rows, "assoc-coach").map((r) => r.outcome)).toEqual(["new", "no_permission"]);
    expect(plan(rows, "assoc-competition").map((r) => r.outcome)).toEqual(["no_permission", "new"]);
    expect(plan(rows, "club-admin").every((r) => r.outcome === "no_permission")).toBe(true);
  });
  it("doesn't duplicate what is already there, and picks up a changed renewal date", () => {
    const ex = [{ memberId: "m1", kind: "coach" as const, levelKey: "level-1", issuedOn: "2024-02-01", expiresOn: "2027-02-01", status: "verified", credentialId: "cr1" }];
    expect(plan(["HA1001,,Ann,Lee,,Coach Level 1,1/2/2024,1/2/2027,Completed"], "super-admin", ex)[0].outcome).toBe("unchanged");
    expect(plan(["HA1001,,Ann,Lee,,Coach Level 1,1/2/2024,1/2/2028,Completed"], "super-admin", ex)[0]).toMatchObject({ outcome: "update", credentialId: "cr1" });
    expect(plan(["HA1001,,Ann,Lee,,Coach Level 1,1/2/2024,,Completed", "HA1001,,Ann,Lee,,Coach Level 1,1/2/2024,,Completed"]).map((r) => r.outcome)).toEqual(["new", "unchanged"]);
  });
  it("summarises", () => {
    const s = summarise(plan(["HA1001,,Ann,Lee,,Coach Level 1,1/2/2024,,Completed", "HA9,,,,,Coach Level 1,1/2/2024,,Completed"]));
    expect(s.new).toBe(1); expect(s.unmatched).toBe(1);
  });
});

describe("course mapping suggestions", () => {
  it("suggests a kind and level from the words, and never a level it can't see", () => {
    expect(suggestMapping("Level 2 Umpire Accreditation", ladders)).toEqual({ kind: "umpire", levelKey: "level-2" });
    expect(suggestMapping("Foundation Coach", ladders)).toEqual({ kind: "coach", levelKey: undefined });
    expect(suggestMapping("Technical Official - Scorer", ladders).kind).toBe("technical");
    expect(suggestMapping("Working With Children", ladders)).toEqual({ kind: "safety", scheme: "child-safety" });
    expect(suggestMapping("Cooking 101", ladders)).toEqual({});
  });
  it("lists unmapped courses once each, busiest first", () => {
    const rows = csv(["a,,,,,Coach Level 1,1/1/2024,,Completed", "b,,,,,Mystery,1/1/2024,,Completed", "c,,,,,Mystery,1/1/2024,,Completed"]);
    const u = unmappedCourses(rows, map, ladders);
    expect(u).toHaveLength(1);
    expect(u[0]).toMatchObject({ courseName: "Mystery", rows: 2 });
  });
});
