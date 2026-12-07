import { describe, expect, it } from "vitest";
import { actingAsLabel, clearUnsaved, countsAsEdit, hasUnsavedEdits, markUnsaved, withActingAs } from "@/lib/admin/unsavedEdits";

const el = (tag: string, o: { type?: string; inForm?: boolean; role?: string; noDirty?: boolean } = {}) => ({
  tagName: tag, type: o.type,
  closest: (s: string) => (s === "form" && o.inForm !== false ? {} : null),
  getAttribute: (n: string) => (n === "role" ? o.role ?? null : n === "data-no-dirty" && o.noDirty ? "" : null),
});

describe("unsaved edits", () => {
  it("tracks and clears", () => {
    clearUnsaved(); expect(hasUnsavedEdits()).toBe(false);
    markUnsaved(); expect(hasUnsavedEdits()).toBe(true);
    clearUnsaved(); expect(hasUnsavedEdits()).toBe(false);
  });
  it("counts typing in a form field, but not filters or search boxes", () => {
    expect(countsAsEdit(el("INPUT", { type: "text" }))).toBe(true);
    expect(countsAsEdit(el("TEXTAREA"))).toBe(true);
    expect(countsAsEdit(el("SELECT"))).toBe(true);
    expect(countsAsEdit(el("INPUT", { type: "search" }))).toBe(false);
    expect(countsAsEdit(el("INPUT", { role: "searchbox" }))).toBe(false);
    expect(countsAsEdit(el("INPUT", { noDirty: true }))).toBe(false);
    expect(countsAsEdit(el("INPUT", { inForm: false }))).toBe(false);
    expect(countsAsEdit(el("BUTTON"))).toBe(false);
    expect(countsAsEdit(null)).toBe(false);
  });
});

describe("who is acting", () => {
  it("labels the role and organisation", () => {
    expect(actingAsLabel("club-admin", "CHC")).toBe("Club Admin · CHC");
    expect(actingAsLabel("super-admin", null)).toBe("Super Admin");
  });
  it("adds it to a confirmation once", () => {
    const m = withActingAs("Delete this event?", "Club Admin · CHC");
    expect(m).toBe("Delete this event?\n\nThis will be done as Club Admin · CHC.");
    expect(withActingAs(m, "Club Admin · CHC")).toBe(m);
  });
});
