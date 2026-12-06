import { describe, expect, it } from "vitest";
import { maskMoney, minorToMasked, separatorsFor } from "./money-mask";
import { parseAmountToMinor } from "./money";

const pt = { decimal: ",", group: "." };
const en = { decimal: ".", group: "," };

describe("money mask", () => {
  it.each([
    ["1234", "1.234"],
    ["1234,5", "1.234,5"],
    ["1234,567", "1.234,56"],
    ["1.234", "1.234"],
    ["12.", "12,"],
    ["12.5", "12,5"],
    [",5", "0,5"],
    ["00012", "12"],
    ["€ 1 000", "1.000"],
    ["abc", ""],
    ["1234567,89", "1.234.567,89"],
  ])("pt: %s → %s", (raw, out) => {
    expect(maskMoney(raw, pt)).toBe(out);
  });

  it.each([
    ["1234.5", "1,234.5"],
    ["12,", "12."],
    ["1,234", "1,234"],
  ])("en: %s → %s", (raw, out) => {
    expect(maskMoney(raw, en)).toBe(out);
  });

  it("handles negatives only when allowed", () => {
    expect(maskMoney("-1500", pt, true)).toBe("-1.500");
    expect(maskMoney("-1500", pt)).toBe("1.500");
    expect(maskMoney("-", pt, true)).toBe("-");
  });

  it("always parses back to the right cents", () => {
    for (const [sep, raw, cents] of [
      [pt, "1234,56", 123456],
      [pt, "1234", 123400],
      [pt, "12,", 1200],
      [en, "1234.5", 123450],
      [en, "1234", 123400],
    ] as const) {
      expect(parseAmountToMinor(maskMoney(raw, sep))).toBe(cents);
    }
  });

  it("formats stored values", () => {
    expect(minorToMasked(123456, pt)).toBe("1.234,56");
    expect(minorToMasked(-5, en)).toBe("-0.05");
  });

  it("reads separators from a locale", () => {
    expect(separatorsFor("pt-BR")).toEqual({ decimal: ",", group: "." });
    expect(separatorsFor("en-IE")).toEqual({ decimal: ".", group: "," });
    expect(separatorsFor("pt-PT").decimal).toBe(",");
    const ptpt = separatorsFor("pt-PT");
    expect(parseAmountToMinor(maskMoney("1234,5", ptpt))).toBe(123450);
  });
});
