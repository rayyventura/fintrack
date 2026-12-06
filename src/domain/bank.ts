/**
 * Pure helpers for bank sync: turning provider (Enable Banking, Berlin Group
 * style) transactions into fintrack's shape, and matching bank rows against
 * recurring entries. No I/O here so it stays unit tested.
 */
import { daysBetween } from "./dates";
import type { Minor } from "./money";

/** The subset of Enable Banking's Transaction object that fintrack reads. */
export interface ProviderTransaction {
  transaction_id?: string | null;
  entry_reference?: string | null;
  transaction_amount: { amount: string; currency: string };
  credit_debit_indicator?: string | null;
  status?: string | null;
  booking_date?: string | null;
  value_date?: string | null;
  transaction_date?: string | null;
  creditor?: { name?: string | null } | null;
  debtor?: { name?: string | null } | null;
  remittance_information?: string[] | null;
  bank_transaction_code?: { description?: string | null } | null;
  note?: string | null;
}

export interface BankTx {
  /** Provider's stable id when the bank gives one; null means the caller derives a fallback hash. */
  providerId: string | null;
  occurredOn: string;
  amountMinor: Minor;
  currency: string;
  description: string;
  status: "booked" | "pending";
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}/;

/** "12.3" → 1230, "-0.05" → -5. Strict: API amounts are plain decimals with a dot. */
export function decimalToMinor(input: string): Minor | null {
  const s = String(input ?? "").trim();
  const m = /^([+-]?)(\d+)(?:\.(\d+))?$/.exec(s);
  if (!m) return null;
  const frac = (m[3] ?? "").padEnd(2, "0");
  // More than 2 decimals is only accepted when the extra digits are zeros ("12.300").
  if (frac.length > 2 && /[1-9]/.test(frac.slice(2))) return null;
  const minor = Number(m[2]) * 100 + Number(frac.slice(0, 2));
  if (!Number.isSafeInteger(minor)) return null;
  return m[1] === "-" ? -minor : minor;
}

/** Shows only the last 4 characters of an IBAN. */
export function maskIban(iban: string | null | undefined): string | null {
  const s = (iban ?? "").replace(/\s+/g, "");
  if (s.length < 5) return null;
  return `•••• ${s.slice(-4)}`;
}

function clean(s: string | null | undefined): string {
  return (s ?? "").replace(/\s+/g, " ").trim();
}

/**
 * Maps one provider transaction. Returns null for rows that must never be
 * booked (cancelled, rejected, unparseable). The sign comes from the
 * credit/debit indicator: debits are negative, credits positive.
 */
export function mapProviderTransaction(t: ProviderTransaction): BankTx | null {
  const status = (t.status ?? "BOOK").toUpperCase();
  if (status !== "BOOK" && status !== "PDNG") return null;

  const raw = decimalToMinor(t.transaction_amount?.amount ?? "");
  if (raw === null || raw === 0) return null;
  const indicator = (t.credit_debit_indicator ?? "").toUpperCase();
  const amountMinor = indicator === "DBIT" ? -Math.abs(raw) : indicator === "CRDT" ? Math.abs(raw) : raw;

  const date = [t.transaction_date, t.booking_date, t.value_date].find((d) => d && ISO_DATE.test(d));
  if (!date) return null;

  const counterparty = clean(amountMinor < 0 ? t.creditor?.name : t.debtor?.name);
  const remittance = clean((t.remittance_information ?? []).join(" "));
  const parts = [counterparty, remittance].filter(Boolean);
  if (parts.length === 2 && parts[1].toLowerCase().includes(parts[0].toLowerCase())) parts.shift();
  const description =
    parts.join(" · ") || clean(t.bank_transaction_code?.description) || clean(t.note) || "Bank transaction";

  const providerId = clean(t.transaction_id) || clean(t.entry_reference) || null;
  return {
    providerId,
    occurredOn: date.slice(0, 10),
    amountMinor,
    currency: (t.transaction_amount.currency ?? "").toUpperCase(),
    description: description.slice(0, 300),
    status: status === "BOOK" ? "booked" : "pending",
  };
}

export interface AmountDateCandidate {
  id: string;
  amountMinor: Minor;
  occurredOn: string;
}

/**
 * Finds the row that most likely is the same money movement as `expected`,
 * allowing small differences (a salary of 3 500 € arriving as 3 497,12 €, a
 * rent paid two days early). Same sign is required. Closest date wins, then
 * closest amount.
 */
export function findRecurringMatch<T extends AmountDateCandidate>(
  expected: { amountMinor: Minor; occurredOn: string },
  candidates: T[],
  opts: { tolerancePct?: number; toleranceDays?: number } = {},
): T | null {
  const pct = opts.tolerancePct ?? 5;
  const days = opts.toleranceDays ?? 5;
  const maxDiff = Math.abs(expected.amountMinor) * (pct / 100);
  let best: { c: T; gap: number; diff: number } | null = null;
  for (const c of candidates) {
    if (Math.sign(c.amountMinor) !== Math.sign(expected.amountMinor)) continue;
    const diff = Math.abs(c.amountMinor - expected.amountMinor);
    if (diff > maxDiff) continue;
    const gap = Math.abs(daysBetween(c.occurredOn, expected.occurredOn));
    if (gap > days) continue;
    if (!best || gap < best.gap || (gap === best.gap && diff < best.diff)) best = { c, gap, diff };
  }
  return best?.c ?? null;
}

/** Where the next sync should start: a few days back for late-booking rows, never before sync_from. */
export function syncWindowStart(syncFrom: string, syncedThrough: string | null, overlapDays: number, addDays: (iso: string, n: number) => string): string {
  if (!syncedThrough) return syncFrom;
  const back = addDays(syncedThrough, -overlapDays);
  return back > syncFrom ? back : syncFrom;
}
