import { describe, expect, it } from "vitest";
import { guessMapping, parseCsv, parseCsvDate, toCsv } from "./csv";
import { findLikelyMatch, importHash } from "./dedup";
import { addDays, addMonths, monthRange } from "./dates";

describe("csv", () => {
  it("parses quoted fields and semicolons", () => {
    const rows = parseCsv('Data;Descrição;Montante\n03/12/2026;"Café; ""Bica""";-1,20\n');
    expect(rows).toEqual([
      ["Data", "Descrição", "Montante"],
      ["03/12/2026", 'Café; "Bica"', "-1,20"],
    ]);
  });
  it("maps Revolut-style headers", () => {
    const header = ["Type", "Product", "Started Date", "Completed Date", "Description", "Amount", "Fee", "Currency", "State", "Balance"];
    expect(guessMapping(header)).toMatchObject({ date: 2, description: 4, amount: 5, status: 8 });
  });
  it("parses dates", () => {
    expect(parseCsvDate("2026-12-03 10:22:01")).toBe("2026-12-03");
    expect(parseCsvDate("3/12/26")).toBe("2026-12-03");
  });
  it("round-trips and blocks formula injection", () => {
    const csv = toCsv(["a", "b"], [["=SUM(A1)", "-12.50"]]);
    expect(csv).toBe("a,b\r\n'=SUM(A1),-12.50\r\n");
  });
});

describe("dedup", () => {
  it("hash is stable and occurrence-aware", async () => {
    const base = { accountId: "a", occurredOn: "2026-12-01", amountMinor: -300, description: "Café  Bica", occurrence: 0 };
    expect(await importHash(base)).toBe(await importHash({ ...base, description: "cafe bica" }));
    expect(await importHash(base)).not.toBe(await importHash({ ...base, occurrence: 1 }));
  });
  it("matches a manual entry to an imported one", () => {
    const existing = [
      { id: "m1", accountId: "a", amountMinor: -2850, currency: "EUR", occurredOn: "2026-12-04", description: "Dinner", isManual: true },
      { id: "x", accountId: "a", amountMinor: -2850, currency: "EUR", occurredOn: "2026-11-20", description: "Dinner", isManual: true },
    ];
    const m = findLikelyMatch({ accountId: "a", amountMinor: -2850, currency: "EUR", occurredOn: "2026-12-05", description: "RESTAURANTE O DINNER" }, existing);
    expect(m?.id).toBe("m1");
  });
});

describe("dates", () => {
  it("clamps month ends", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(monthRange("2026-12")).toEqual({ start: "2026-12-01", end: "2027-01-01" });
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });
});
