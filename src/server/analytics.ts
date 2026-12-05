import "server-only";
import { addMonths, monthKey, monthRange } from "@/domain/dates";
import { summarize, spendingBy, type LedgerTx } from "@/domain/ledger";
import { budgetActiveIn, budgetProgress, descendantIds } from "@/domain/budgets";
import { ledgerBetween, listBudgets, listCategories, type CategoryRow } from "./queries";

/** Maps a category to its top-level ancestor so reports roll subcategories up. */
export function rootOf(cats: CategoryRow[]) {
  const byId = new Map(cats.map((c) => [c.id, c]));
  return (id: string | null | undefined): string | null => {
    let cur = id ? byId.get(id) : undefined;
    let guard = 0;
    while (cur?.parentId && byId.has(cur.parentId) && guard++ < 10) cur = byId.get(cur.parentId);
    return cur?.id ?? null;
  };
}

export async function monthOverview(userId: string, month: string, currency = "EUR") {
  const { start, end } = monthRange(month);
  const [txs, cats, budgetRows] = await Promise.all([
    ledgerBetween(userId, start, end),
    listCategories(userId, true),
    listBudgets(userId),
  ]);
  const ledger = txs as LedgerTx[];
  const summary = summarize(ledger, currency);
  const root = rootOf(cats);
  const catById = new Map(cats.map((c) => [c.id, c]));
  const byCategory = spendingBy(ledger, (t) => root(t.categoryId), currency).map((r) => ({
    ...r,
    category: r.key === "__none__" ? null : (catById.get(r.key) ?? null),
  }));

  const budgets = budgetRows
    .filter((b) => budgetActiveIn(b.budget, month))
    .map((b) => {
      const ids = descendantIds(b.budget.categoryId, cats);
      const spent = spendingBy(ledger.filter((t) => t.categoryId && ids.has(t.categoryId)), () => "x", currency)[0]?.amount ?? 0;
      return { ...b, progress: budgetProgress(b.budget.amountMinor, Math.max(0, spent), b.budget.alertThresholdPct) };
    });

  return { summary, byCategory, budgets, txs, cats };
}

/** Income vs spending for the last `n` months ending at `month`. */
export async function monthlyTrend(userId: string, month: string, n = 6, currency = "EUR") {
  const startMonth = monthKey(addMonths(`${month}-01`, -(n - 1)));
  const { end } = monthRange(month);
  const txs = (await ledgerBetween(userId, `${startMonth}-01`, end)) as LedgerTx[];
  return Array.from({ length: n }, (_, i) => {
    const m = monthKey(addMonths(`${startMonth}-01`, i));
    const s = summarize(txs.filter((t) => monthKey(t.occurredOn) === m), currency);
    return { month: m, ...s };
  });
}
