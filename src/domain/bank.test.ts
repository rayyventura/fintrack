import { describe, expect, it } from "vitest";
import { decimalToMinor, findRecurringMatch, mapProviderTransaction, maskIban, syncWindowStart } from "./bank";
import { addDays } from "./dates";

describe("decimalToMinor", () => {
  it("parses API decimals", () => {
    expect(decimalToMinor("12.3")).toBe(1230);
    expect(decimalToMinor("715.00")).toBe(71500);
    expect(decimalToMinor("-0.05")).toBe(-5);
    expect(decimalToMinor("3500")).toBe(350000);
    expect(decimalToMinor("12.300")).toBe(1230);
  });
  it("rejects anything that isn't a plain decimal", () => {
    expect(decimalToMinor("12,30")).toBeNull();
    expect(decimalToMinor("1.234.56")).toBeNull();
    expect(decimalToMinor("12.345")).toBeNull();
    expect(decimalToMinor("")).toBeNull();
  });
});

describe("mapProviderTransaction", () => {
  const base = {
    transaction_amount: { amount: "28.50", currency: "EUR" },
    status: "BOOK",
    booking_date: "2026-12-03",
  };
  it("uses the credit/debit indicator for the sign", () => {
    expect(mapProviderTransaction({ ...base, credit_debit_indicator: "DBIT" })?.amountMinor).toBe(-2850);
    expect(mapProviderTransaction({ ...base, credit_debit_indicator: "CRDT" })?.amountMinor).toBe(2850);
  });
  it("prefers the transaction date and builds a description from the counterparty", () => {
    const t = mapProviderTransaction({
      ...base,
      credit_debit_indicator: "DBIT",
      transaction_date: "2026-12-01",
      creditor: { name: "Pingo Doce" },
      remittance_information: ["COMPRA 1234 PINGO DOCE LISBOA"],
      transaction_id: "abc",
    });
    expect(t).toMatchObject({ occurredOn: "2026-12-01", providerId: "abc", status: "booked" });
    expect(t?.description).toBe("COMPRA 1234 PINGO DOCE LISBOA");
  });
  it("joins counterparty and remittance when they differ", () => {
    const t = mapProviderTransaction({ ...base, credit_debit_indicator: "CRDT", debtor: { name: "Navro" }, remittance_information: ["Salario Dezembro"] });
    expect(t?.description).toBe("Navro · Salario Dezembro");
  });
  it("falls back to entry_reference and skips cancelled rows", () => {
    expect(mapProviderTransaction({ ...base, entry_reference: "ref-1" })?.providerId).toBe("ref-1");
    expect(mapProviderTransaction({ ...base, status: "CNCL" })).toBeNull();
    expect(mapProviderTransaction({ ...base, status: "PDNG" })?.status).toBe("pending");
  });
});

describe("findRecurringMatch", () => {
  const rows = [
    { id: "a", amountMinor: -71500, occurredOn: "2026-12-30" },
    { id: "b", amountMinor: -30000, occurredOn: "2027-01-02" },
    { id: "c", amountMinor: 349712, occurredOn: "2027-01-01" },
  ];
  it("matches a rent paid a couple of days early", () => {
    expect(findRecurringMatch({ amountMinor: -71500, occurredOn: "2027-01-01" }, rows)?.id).toBe("a");
  });
  it("tolerates a salary that is slightly off", () => {
    expect(findRecurringMatch({ amountMinor: 350000, occurredOn: "2027-01-01" }, rows)?.id).toBe("c");
  });
  it("never matches across signs or far amounts", () => {
    expect(findRecurringMatch({ amountMinor: 30000, occurredOn: "2027-01-01" }, rows)).toBeNull();
    expect(findRecurringMatch({ amountMinor: -35000, occurredOn: "2027-01-01" }, rows)).toBeNull();
  });
});

describe("helpers", () => {
  it("masks IBANs", () => {
    expect(maskIban("PT50 0007 0000 0012 3456 7892 3")).toBe("•••• 8923");
    expect(maskIban(null)).toBeNull();
  });
  it("keeps an overlap window but never goes before sync_from", () => {
    expect(syncWindowStart("2026-12-06", null, 7, addDays)).toBe("2026-12-06");
    expect(syncWindowStart("2026-12-06", "2026-12-20", 7, addDays)).toBe("2026-12-13");
    expect(syncWindowStart("2026-12-06", "2026-12-08", 7, addDays)).toBe("2026-12-06");
  });
});
