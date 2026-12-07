import { describe, expect, it } from "vitest";
import { isMutatingLabel } from "@/lib/access/readOnlyUi";

describe("isMutatingLabel", () => {
  it.each(["Save changes", "+ Add member", "Edit", "Delete", "Record payment", "Approve", "Create club", "Remove"])("hides %s", (l) => expect(isMutatingLabel(l)).toBe(true));
  it.each(["Cancel", "Close", "Filter", "Search", "Next", "Download CSV", "View details", "Print", "Back", "Overview"])("keeps %s", (l) => expect(isMutatingLabel(l)).toBe(false));
});
