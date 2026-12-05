"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../db";
import { CADENCES, budgets, categories, financialAccounts, goalContributions, recurringDismissals, recurringSchedules, savingsGoals } from "../db/schema";
import { requireUser } from "../session";
import { amount, back, firstError, formObject, isoDate, optionalIsoDate, optionalUuid, requiredStr, str } from "../form";
import { getI18n } from "@/i18n/server";
import { fmt } from "@/i18n/config";

// ---------- Budgets ----------
export async function createBudget(fd: FormData) {
  const user = await requireUser();
  const { m } = await getI18n();
  const parsed = z
    .object({
      categoryId: z.string().uuid(),
      amount,
      alertThresholdPct: z.coerce.number().int().min(1).max(100).default(80),
      startsOn: isoDate,
    })
    .safeParse({ ...formObject(fd), startsOn: `${String(fd.get("startMonth") || user.today.slice(0, 7))}-01` });
  if (!parsed.success) back("/budgets", { error: firstError(parsed.error, m) });
  const d = parsed.data;
  if (d.amount <= 0) back("/budgets", { error: m.flash.budgetPositive });
  const db = getDb();
  const [cat] = await db
    .select()
    .from(categories)
    .where(and(eq(categories.id, d.categoryId), eq(categories.userId, user.id)))
    .limit(1);
  if (!cat) back("/budgets", { error: m.flash.categoryNotFound });
  await db.insert(budgets).values({
    userId: user.id,
    categoryId: d.categoryId,
    amountMinor: d.amount,
    alertThresholdPct: d.alertThresholdPct,
    startsOn: d.startsOn,
  });
  revalidatePath("/budgets");
  revalidatePath("/");
  back("/budgets", { notice: fmt(m.flash.budgetCreated, { name: cat.name }) });
}

export async function updateBudget(fd: FormData) {
  const user = await requireUser();
  const { m } = await getI18n();
  const parsed = z
    .object({ id: z.string().uuid(), amount, alertThresholdPct: z.coerce.number().int().min(1).max(100) })
    .safeParse(formObject(fd));
  if (!parsed.success) back("/budgets", { error: firstError(parsed.error, m) });
  const d = parsed.data;
  if (d.amount <= 0) back("/budgets", { error: m.flash.budgetPositive });
  await getDb()
    .update(budgets)
    .set({ amountMinor: d.amount, alertThresholdPct: d.alertThresholdPct })
    .where(and(eq(budgets.id, d.id), eq(budgets.userId, user.id)));
  revalidatePath("/budgets");
  revalidatePath("/");
  back("/budgets", { notice: m.flash.budgetUpdated });
}

export async function deleteBudget(fd: FormData) {
  const user = await requireUser();
  const { m } = await getI18n();
  await getDb()
    .delete(budgets)
    .where(and(eq(budgets.id, String(fd.get("id") ?? "")), eq(budgets.userId, user.id)));
  revalidatePath("/budgets");
  revalidatePath("/");
  back("/budgets", { notice: m.flash.budgetDeleted });
}

// ---------- Goals ----------
export async function createGoal(fd: FormData) {
  const user = await requireUser();
  const { m } = await getI18n();
  const parsed = z
    .object({ name: requiredStr(80), amount, targetDate: optionalIsoDate })
    .safeParse(formObject(fd));
  if (!parsed.success) back("/goals", { error: firstError(parsed.error, m) });
  const d = parsed.data;
  if (d.amount <= 0) back("/goals", { error: m.flash.targetPositive });
  await getDb().insert(savingsGoals).values({ userId: user.id, name: d.name, targetAmountMinor: d.amount, targetDate: d.targetDate });
  revalidatePath("/goals");
  back("/goals", { notice: fmt(m.flash.goalCreated, { name: d.name }) });
}

export async function addContribution(fd: FormData) {
  const user = await requireUser();
  const { m } = await getI18n();
  const parsed = z
    .object({ goalId: z.string().uuid(), amount, contributedOn: isoDate, note: str(200), direction: z.enum(["in", "out"]).default("in") })
    .safeParse({ contributedOn: user.today, ...formObject(fd) });
  if (!parsed.success) back("/goals", { error: firstError(parsed.error, m) });
  const d = parsed.data;
  const db = getDb();
  const [goal] = await db
    .select()
    .from(savingsGoals)
    .where(and(eq(savingsGoals.id, d.goalId), eq(savingsGoals.userId, user.id)))
    .limit(1);
  if (!goal) back("/goals", { error: m.flash.goalNotFound });
  const signed = d.direction === "out" ? -Math.abs(d.amount) : Math.abs(d.amount);
  await db.insert(goalContributions).values({ goalId: goal.id, userId: user.id, amountMinor: signed, contributedOn: d.contributedOn, note: d.note });
  revalidatePath("/goals");
  back("/goals", { notice: signed > 0 ? m.flash.contributionAdded : m.flash.withdrawalRecorded });
}

export async function setGoalStatus(fd: FormData) {
  const user = await requireUser();
  const status = z.enum(["active", "achieved", "archived"]).catch("active").parse(fd.get("status"));
  await getDb()
    .update(savingsGoals)
    .set({ status, updatedAt: new Date() })
    .where(and(eq(savingsGoals.id, String(fd.get("id") ?? "")), eq(savingsGoals.userId, user.id)));
  revalidatePath("/goals");
  back("/goals", {});
}

export async function deleteGoal(fd: FormData) {
  const user = await requireUser();
  const { m } = await getI18n();
  await getDb()
    .delete(savingsGoals)
    .where(and(eq(savingsGoals.id, String(fd.get("id") ?? "")), eq(savingsGoals.userId, user.id)));
  revalidatePath("/goals");
  back("/goals", { notice: m.flash.goalDeleted });
}

// ---------- Recurring ----------
const scheduleSchema = z.object({
  name: requiredStr(80),
  merchantKey: str(120),
  accountId: optionalUuid,
  categoryId: optionalUuid,
  amount,
  currency: z.string().regex(/^[A-Z]{3}$/).default("EUR"),
  cadence: z.enum(CADENCES),
  nextDueOn: isoDate,
});

export async function confirmRecurring(fd: FormData) {
  const user = await requireUser();
  const { m } = await getI18n();
  const parsed = scheduleSchema.safeParse(formObject(fd));
  if (!parsed.success) back("/recurring", { error: firstError(parsed.error, m) });
  const d = parsed.data;
  await getDb().insert(recurringSchedules).values({
    userId: user.id,
    name: d.name,
    merchantKey: d.merchantKey,
    accountId: d.accountId,
    categoryId: d.categoryId,
    amountMinor: d.amount,
    currency: d.currency,
    cadence: d.cadence,
    nextDueOn: d.nextDueOn,
  });
  revalidatePath("/recurring");
  revalidatePath("/");
  back("/recurring", { notice: fmt(m.flash.recurringAdded, { name: d.name }) });
}

/** Manually set up a recurring income or outgoing (salary, rent, subscriptions). */
export async function createSchedule(fd: FormData) {
  const user = await requireUser();
  const { m } = await getI18n();
  const parsed = z
    .object({
      kind: z.enum(["income", "expense"]),
      name: requiredStr(80),
      amount,
      cadence: z.enum(CADENCES),
      nextDueOn: isoDate,
      accountId: optionalUuid,
      categoryId: optionalUuid,
    })
    .safeParse(formObject(fd));
  if (!parsed.success) back("/recurring", { error: firstError(parsed.error, m) });
  const d = parsed.data;
  if (d.amount === 0) back("/recurring", { error: m.flash.amountZero });
  const autoPost = fd.get("autoPost") === "on";
  if (autoPost && !d.accountId) back("/recurring", { error: m.flash.autoPostNeedsAccount });
  const db = getDb();
  let currency = user.currency;
  if (d.accountId) {
    const [acc] = await db
      .select({ currency: financialAccounts.currency })
      .from(financialAccounts)
      .where(and(eq(financialAccounts.id, d.accountId), eq(financialAccounts.userId, user.id)))
      .limit(1);
    if (!acc) back("/recurring", { error: m.flash.accountNotFound });
    currency = acc.currency;
  }
  if (d.categoryId) {
    const [cat] = await db
      .select({ id: categories.id })
      .from(categories)
      .where(and(eq(categories.id, d.categoryId), eq(categories.userId, user.id)))
      .limit(1);
    if (!cat) back("/recurring", { error: m.flash.categoryNotFound });
  }
  const abs = Math.abs(d.amount);
  await db.insert(recurringSchedules).values({
    userId: user.id,
    name: d.name,
    accountId: d.accountId,
    categoryId: d.categoryId,
    amountMinor: d.kind === "expense" ? -abs : abs,
    currency,
    cadence: d.cadence,
    nextDueOn: d.nextDueOn,
    autoPost,
  });
  revalidatePath("/recurring");
  revalidatePath("/");
  back("/recurring", { notice: fmt(m.flash.recurringAdded, { name: d.name }) });
}

export async function setScheduleAutoPost(fd: FormData) {
  const user = await requireUser();
  await getDb()
    .update(recurringSchedules)
    .set({ autoPost: fd.get("autoPost") === "1" })
    .where(and(eq(recurringSchedules.id, String(fd.get("id") ?? "")), eq(recurringSchedules.userId, user.id)));
  revalidatePath("/recurring");
  back("/recurring", {});
}

export async function dismissRecurring(fd: FormData) {
  const user = await requireUser();
  const { m } = await getI18n();
  const key = String(fd.get("merchantKey") ?? "").slice(0, 120);
  if (key) await getDb().insert(recurringDismissals).values({ userId: user.id, merchantKey: key }).onConflictDoNothing();
  revalidatePath("/recurring");
  back("/recurring", { notice: m.flash.suggestionDismissed });
}

export async function toggleSchedule(fd: FormData) {
  const user = await requireUser();
  await getDb()
    .update(recurringSchedules)
    .set({ isActive: fd.get("active") === "1" })
    .where(and(eq(recurringSchedules.id, String(fd.get("id") ?? "")), eq(recurringSchedules.userId, user.id)));
  revalidatePath("/recurring");
  revalidatePath("/");
  back("/recurring", {});
}

export async function deleteSchedule(fd: FormData) {
  const user = await requireUser();
  const { m } = await getI18n();
  await getDb()
    .delete(recurringSchedules)
    .where(and(eq(recurringSchedules.id, String(fd.get("id") ?? "")), eq(recurringSchedules.userId, user.id)));
  revalidatePath("/recurring");
  revalidatePath("/");
  back("/recurring", { notice: m.flash.recurringRemoved });
}
