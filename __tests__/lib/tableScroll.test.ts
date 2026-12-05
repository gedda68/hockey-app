import { describe, expect, it } from "vitest";
import { TABLE_STYLE } from "@/components/clubs/ClubRichText";

describe("table style", () => {
  it("lets wide tables scroll sideways inside their own box, with rounded corners", () => {
    expect(TABLE_STYLE).toContain("[&_table]:overflow-x-auto");
    expect(TABLE_STYLE).toContain("[&_table]:max-w-full");
    expect(TABLE_STYLE).toContain("[&_table]:rounded-xl");
    expect(TABLE_STYLE).toContain("[&_td]:min-w-[6rem]");
  });
});
