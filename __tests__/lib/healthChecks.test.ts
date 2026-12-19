import { describe, expect, it } from "vitest";
import { configChecks, worstStatus } from "@/lib/health/checks";

const get = (env: Record<string, string>, id: string) => configChecks(env).find((c) => c.id === id)!;
const KEY = "x".repeat(32);

describe("health checks", () => {
  it("reports presence without ever including a value", () => {
    const env = { JWT_SECRET: "super-secret-value", FIELD_ENCRYPTION_KEY: KEY, CRON_SECRET: "cron-secret-value", RESEND_API_KEY: "re_abc123" };
    expect(JSON.stringify(configChecks(env))).not.toMatch(/super-secret-value|cron-secret-value|re_abc123|xxxxxxxx/);
  });
  it("fails the live site without a job secret or file storage, but only warns locally", () => {
    expect(get({ VERCEL: "1" }, "cron").status).toBe("fail");
    expect(get({}, "cron").status).toBe("warn");
    expect(get({ VERCEL: "1" }, "files").status).toBe("fail");
    expect(get({ VERCEL: "1", CRON_SECRET: "a", BLOB_READ_WRITE_TOKEN: "b" }, "cron").status).toBe("ok");
  });
  it("ignores keys that are too short", () => {
    expect(get({ FIELD_ENCRYPTION_KEY: "short" }, "field-key").status).toBe("fail");
    expect(get({ FIELD_ENCRYPTION_KEY: KEY }, "field-key").status).toBe("ok");
    expect(get({}, "chat-key").status).toBe("warn");
  });
  it("treats optional channels as off, and half-set ones as a warning", () => {
    expect(get({}, "sms").status).toBe("off");
    expect(get({ TWILIO_ACCOUNT_SID: "a" }, "sms").status).toBe("warn");
    expect(get({ TWILIO_ACCOUNT_SID: "a", TWILIO_AUTH_TOKEN: "b", TWILIO_FROM: "c" }, "sms").status).toBe("ok");
    expect(get({ STRIPE_SECRET_KEY: "k" }, "payments").status).toBe("fail");
  });
  it("overall is the worst of the checks, ignoring things that are off", () => {
    expect(worstStatus([{ status: "ok" }, { status: "off" }])).toBe("ok");
    expect(worstStatus([{ status: "ok" }, { status: "warn" }])).toBe("warn");
    expect(worstStatus([{ status: "warn" }, { status: "fail" }])).toBe("fail");
  });
});
