import { addDays, addMonths, daysBetween } from "./dates";
import type { Minor } from "./money";

export type Cadence = "weekly" | "monthly" | "yearly";

export interface RecurringInput {
  merchantKey: string;
  merchantName: string;
  amountMinor: Minor; // signed
  occurredOn: string;
  categoryId?: string | null;
  accountId?: string | null;
  currency: string;
}

export interface RecurringSuggestion {
  merchantKey: string;
  merchantName: string;
  cadence: Cadence;
  typicalAmountMinor: Minor;
  occurrences: number;
  lastOn: string;
  nextDueOn: string;
  categoryId: string | null;
  accountId: string | null;
  currency: string;
}

const CADENCE_DAYS: Record<Cadence, [number, number]> = {
  weekly: [6, 8],
  monthly: [27, 33],
  yearly: [355, 375],
};

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
}

export function nextOccurrence(from: string, cadence: Cadence): string {
  if (cadence === "weekly") return addDays(from, 7);
  if (cadence === "monthly") return addMonths(from, 1);
  return addMonths(from, 12);
}

/**
 * Detects likely recurring payments: same merchant, regular spacing, similar amount.
 * These are suggestions only; the user confirms them into schedules.
 */
export function detectRecurring(txs: RecurringInput[], minOccurrences = 3): RecurringSuggestion[] {
  const groups = new Map<string, RecurringInput[]>();
  for (const tx of txs) {
    if (!tx.merchantKey) continue;
    const key = `${tx.merchantKey}|${tx.currency}|${Math.sign(tx.amountMinor)}`;
    const list = groups.get(key) ?? [];
    list.push(tx);
    groups.set(key, list);
  }

  const out: RecurringSuggestion[] = [];
  for (const list of groups.values()) {
    // One per day max, sorted by date.
    const byDay = new Map<string, RecurringInput>();
    for (const t of list) if (!byDay.has(t.occurredOn)) byDay.set(t.occurredOn, t);
    const items = [...byDay.values()].sort((a, b) => a.occurredOn.localeCompare(b.occurredOn));
    const needed = Math.max(2, minOccurrences);
    if (items.length < needed) continue;

    const gaps = items.slice(1).map((t, i) => daysBetween(items[i].occurredOn, t.occurredOn));
    const typicalGap = median(gaps);
    const cadence = (Object.keys(CADENCE_DAYS) as Cadence[]).find((c) => {
      const [lo, hi] = CADENCE_DAYS[c];
      return typicalGap >= lo && typicalGap <= hi;
    });
    if (!cadence) continue;
    const [lo, hi] = CADENCE_DAYS[cadence];
    const regular = gaps.filter((g) => g >= lo && g <= hi).length;
    if (regular / gaps.length < 0.75) continue;

    const amounts = items.map((t) => Math.abs(t.amountMinor));
    const typical = median(amounts);
    const similar = amounts.filter((a) => Math.abs(a - typical) <= Math.max(100, typical * 0.15)).length;
    if (similar / amounts.length < 0.75) continue;

    const last = items[items.length - 1];
    out.push({
      merchantKey: last.merchantKey,
      merchantName: last.merchantName,
      cadence,
      typicalAmountMinor: Math.sign(last.amountMinor) * typical,
      occurrences: items.length,
      lastOn: last.occurredOn,
      nextDueOn: nextOccurrence(last.occurredOn, cadence),
      categoryId: last.categoryId ?? null,
      accountId: last.accountId ?? null,
      currency: last.currency,
    });
  }
  return out.sort((a, b) => Math.abs(b.typicalAmountMinor) - Math.abs(a.typicalAmountMinor));
}

/** Monthly-equivalent cost of a schedule, for the recurring overview. */
export function monthlyEquivalent(amountMinor: Minor, cadence: Cadence): Minor {
  if (cadence === "monthly") return amountMinor;
  if (cadence === "weekly") return Math.round((amountMinor * 52) / 12);
  return Math.round(amountMinor / 12);
}
