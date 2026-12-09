import { describe, expect, it } from "vitest";
import { hiddenOfficiatingHrefs, officiatingStatus } from "@/lib/member/officialStatus";

const db = (o: { reg?: boolean; tech?: boolean; line?: boolean; service?: boolean }) => ({
  collection: (n: string) => ({ findOne: async () => ((n === "association_official_register" && o.reg) || (n === "technical_official_register" && o.tech) || (n === "umpire_match_payment_lines" && o.line) || (n === "payee_service_lines" && o.service) ? { _id: 1 } : null) }),
}) as never;

describe("officiatingStatus", () => {
  it("an official on a register sees both", async () => { expect(await officiatingStatus(db({ reg: true }), "m")).toEqual({ isOfficial: true, paid: true }); });
  it("a technical official on the technical register sees both", async () => { expect(await officiatingStatus(db({ tech: true }), "m")).toEqual({ isOfficial: true, paid: true }); });
  it("someone paid for a service but not an official sees only My Pay", async () => { expect(await officiatingStatus(db({ service: true }), "m")).toEqual({ isOfficial: false, paid: true }); });
  it("a plain member sees neither", async () => { expect(await officiatingStatus(db({}), "m")).toEqual({ isOfficial: false, paid: false }); });
  it("someone with a match pay line has officiated, so keeps both even if no longer on the register", async () => { expect(await officiatingStatus(db({ line: true }), "m")).toEqual({ isOfficial: true, paid: true }); });
});
describe("hiddenOfficiatingHrefs", () => {
  it("hides nothing when unknown", () => { expect(hiddenOfficiatingHrefs(undefined)).toEqual([]); });
  it("hides what doesn't apply", () => { expect(hiddenOfficiatingHrefs({ isOfficial: false, paid: false })).toEqual(["/admin/my-duties", "/admin/my-pay"]); });
});
