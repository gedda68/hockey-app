import { describe, expect, it } from "vitest";
import { setupChecklist } from "@/lib/clubs/supportView";

const full = { parentAssociationId: "bha", logo: "/l.png", colors: { primary: "#111" }, contact: { email: "a@b.c" }, homeGround: "Perry Park" };

describe("club support view setup checklist", () => {
  it("is all done for a complete club", () => {
    const c = setupChecklist(full, { teams: 3, admins: 1 });
    expect(c.every((x) => x.done)).toBe(true);
  });

  it("flags each missing piece with what to do", () => {
    const c = setupChecklist({ name: "New club" }, { teams: 0, admins: 0 });
    expect(c.filter((x) => !x.done).map((x) => x.id)).toEqual(["association", "logo", "colours", "contact", "ground", "teams", "admins"]);
    expect(c.every((x) => x.fix.length > 10)).toBe(true);
  });

  it("accepts the logo from branding and the email from the club itself", () => {
    const c = setupChecklist({ ...full, logo: "", branding: { logo: "/b.png" }, contact: {}, email: "x@y.z" }, { teams: 1, admins: 1 });
    expect(c.every((x) => x.done)).toBe(true);
  });
});
