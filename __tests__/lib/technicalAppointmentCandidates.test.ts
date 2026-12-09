import { describe, it, expect } from "vitest";
import { technicalAppointmentCandidates } from "@/lib/notifications/candidates";

const now = new Date("2026-06-01T00:00:00Z");
describe("technicalAppointmentCandidates", () => {
  it("notifies an appointment waiting for a reply", () => {
    const [c] = technicalAppointmentCandidates([{ appointmentId: "a1", competitionName: "State Championships", roleLabel: "Tournament Director", status: "assigned", dateAllocated: "2026-05-30T00:00:00Z" }], now);
    expect(c.type).toBe("technical_appointment");
    expect(c.title).toContain("Tournament Director");
    expect(c.dedupeKey).toBe("tech-appt:a1");
    expect(c.category).toBe("officiating");
  });
  it("says nothing once accepted or declined", () => {
    expect(technicalAppointmentCandidates([{ appointmentId: "a1", competitionName: "X", roleLabel: "Y", status: "accepted" }, { appointmentId: "a2", competitionName: "X", roleLabel: "Y", status: "declined" }], now)).toEqual([]);
  });
});
