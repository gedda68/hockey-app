import { describe, expect, it } from "vitest";
import { availableMethods, manualInstructions, paymentReference, refundAmount, validSettings } from "@/lib/payments/methods";

const full = { payid: { id: "pay@club.org", name: "Club Inc" }, transfer: { accountName: "Club Inc", bsb: "123-456", accountNumber: "12345678" }, cash: { note: "" } };

describe("availableMethods", () => {
  it("offers real providers only when the platform has credentials", () => {
    expect(availableMethods("stripe", { stripe: true, paypal: false }, {})).toEqual(["stripe"]);
    expect(availableMethods("stripe", { stripe: true, paypal: true }, full)).toEqual(["stripe", "paypal", "payid", "transfer", "cash"]);
    expect(availableMethods("stripe", { stripe: false, paypal: false }, full)).toEqual(["payid", "transfer", "cash"]);
  });
  it("offers a pretend card when simulating, and only manual methods with no gateway", () => {
    expect(availableMethods("simulate", { stripe: true, paypal: true }, {})).toEqual(["stripe"]);
    expect(availableMethods("none", { stripe: true, paypal: true }, { cash: { note: "" } })).toEqual(["cash"]);
  });
  it("leaves out manual methods the organisation hasn't set up", () => { expect(availableMethods("none", { stripe: false, paypal: false }, { payid: { id: "", name: "" } })).toEqual([]); });
});

describe("instructions", () => {
  it("quotes the amount, details and a reference", () => {
    expect(paymentReference("PAY-lx9f2ab")).toBe("PAYLX9F2AB");
    expect(manualInstructions("transfer", full, "REF1", 4400).join(" ")).toContain("BSB 123-456, account 12345678");
    expect(manualInstructions("payid", full, "REF1", 4400)[0]).toContain("$44.00 to PayID pay@club.org");
    expect(manualInstructions("cash", { cash: { note: "At training" } }, "REF1", 100)).toContain("At training");
    expect(manualInstructions("stripe", full, "R", 1)).toEqual([]);
  });
});

describe("validSettings", () => {
  it("accepts good details and formats the BSB", () => {
    const r = validSettings({ payid: { id: "0412 345 678", name: "Club" }, transfer: { accountName: "Club", bsb: "123456", accountNumber: "1234 5678" }, cash: { enabled: true, note: "x" } });
    expect(r.ok && r.value).toEqual({ payid: { id: "0412 345 678", name: "Club" }, transfer: { accountName: "Club", bsb: "123-456", accountNumber: "12345678" }, cash: { note: "x" } });
  });
  it("accepts an empty form and rejects bad details", () => {
    expect(validSettings({})).toEqual({ ok: true, value: {} });
    for (const bad of [{ payid: { id: "hello", name: "x" } }, { payid: { id: "a@b.co", name: "" } }, { transfer: { accountName: "A", bsb: "12", accountNumber: "12345678" } }, { transfer: { accountName: "A", bsb: "123456", accountNumber: "12" } }, { transfer: { accountName: "", bsb: "123456", accountNumber: "12345678" } }])
      expect(validSettings(bad).ok).toBe(false);
  });
});

describe("refundAmount", () => {
  it("refunds what is left by default and checks requests", () => {
    expect(refundAmount({ totalCents: 5000, alreadyRefundedCents: 0 })).toEqual({ ok: true, value: 5000 });
    expect(refundAmount({ totalCents: 5000, alreadyRefundedCents: 2000 })).toEqual({ ok: true, value: 3000 });
    expect(refundAmount({ totalCents: 5000, alreadyRefundedCents: 0, requestedCents: 1234.4 })).toEqual({ ok: true, value: 1234 });
    expect(refundAmount({ totalCents: 5000, alreadyRefundedCents: 2000, requestedCents: 3001 }).ok).toBe(false);
    expect(refundAmount({ totalCents: 5000, alreadyRefundedCents: 5000 }).ok).toBe(false);
    expect(refundAmount({ totalCents: 5000, alreadyRefundedCents: 0, requestedCents: 0 }).ok).toBe(false);
  });
});

describe("per-organisation methods", () => {
  it("lets an organisation switch off card or PayPal and add another method", () => {
    expect(availableMethods("stripe", { stripe: true, paypal: true }, { stripe: { disabled: true } })).toEqual(["paypal"]);
    expect(availableMethods("stripe", { stripe: true, paypal: true }, { paypal: { disabled: true } })).toEqual(["stripe"]);
    expect(availableMethods("none", { stripe: false, paypal: false }, { other: { label: "Cheque", instructions: "Post to the treasurer" } })).toEqual(["other"]);
  });
  it("validates Stripe account, PayPal email and the other method", () => {
    const ok = validSettings({ stripe: { accountId: "acct_1AbCdEfGhIjKlMn" }, paypal: { email: "pay@club.org" }, other: { label: "Cheque", instructions: "Post it" } });
    expect(ok.ok && ok.value.stripe?.accountId).toBe("acct_1AbCdEfGhIjKlMn");
    expect(validSettings({ stripe: { accountId: "bad" } }).ok).toBe(false);
    expect(validSettings({ paypal: { email: "nope" } }).ok).toBe(false);
    expect(validSettings({ other: { label: "", instructions: "x" } }).ok).toBe(false);
    expect(manualInstructions("other", { other: { label: "Cheque", instructions: "Post it" } }, "R1", 500).join(" ")).toContain("Post it");
  });
});
