import { describe, expect, it } from "vitest";
import { formatMoney, minorToDecimal, parseAmountToMinor } from "./money";

describe("parseAmountToMinor", () => {
  it.each([
    ["28.50", 2850],
    ["28,50", 2850],
    ["€28.5", 2850],
    ["28", 2800],
    ["1.234,56", 123456],
    ["1,234.56", 123456],
    ["1.234", 123400],
    ["1.234.567", 123456700],
    ["-12.30", -1230],
    ["+5", 500],
    ["0,99 €", 99],
  ])("%s → %i", (input, expected) => {
    expect(parseAmountToMinor(input)).toBe(expected);
  });

  it.each(["", "abc", "12.345.6", "1.2345", "--3"])("rejects %s", (input) => {
    expect(parseAmountToMinor(input)).toBeNull();
  });

  it("never introduces float drift", () => {
    expect(parseAmountToMinor("0.1")! + parseAmountToMinor("0.2")!).toBe(30);
  });
});

describe("format", () => {
  it("formats decimals for CSV", () => {
    expect(minorToDecimal(-2850)).toBe("-28.50");
    expect(minorToDecimal(5)).toBe("0.05");
  });
  it("formats EUR", () => {
    expect(formatMoney(123456, "EUR", "en-IE")).toBe("€1,234.56");
  });
});
