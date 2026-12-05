import { textMatches, type MatchType } from "./matching";

export interface RuleLike {
  id: string;
  field: "any" | "description" | "merchant";
  matchType: MatchType;
  matchValue: string;
  categoryId: string;
  setMerchant?: string | null;
  priority: number;
  isEnabled: boolean;
  createdAt?: Date | string;
}

export interface Categorisable {
  description: string;
  merchantName?: string | null;
}

/** Lower priority number wins; ties broken by oldest rule first. */
export function sortRules<T extends RuleLike>(rules: T[]): T[] {
  return [...rules].sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    return String(a.createdAt ?? "").localeCompare(String(b.createdAt ?? ""));
  });
}

export function ruleMatches(rule: RuleLike, tx: Categorisable): boolean {
  if (!rule.isEnabled) return false;
  const targets =
    rule.field === "description"
      ? [tx.description]
      : rule.field === "merchant"
        ? [tx.merchantName]
        : [tx.description, tx.merchantName];
  return targets.some((t) => textMatches(rule.matchType, rule.matchValue, t));
}

export function findMatchingRule<T extends RuleLike>(rules: T[], tx: Categorisable): T | null {
  for (const rule of sortRules(rules)) if (ruleMatches(rule, tx)) return rule;
  return null;
}

export interface RuleLabels {
  field: Record<RuleLike["field"], string>;
  match: Record<MatchType, string>;
}

export const EN_RULE_LABELS: RuleLabels = {
  field: { any: "description or merchant", description: "description", merchant: "merchant" },
  match: { contains: "contains", starts_with: "starts with", equals: "equals", regex: "matches pattern" },
};

/** Human-readable explanation, shown next to auto-categorised transactions. */
export function explainRule(rule: RuleLike, categoryName: string, labels: RuleLabels = EN_RULE_LABELS): string {
  const field = labels.field[rule.field];
  const how = labels.match[rule.matchType] ?? rule.matchType;
  return `${field} ${how} “${rule.matchValue}” → ${categoryName}`;
}

/**
 * Suggests a category from history: the most common category previously used
 * for the same merchant key. Returns null unless there's a clear winner.
 */
export function suggestCategory(
  merchantKey: string,
  history: { merchantKey: string; categoryId: string | null }[],
): { categoryId: string; confidence: number } | null {
  const counts = new Map<string, number>();
  let total = 0;
  for (const h of history) {
    if (h.merchantKey !== merchantKey || !h.categoryId) continue;
    counts.set(h.categoryId, (counts.get(h.categoryId) ?? 0) + 1);
    total++;
  }
  if (total === 0) return null;
  const [best, n] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  const confidence = n / total;
  return confidence >= 0.6 ? { categoryId: best, confidence } : null;
}
