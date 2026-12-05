"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../db";
import { CADENCES, budgets, categories, goalContributions, recurringDismissals, recurringSchedules, savingsGoals } from "../db/schema";
import { requireUser } from "../session";
import { amount, back, firstError, formObject, isoDate, optionalIsoDate, optionalUuid, requiredStr, str } from "../form";

// ---------- Budgets ----------
export async function createBudget(fd: FormData) {
  const user = await requireUser();
  const parsed = z
    .object({
      categoryId: z.string().uuid(),
      amount,
      alertThresholdPct: z.coerce.number().int().min(1).max(100).default(80),
      startsOn: isoDate,
    })
    .safeParse({ ...formObject(fd), startsOn: `${String(fd.get("startMonth") || user.today.slice(0, 7))}-01` });
  if (!parsed.success) back("/budgets", { error: firstError(parsed.error) });
  const d = parsed.data;
  if (d.amount <= 0) back("/budgets", { error: "Budget must be more than zero" });
  const db = getDb();
  const [cat] = await db
    .select()
    .from(categories)
    .where(and(eq(categories.id, d.categoryId), eq(categories.userId, user.id)))
    .limit(1);
  if (!cat) back("/budgets", { error: "Category not found" });
  await db.insert(budgets).values({
    userId: user.id,
    categoryId: d.categoryId,
    amountMinor: d.amount,
    alertThresholdPct: d.alertThresholdPct,
    startsOn: d.startsOn,
  });
  revalidatePath("/budgets");
  revalidatePath("/");
  back("/budgets", { notice: `Budget for ${cat.name} created` });
}

export async function updateBudget(fd: FormData) {
  const user = await requireUser();
  const parsed = z
    .object({ id: z.string().uuid(), amount, alertThresholdPct: z.coerce.number().int().min(1).max(100) })
    .safeParse(formObject(fd));
  if (!parsed.success) back("/budgets", { error: firstError(parsed.error) });
  const d = parsed.data;
  if (d.amount <= 0) back("/budgets", { error: "Budget must be more than zero" });
  await getDb()
    .update(budgets)
    .set({ amountMinor: d.amount, alertThresholdPct: d.alertThresholdPct })
    .where(and(eq(budgets.id, d.id), eq(budgets.userId, user.id)));
  revalidatePath("/budgets");
  revalidatePath("/");
  back("/budgets", { notice: "Budget updated" });
}

export async function deleteBudget(fd: FormData) {
  const user = await requireUser();
  await getDb()
    .delete(budgets)
    .where(and(eq(budgets.id, String(fd.get("id") ?? "")), eq(budgets.userId, user.id)));
  revalidatePath("/budgets");
  revalidatePath("/");
  back("/budgets", { notice: "Budget deleted" });
}

// ---------- Goals ----------
export async function createGoal(fd: FormData) {
  const user = await requireUser();
  const parsed = z
    .object({ name: requiredStr(80), amount, targetDate: optionalIsoDate })
    .safeParse(formObject(fd));
  if (!parsed.success) back("/goals", { error: firstError(parsed.error) });
  const d = parsed.data;
  if (d.amount <= 0) back("/goals", { error: "Target must be more than zero" });
  await getDb().insert(savingsGoals).values({ userId: user.id, name: d.name, targetAmountMinor: d.amount, targetDate: d.targetDate });
  revalidatePath("/goals");
  back("/goals", { notice: `Goal “${d.name}” created` });
}

export async function addContribution(fd: FormData) {
  const user = await requireUser();
  const parsed = z
    .object({ goalId: z.string().uuid(), amount, contributedOn: isoDate, note: str(200), direction: z.enum(["in", "out"]).default("in") })
    .safeParse({ contributedOn: user.today, ...formObject(fd) });
  if (!parsed.success) back("/goals", { error: firstError(parsed.error) });
  const d = parsed.data;
  const db = getDb();
  const [goal] = await db
    .select()
    .from(savingsGoals)
    .where(and(eq(savingsGoals.id, d.goalId), eq(savingsGoals.userId, user.id)))
    .limit(1);
  if (!goal) back("/goals", { error: "Goal not found" });
  const signed = d.direction === "out" ? -Math.abs(d.amount) : Math.abs(d.amount);
  await db.insert(goalContributions).values({ goalId: goal.id, userId: user.id, amountMinor: signed, contributedOn: d.contributedOn, note: d.note });
  revalidatePath("/goals");
  back("/goals", { notice: signed > 0 ? "Contribution added" : "Withdrawal recorded" });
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
  await getDb()
    .delete(savingsGoals)
    .where(and(eq(savingsGoals.id, String(fd.get("id") ?? "")), eq(savingsGoals.userId, user.id)));
  revalidatePath("/goals");
  back("/goals", { notice: "Goal deleted" });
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
  const parsed = scheduleSchema.safeParse(formObject(fd));
  if (!parsed.success) back("/recurring", { error: firstError(parsed.error) });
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
  back("/recurring", { notice: `“${d.name}” added to your recurring payments` });
}

export async function dismissRecurring(fd: FormData) {
  const user = await requireUser();
  const key = String(fd.get("merchantKey") ?? "").slice(0, 120);
  if (key) await getDb().insert(recurringDismissals).values({ userId: user.id, merchantKey: key }).onConflictDoNothing();
  revalidatePath("/recurring");
  back("/recurring", { notice: "Suggestion dismissed" });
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
  await getDb()
    .delete(recurringSchedules)
    .where(and(eq(recurringSchedules.id, String(fd.get("id") ?? "")), eq(recurringSchedules.userId, user.id)));
  revalidatePath("/recurring");
  revalidatePath("/");
  back("/recurring", { notice: "Recurring payment removed" });
}
