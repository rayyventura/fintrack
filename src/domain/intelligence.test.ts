import { describe, expect, it } from "vitest";
import { explainRule, findMatchingRule, suggestCategory, type RuleLike } from "./categorisation";
import { merchantKey, normalizeMerchant } from "./merchant";
import { detectRecurring, monthlyEquivalent } from "./recurring";
import { parseQuickEntry } from "./quick-entry";
import { budgetActiveIn, budgetProgress, descendantIds, goalProgress } from "./budgets";
import { addMonths } from "./dates";

const rule = (p: Partial<RuleLike>): RuleLike => ({
  id: "r",
  field: "any",
  matchType: "contains",
  matchValue: "x",
  categoryId: "c",
  priority: 100,
  isEnabled: true,
  ...p,
});

describe("categorisation rules", () => {
  it("lowest priority number wins and disabled rules are skipped", () => {
    const rules = [
      rule({ id: "a", matchValue: "uber", categoryId: "transport", priority: 50 }),
      rule({ id: "b", matchValue: "uber eats", categoryId: "delivery", priority: 10 }),
      rule({ id: "c", matchValue: "uber", categoryId: "x", priority: 1, isEnabled: false }),
    ];
    expect(findMatchingRule(rules, { description: "UBER EATS LISBOA" })?.id).toBe("b");
    expect(findMatchingRule(rules, { description: "Uber trip" })?.id).toBe("a");
  });
  it("is accent-insensitive and explainable", () => {
    const r = rule({ matchValue: "pingo doce", matchType: "starts_with" });
    expect(findMatchingRule([r], { description: "Pingo Doce Saldanha" })).toBe(r);
    expect(explainRule(r, "Groceries")).toContain("starts with");
  });
  it("survives bad regex", () => {
    expect(findMatchingRule([rule({ matchType: "regex", matchValue: "(" })], { description: "(" })).toBeNull();
  });
  it("suggests from history only with a clear winner", () => {
    const h = [
      { merchantKey: "continente", categoryId: "groceries" },
      { merchantKey: "continente", categoryId: "groceries" },
      { merchantKey: "continente", categoryId: "shopping" },
    ];
    expect(suggestCategory("continente", h)?.categoryId).toBe("groceries");
    expect(suggestCategory("continente", h.slice(1))).toBeNull();
  });
});

describe("merchant normalisation", () => {
  it("strips card noise", () => {
    expect(normalizeMerchant("COMPRA 1234 CONTINENTE LISBOA 03/12")).toBe("Continente");
  });
  it("uses aliases first", () => {
    expect(normalizeMerchant("AMZN Mktp ES*2K3J4", [{ matchType: "starts_with", pattern: "amzn", merchantName: "Amazon" }])).toBe("Amazon");
  });
  it("builds stable keys", () => {
    expect(merchantKey("Café Pingo-Doce")).toBe("cafe pingo doce");
  });
});

describe("recurring detection", () => {
  const monthly = (n: number, amount = -1199) =>
    Array.from({ length: n }, (_, i) => ({
      merchantKey: "netflix",
      merchantName: "Netflix",
      amountMinor: amount,
      occurredOn: addMonths("2026-06-15", i),
      currency: "EUR",
    }));
  it("finds monthly subscriptions", () => {
    const [s] = detectRecurring(monthly(4));
    expect(s.cadence).toBe("monthly");
    expect(s.typicalAmountMinor).toBe(-1199);
    expect(s.nextDueOn).toBe("2026-10-15");
  });
  it("needs enough occurrences and regular spacing", () => {
    expect(detectRecurring(monthly(2))).toHaveLength(0);
    const irregular = ["2026-01-01", "2026-01-05", "2026-03-20", "2026-03-21"].map((d) => ({
      merchantKey: "cafe",
      merchantName: "Cafe",
      amountMinor: -300,
      occurredOn: d,
      currency: "EUR",
    }));
    expect(detectRecurring(irregular)).toHaveLength(0);
  });
  it("converts to monthly equivalent", () => {
    expect(monthlyEquivalent(1200, "yearly")).toBe(100);
    expect(monthlyEquivalent(1000, "weekly")).toBe(4333);
  });
});

describe("quick entry", () => {
  const today = "2026-12-05"; // Saturday
  it("parses the plan's example", () => {
    expect(parseQuickEntry("Dinner, €28.50, yesterday", today)).toEqual({
      description: "Dinner",
      amountMinor: 2850,
      type: "expense",
      occurredOn: "2026-12-04",
    });
  });
  it("handles comma decimals without date", () => {
    expect(parseQuickEntry("Uber 12,40", today)).toMatchObject({ description: "Uber", amountMinor: 1240, occurredOn: today });
  });
  it("handles weekdays and income", () => {
    expect(parseQuickEntry("Groceries €54 on monday", today)).toMatchObject({ description: "Groceries", amountMinor: 5400, occurredOn: "2026-11-30" });
    expect(parseQuickEntry("+1500 salary", today)).toMatchObject({ type: "income", amountMinor: 150000 });
    expect(parseQuickEntry("Salário 1200 ontem", today)).toMatchObject({ type: "income", occurredOn: "2026-12-04" });
  });
  it("does not mistake a price for a date", () => {
    expect(parseQuickEntry("Lunch 12.05", today)).toMatchObject({ amountMinor: 1205, occurredOn: today });
  });
  it("returns null without an amount", () => {
    expect(parseQuickEntry("Dinner yesterday", today)).toBeNull();
  });
});

describe("budgets and goals", () => {
  it("computes progress and alert states", () => {
    expect(budgetProgress(10000, 5000).state).toBe("ok");
    expect(budgetProgress(10000, 8000, 80).state).toBe("warning");
    expect(budgetProgress(10000, 10001).state).toBe("over");
  });
  it("rolls up subcategories", () => {
    const ids = descendantIds("food", [
      { id: "food", parentId: null },
      { id: "coffee", parentId: "food" },
      { id: "espresso", parentId: "coffee" },
      { id: "rent", parentId: null },
    ]);
    expect([...ids].sort()).toEqual(["coffee", "espresso", "food"]);
  });
  it("checks budget period boundaries", () => {
    const b = { startsOn: "2026-10-01", endsOn: "2026-11-30" };
    expect(budgetActiveIn(b, "2026-09")).toBe(false);
    expect(budgetActiveIn(b, "2026-10")).toBe(true);
    expect(budgetActiveIn(b, "2026-11")).toBe(true);
    expect(budgetActiveIn(b, "2026-12")).toBe(false);
  });
  it("computes goal monthly need", () => {
    const g = goalProgress(120000, [20000, 10000], "2026-12-05", "2027-06-01");
    expect(g).toMatchObject({ saved: 30000, remaining: 90000, pct: 25, monthlyNeeded: 15000 });
  });
});
