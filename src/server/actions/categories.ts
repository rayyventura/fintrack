"use server";

import { revalidatePath } from "next/cache";
import { and, eq, isNull, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../db";
import { CATEGORY_KINDS, MATCH_TYPES, RULE_FIELDS, categories, categorisationRules, merchantAliases, transactions } from "../db/schema";
import { requireUser } from "../session";
import { back, firstError, formObject, optionalUuid, requiredStr, str } from "../form";
import { isValidPattern } from "@/domain/matching";
import { findMatchingRule } from "@/domain/categorisation";
import { normalizeMerchant } from "@/domain/merchant";
import { getI18n } from "@/i18n/server";
import { fmt, plural } from "@/i18n/config";

const PATH = "/categories";
function revalidate() {
  for (const p of [PATH, "/transactions", "/", "/budgets", "/reports"]) revalidatePath(p);
}

async function ownsCategory(userId: string, id: string | null) {
  if (!id) return true;
  const [c] = await getDb()
    .select({ id: categories.id })
    .from(categories)
    .where(and(eq(categories.id, id), eq(categories.userId, userId)))
    .limit(1);
  return !!c;
}

export async function createCategory(fd: FormData) {
  const user = await requireUser();
  const { m } = await getI18n();
  const parsed = z
    .object({ name: requiredStr(60), kind: z.enum(CATEGORY_KINDS), parentId: optionalUuid, color: str(9) })
    .safeParse(formObject(fd));
  if (!parsed.success) back(PATH, { error: firstError(parsed.error, m) });
  const d = parsed.data;
  if (!(await ownsCategory(user.id, d.parentId))) back(PATH, { error: m.flash.parentNotFound });
  try {
    await getDb().insert(categories).values({ userId: user.id, ...d });
  } catch {
    back(PATH, { error: m.flash.categoryExists });
  }
  revalidate();
  back(PATH, { notice: fmt(m.flash.categoryAdded, { name: d.name }) });
}

export async function updateCategory(fd: FormData) {
  const user = await requireUser();
  const { m } = await getI18n();
  const parsed = z
    .object({ id: z.string().uuid(), name: requiredStr(60), color: str(9) })
    .safeParse(formObject(fd));
  if (!parsed.success) back(PATH, { error: firstError(parsed.error, m) });
  const d = parsed.data;
  try {
    await getDb()
      .update(categories)
      .set({ name: d.name, color: d.color, isArchived: fd.get("isArchived") === "on" })
      .where(and(eq(categories.id, d.id), eq(categories.userId, user.id)));
  } catch {
    back(PATH, { error: m.flash.categoryExists });
  }
  revalidate();
  back(PATH, { notice: m.flash.categorySaved });
}

const ruleSchema = z.object({
  field: z.enum(RULE_FIELDS),
  matchType: z.enum(MATCH_TYPES),
  matchValue: requiredStr(200),
  categoryId: z.string().uuid(),
  setMerchant: str(120),
  priority: z.coerce.number().int().min(0).max(10000).default(100),
});

export async function createRule(fd: FormData) {
  const user = await requireUser();
  const { m } = await getI18n();
  const parsed = ruleSchema.safeParse(formObject(fd));
  if (!parsed.success) back(PATH, { error: firstError(parsed.error, m) });
  const d = parsed.data;
  if (!isValidPattern(d.matchType, d.matchValue)) back(PATH, { error: m.flash.invalidPattern });
  if (!(await ownsCategory(user.id, d.categoryId))) back(PATH, { error: m.flash.categoryNotFound });
  await getDb().insert(categorisationRules).values({ userId: user.id, ...d });
  revalidate();
  back(PATH, { notice: m.flash.ruleAdded });
}

export async function toggleRule(fd: FormData) {
  const user = await requireUser();
  const id = String(fd.get("id") ?? "");
  await getDb()
    .update(categorisationRules)
    .set({ isEnabled: fd.get("enable") === "1" })
    .where(and(eq(categorisationRules.id, id), eq(categorisationRules.userId, user.id)));
  revalidate();
  back(PATH, {});
}

export async function deleteRule(fd: FormData) {
  const user = await requireUser();
  const { m } = await getI18n();
  const id = String(fd.get("id") ?? "");
  await getDb()
    .delete(categorisationRules)
    .where(and(eq(categorisationRules.id, id), eq(categorisationRules.userId, user.id)));
  revalidate();
  back(PATH, { notice: m.flash.ruleDeleted });
}

/**
 * Applies rules to transactions that have no category, or whose category came
 * from a rule/suggestion. Manual choices are never overwritten.
 */
export async function applyRules() {
  const user = await requireUser();
  const { m } = await getI18n();
  const db = getDb();
  const rules = await db.select().from(categorisationRules).where(eq(categorisationRules.userId, user.id));
  const candidates = await db
    .select()
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, user.id),
        inArray(transactions.type, ["expense", "income", "refund"]),
        isNull(transactions.transferGroupId),
      ),
    );
  const byRule = new Map<string, string[]>();
  for (const tx of candidates) {
    if (tx.categorySource === "manual") continue;
    const rule = findMatchingRule(rules, { description: tx.description, merchantName: tx.merchantName });
    if (!rule || (tx.ruleId === rule.id && tx.categoryId === rule.categoryId)) continue;
    byRule.set(rule.id, [...(byRule.get(rule.id) ?? []), tx.id]);
  }
  let changed = 0;
  for (const [ruleId, ids] of byRule) {
    const rule = rules.find((r) => r.id === ruleId)!;
    for (let i = 0; i < ids.length; i += 500) {
      const chunk = ids.slice(i, i + 500);
      await db
        .update(transactions)
        .set({
          categoryId: rule.categoryId,
          categorySource: "rule",
          ruleId: rule.id,
          ...(rule.setMerchant?.trim() ? { merchantName: rule.setMerchant.trim() } : {}),
          updatedAt: new Date(),
        })
        .where(and(eq(transactions.userId, user.id), inArray(transactions.id, chunk)));
    }
    changed += ids.length;
  }
  revalidate();
  back(PATH, { notice: plural(changed, m.flash.rulesApplied) });
}

export async function createAlias(fd: FormData) {
  const user = await requireUser();
  const { m } = await getI18n();
  const parsed = z
    .object({ matchType: z.enum(MATCH_TYPES), pattern: requiredStr(200), merchantName: requiredStr(120) })
    .safeParse(formObject(fd));
  if (!parsed.success) back(PATH, { error: firstError(parsed.error, m) });
  const d = parsed.data;
  if (!isValidPattern(d.matchType, d.pattern)) back(PATH, { error: m.flash.invalidPattern });
  const db = getDb();
  await db.insert(merchantAliases).values({ userId: user.id, ...d });
  // Rename existing transactions whose bank description matches. Originals stay in `description`.
  const txs = await db
    .select({ id: transactions.id, description: transactions.description, merchantName: transactions.merchantName })
    .from(transactions)
    .where(and(eq(transactions.userId, user.id), isNull(transactions.transferGroupId)));
  const ids = txs
    .filter((t) => t.merchantName !== d.merchantName && normalizeMerchant(t.description, [d]) === d.merchantName)
    .map((t) => t.id);
  for (let i = 0; i < ids.length; i += 500) {
    await db
      .update(transactions)
      .set({ merchantName: d.merchantName })
      .where(and(eq(transactions.userId, user.id), inArray(transactions.id, ids.slice(i, i + 500))));
  }
  const changed = ids.length;
  revalidate();
  back(PATH, { notice: plural(changed, m.flash.aliasAdded) });
}

export async function deleteAlias(fd: FormData) {
  const user = await requireUser();
  const { m } = await getI18n();
  const id = String(fd.get("id") ?? "");
  await getDb().delete(merchantAliases).where(and(eq(merchantAliases.id, id), eq(merchantAliases.userId, user.id)));
  revalidate();
  back(PATH, { notice: m.flash.aliasDeleted });
}
