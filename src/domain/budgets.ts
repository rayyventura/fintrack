import type { Minor } from "./money";

export type BudgetState = "ok" | "warning" | "over";

export interface BudgetProgress {
  limit: Minor;
  spent: Minor;
  remaining: Minor;
  pct: number; // 0..∞, rounded
  state: BudgetState;
}

export function budgetProgress(limit: Minor, spent: Minor, alertThresholdPct = 80): BudgetProgress {
  const pct = limit > 0 ? Math.round((spent / limit) * 100) : 0;
  const state: BudgetState = spent > limit ? "over" : pct >= alertThresholdPct ? "warning" : "ok";
  return { limit, spent, remaining: limit - spent, pct, state };
}

/** Category ids that roll up into a budget: the category plus its descendants. */
export function descendantIds(rootId: string, cats: { id: string; parentId: string | null }[]): Set<string> {
  const ids = new Set([rootId]);
  let added = true;
  while (added) {
    added = false;
    for (const c of cats) {
      if (c.parentId && ids.has(c.parentId) && !ids.has(c.id)) {
        ids.add(c.id);
        added = true;
      }
    }
  }
  return ids;
}

/** Is a monthly budget active in the given "YYYY-MM" month? */
export function budgetActiveIn(budget: { startsOn: string; endsOn: string | null }, month: string): boolean {
  const monthStart = `${month}-01`;
  if (budget.startsOn.slice(0, 7) > month) return false;
  if (budget.endsOn && budget.endsOn < monthStart) return false;
  return true;
}

export interface GoalProgress {
  saved: Minor;
  target: Minor;
  pct: number;
  remaining: Minor;
  monthlyNeeded: Minor | null; // to hit target date
}

export function goalProgress(target: Minor, contributions: Minor[], today: string, targetDate: string | null): GoalProgress {
  const saved = contributions.reduce((a, b) => a + b, 0);
  const remaining = Math.max(0, target - saved);
  let monthlyNeeded: Minor | null = null;
  if (targetDate && remaining > 0) {
    const [ty, tm] = targetDate.split("-").map(Number);
    const [cy, cm] = today.split("-").map(Number);
    const months = Math.max(1, (ty - cy) * 12 + (tm - cm));
    monthlyNeeded = Math.ceil(remaining / months);
  }
  return { saved, target, remaining, pct: target > 0 ? Math.min(100, Math.round((saved / target) * 100)) : 0, monthlyNeeded };
}
