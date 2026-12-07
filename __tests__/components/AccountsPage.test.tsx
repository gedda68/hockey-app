import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AccountsPage from "@/app/(admin)/admin/accounts/page";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const all = { update: true, resetPassword: true, restrict: true, disable: true, delete: true, link: true };
const none = { update: false, resetPassword: false, restrict: false, disable: false, delete: false, link: false };
const payload = {
  accounts: [
    { kind: "user", id: "coach", username: "coach1", name: "Casey Coach", email: "c@x.com", role: "coach", clubId: "chc", associationId: "bhl", state: "active", lastLogin: null, memberId: null, memberName: null, isSelf: false, actions: all },
    { kind: "user", id: "me", username: "chc-admin", name: "Club Admin", email: "a@x.com", role: "club-admin", clubId: "chc", associationId: "bhl", state: "active", lastLogin: null, memberId: null, memberName: null, isSelf: true, actions: { ...none, update: true, resetPassword: true } },
  ],
  report: { staffOnly: [], membersWithoutLogin: [{ memberId: "M1", objectId: "o1", name: "Ann Lee", email: "", clubId: "chc" }], needGuardian: [], ambiguous: [], linkable: [], leftStillActive: [], twoLogins: [] },
  roles: ["coach", "member"], me: { role: "club-admin", canEditSettings: false },
};

let calls: { url: string; body?: unknown }[];
beforeEach(() => {
  calls = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (url.startsWith("/api/admin/accounts/action")) return new Response(JSON.stringify({ success: true, tempPassword: "Abc123xyz789QQ" }));
    return new Response(JSON.stringify(payload));
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("Logins & Access page: locked logins", () => {
  it("shows when a login is locked and lets an allowed administrator unlock it", async () => {
    const locked = { ...payload, accounts: [{ ...payload.accounts[0], locked: true, lockedUntil: new Date(Date.now() + 600_000).toISOString(), actions: { ...all, unlock: true, signOut: true } }] };
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      return new Response(JSON.stringify(url.startsWith("/api/admin/accounts/action") ? { success: true } : locked));
    }));
    render(<AccountsPage />);
    await screen.findByText(/Locked until/);
    await userEvent.click(screen.getByRole("button", { name: "Unlock" }));
    await waitFor(() => expect(calls.find((c) => c.url === "/api/admin/accounts/action")?.body).toMatchObject({ id: "coach", action: "unlock" }));
    expect(screen.getByRole("button", { name: "Sign out everywhere" })).toBeTruthy();
  });
});

describe("Logins & Access page", () => {
  it("shows only the buttons the server allows for each login", async () => {
    render(<AccountsPage />);
    await screen.findByText("Casey Coach");
    // Own login: edit and reset password only, no disable / remove
    const buttons = screen.getAllByRole("button");
    expect(buttons.filter((b) => b.textContent === "Disable")).toHaveLength(1);
    expect(buttons.filter((b) => b.textContent === "Remove")).toHaveLength(1);
    expect(screen.getByText("(you)")).toBeTruthy();
  });

  it("asks before removing, then sends the action and shows a reset password once", async () => {
    render(<AccountsPage />);
    await screen.findByText("Casey Coach");
    await userEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(screen.getByText(/You are about to remove/)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Yes, continue" }));
    await waitFor(() => expect(calls.some((c) => c.url === "/api/admin/accounts/action")).toBe(true));
    expect(calls.find((c) => c.url === "/api/admin/accounts/action")!.body).toMatchObject({ kind: "user", id: "coach", action: "delete" });

    await userEvent.click(screen.getAllByRole("button", { name: /Reset password/ })[0]);
    await userEvent.click(screen.getByRole("button", { name: "Yes, continue" }));
    await screen.findByText(/Abc123xyz789QQ/);
    expect(screen.getByText(/shown once/)).toBeTruthy();
  });

  it("lists members without a login in the clean-up tab, and hides settings for non super admins", async () => {
    render(<AccountsPage />);
    await screen.findByText("Casey Coach");
    expect(screen.queryByRole("button", { name: "Settings" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /Clean-up/ }));
    expect(screen.getByText("Ann Lee")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Create login/ })).toBeTruthy();
  });
});
