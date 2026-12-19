import { afterEach, describe, expect, it, vi } from "vitest";
import { answerDialog, askConfirm, askText, isDangerous, registerDialogHost, type DialogRequest } from "@/lib/ui/dialogs";

afterEach(() => registerDialogHost(null));

describe("dialogs", () => {
  it("without a host they fall back to the browser's own", async () => {
    Object.assign(window, { confirm: vi.fn(() => true), prompt: vi.fn(() => "why") });
    expect(await askConfirm("Sure?")).toBe(true);
    expect(await askText("Reason", "x")).toBe("why");
  });

  it("with a host they show one at a time, in order, and resolve with the answer", async () => {
    const shown: (DialogRequest | null)[] = [];
    registerDialogHost((r) => shown.push(r));
    const a = askConfirm("First?");
    const b = askText("Second?", "start");
    expect(shown.filter(Boolean)).toHaveLength(1);
    const first = shown.filter(Boolean)[0]!;
    expect(first.message).toBe("First?");
    answerDialog(first.id, true);
    expect(await a).toBe(true);
    const second = shown.filter(Boolean)[1]!;
    expect(second).toMatchObject({ kind: "text", message: "Second?", initial: "start" });
    answerDialog(second.id, null);
    expect(await b).toBeNull();
  });

  it("an answer for a dialog that isn't showing is ignored", async () => {
    const shown: (DialogRequest | null)[] = [];
    registerDialogHost((r) => shown.push(r));
    const a = askConfirm("Only one");
    answerDialog(9999, true);
    const r = shown.filter(Boolean)[0]!;
    answerDialog(r.id, false);
    expect(await a).toBe(false);
  });

  it("risky wording gets the red button", () => {
    expect(isDangerous("Delete this player? This can't be undone.")).toBe(true);
    expect(isDangerous("Send the email now?")).toBe(false);
  });
});
