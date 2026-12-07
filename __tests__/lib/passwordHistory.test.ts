import { describe, expect, it } from "vitest";
import bcrypt from "bcryptjs";
import { isReusedPassword, nextHistory, PASSWORD_HISTORY } from "@/lib/auth/passwordHistory";

describe("password history", () => {
  it("keeps the last few, newest first", () => {
    let h: string[] = [];
    for (let i = 0; i < 8; i++) h = nextHistory(`hash${i}`, h);
    expect(h).toHaveLength(PASSWORD_HISTORY);
    expect(h[0]).toBe("hash7");
  });
  it("spots the current and older passwords", async () => {
    const cur = await bcrypt.hash("Current-pass-1", 4), old = await bcrypt.hash("Old-pass-2", 4);
    expect(await isReusedPassword("Current-pass-1", cur, [old])).toBe(true);
    expect(await isReusedPassword("Old-pass-2", cur, [old])).toBe(true);
    expect(await isReusedPassword("Never-used-3", cur, [old])).toBe(false);
    expect(await isReusedPassword("x", undefined, undefined)).toBe(false);
  });
});
