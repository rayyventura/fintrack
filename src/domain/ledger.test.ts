import { describe, expect, it } from "vitest";
import { accountBalance, isBalancedTransfer, signedAmount, spendingBy, summarize, type LedgerTx } from "./ledger";

const tx = (p: Partial<LedgerTx>): LedgerTx => ({
  type: "expense",
  status: "booked",
  amountMinor: -1000,
  currency: "EUR",
  occurredOn: "2026-12-01",
  ...p,
});

describe("financial rules", () => {
  it("signs amounts by type", () => {
    expect(signedAmount("expense", 500)).toBe(-500);
    expect(signedAmount("income", -500)).toBe(500);
    expect(signedAmount("refund", 500)).toBe(500);
    expect(signedAmount("transfer", 500, "in")).toBe(500);
    expect(signedAmount("transfer", 500, "out")).toBe(-500);
  });

  it("excludes transfers, adjustments, pending and cancelled from totals", () => {
    const s = summarize([
      tx({ type: "income", amountMinor: 200000 }),
      tx({ amountMinor: -5000 }),
      tx({ type: "transfer", amountMinor: -100000 }),
      tx({ type: "transfer", amountMinor: 100000 }),
      tx({ type: "adjustment", amountMinor: 999 }),
      tx({ status: "pending", amountMinor: -700 }),
      tx({ status: "cancelled", amountMinor: -9999 }),
    ]);
    expect(s).toEqual({ income: 200000, spending: 5000, net: 195000, pendingOut: 700, pendingIn: 0 });
  });

  it("refunds reduce spending in their category", () => {
    const rows = spendingBy(
      [tx({ categoryId: "shop", amountMinor: -8000 }), tx({ type: "refund", categoryId: "shop", amountMinor: 3000 }), tx({ categoryId: "food", amountMinor: -2000 })],
      (t) => t.categoryId,
    );
    expect(rows).toEqual([
      { key: "shop", amount: 5000 },
      { key: "food", amount: 2000 },
    ]);
  });

  it("credit card: purchase is the expense, repayment is a transfer", () => {
    const s = summarize([
      tx({ accountId: "card", amountMinor: -12000 }),
      tx({ accountId: "current", type: "transfer", amountMinor: -12000 }),
      tx({ accountId: "card", type: "transfer", amountMinor: 12000 }),
    ]);
    expect(s.spending).toBe(12000);
  });

  it("ignores other currencies in EUR totals", () => {
    expect(summarize([tx({ currency: "USD", amountMinor: -500 })]).spending).toBe(0);
  });

  it("balance = opening + booked; pending separate; opening is not income", () => {
    const b = accountBalance(100000, [
      { status: "booked", amountMinor: -2500 },
      { status: "pending", amountMinor: -500 },
      { status: "cancelled", amountMinor: -9999 },
    ]);
    expect(b).toEqual({ booked: 97500, pending: -500, available: 97000 });
  });

  it("validates transfer legs", () => {
    expect(isBalancedTransfer([{ amountMinor: -100, currency: "EUR" }, { amountMinor: 100, currency: "EUR" }])).toBe(true);
    expect(isBalancedTransfer([{ amountMinor: -100, currency: "EUR" }, { amountMinor: 90, currency: "EUR" }])).toBe(false);
    expect(isBalancedTransfer([{ amountMinor: -100, currency: "EUR" }, { amountMinor: 108, currency: "USD" }])).toBe(true);
  });
});
