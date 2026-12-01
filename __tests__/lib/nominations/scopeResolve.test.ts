import { describe, expect, it } from "vitest";
import { fakeDb } from "../../helpers/fakeDb";
import { resolveWindowScope } from "@/lib/nominations/scopeResolve";

const db = () => fakeDb({ clubs: [{ id: "club-1", name: "Kedron HC" }], associations: [{ associationId: "assoc-1", name: "Brisbane Hockey" }] }).db as never;

describe("nomination window scope", () => {
  it("a club admin gets their own club, name looked up, with no id typed", async () => {
    expect(await resolveWindowScope(db(), { clubId: "club-1" }, {})).toEqual({ ok: true, scopeType: "club", scopeId: "club-1", scopeName: "Kedron HC" });
  });
  it("an association admin gets their association", async () => {
    expect(await resolveWindowScope(db(), { associationId: "assoc-1" }, { scopeName: "ignored" })).toEqual({ ok: true, scopeType: "association", scopeId: "assoc-1", scopeName: "Brisbane Hockey" });
  });
  it("a super admin chooses, and the name still comes from the record", async () => {
    expect(await resolveWindowScope(db(), {}, { scopeType: "club", scopeId: "club-1", scopeName: "typo" })).toMatchObject({ ok: true, scopeName: "Kedron HC" });
  });
  it("a super admin who chooses nothing is asked to", async () => {
    expect(await resolveWindowScope(db(), {}, {})).toMatchObject({ ok: false });
    expect(await resolveWindowScope(db(), {}, { scopeId: "club-1" })).toMatchObject({ ok: false });
  });
  it("falls back to the id when there is no record", async () => {
    expect(await resolveWindowScope(db(), {}, { scopeType: "association", scopeId: "x" })).toMatchObject({ ok: true, scopeName: "x" });
  });
});
