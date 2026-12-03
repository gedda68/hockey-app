import { describe, it, expect } from "vitest";
import { cleanTermEnd, defaultTermEnd } from "@/lib/access/agm";
import { holdingFromAppointment, type RoleAppointment } from "@/lib/access/appointments";
import { resolveAccess } from "@/lib/access/matrix";

describe("AGM terms", () => {
  it("defaults the term end to a year after the meeting", () => {
    expect(defaultTermEnd("2026-10-30")).toBe("2027-10-30");
    expect(defaultTermEnd("nope")).toBe("");
  });

  it("accepts a future date and rejects past, far and invalid ones", () => {
    const now = new Date("2026-12-01T00:00:00Z");
    expect(cleanTermEnd("2027-10-30", now)).toEqual({ ok: true, value: "2027-10-30T23:59:59.000Z" });
    expect(cleanTermEnd("", now)).toEqual({ ok: true, value: undefined });
    expect(cleanTermEnd("2026-01-01", now).ok).toBe(false);
    expect(cleanTermEnd("2040-01-01", now).ok).toBe(false);
    expect(cleanTermEnd("tomorrow", now).ok).toBe(false);
  });

  it("carries the term onto the role, and access stops when it ends", () => {
    const appt = { appointmentId: "A", roleKey: "club:treasurer", orgType: "club", orgId: "c1", memberId: "M", status: "pending", createdAt: "", expiresAt: "2027-10-30T23:59:59.000Z", termLabel: "AGM 2026" } as RoleAppointment;
    const h = holdingFromAppointment(appt);
    expect(h.expiresAt).toBe("2027-10-30T23:59:59.000Z");
    const ctx = { kind: "org", orgType: "club", orgId: "c1" } as const;
    expect(resolveAccess([h], ctx, { now: new Date("2027-01-01") }).roles).toHaveLength(1);
    const after = resolveAccess([h], ctx, { now: new Date("2027-11-01") });
    expect(after.roles).toHaveLength(0);
    expect(after.inactive[0].reason).toBe("expired");
  });
});
