import "server-only";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { getDb } from "../db";
import { categorisationRules, merchantAliases, transactions, type CategorySource } from "../db/schema";
import { findMatchingRule, suggestCategory } from "@/domain/categorisation";
import { merchantKey, normalizeMerchant } from "@/domain/merchant";

export interface CategoriseContext {
  rules: (typeof categorisationRules.$inferSelect)[];
  aliases: (typeof merchantAliases.$inferSelect)[];
  history: { merchantKey: string; categoryId: string | null }[];
}

export async function loadCategoriseContext(userId: string): Promise<CategoriseContext> {
  const db = getDb();
  const [rules, aliases, hist] = await Promise.all([
    db.select().from(categorisationRules).where(eq(categorisationRules.userId, userId)),
    db.select().from(merchantAliases).where(eq(merchantAliases.userId, userId)),
    db
      .select({ merchantName: transactions.merchantName, categoryId: transactions.categoryId })
      .from(transactions)
      .where(and(eq(transactions.userId, userId), isNotNull(transactions.categoryId), eq(transactions.categorySource, "manual")))
      .orderBy(desc(transactions.occurredOn))
      .limit(2000),
  ]);
  return {
    rules,
    aliases,
    history: hist.map((h) => ({ merchantKey: merchantKey(h.merchantName ?? ""), categoryId: h.categoryId })),
  };
}

export interface CategoriseResult {
  merchantName: string;
  categoryId: string | null;
  categorySource: CategorySource | null;
  ruleId: string | null;
}

/**
 * Resolves merchant and category for a transaction. Explicit user choices win,
 * then rules, then history-based suggestions (marked as such, always editable).
 */
export function categorise(
  ctx: CategoriseContext,
  input: { description: string; merchantName?: string | null; categoryId?: string | null },
): CategoriseResult {
  const baseMerchant = input.merchantName?.trim() || normalizeMerchant(input.description, ctx.aliases);
  if (input.categoryId) {
    return { merchantName: baseMerchant, categoryId: input.categoryId, categorySource: "manual", ruleId: null };
  }
  const rule = findMatchingRule(ctx.rules, { description: input.description, merchantName: baseMerchant });
  if (rule) {
    return {
      merchantName: rule.setMerchant?.trim() || baseMerchant,
      categoryId: rule.categoryId,
      categorySource: "rule",
      ruleId: rule.id,
    };
  }
  const suggestion = suggestCategory(merchantKey(baseMerchant), ctx.history);
  if (suggestion) {
    return { merchantName: baseMerchant, categoryId: suggestion.categoryId, categorySource: "suggestion", ruleId: null };
  }
  return { merchantName: baseMerchant, categoryId: null, categorySource: null, ruleId: null };
}
