"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../db";
import { financialAccounts, transactions, TX_STATUSES, TX_TYPES } from "../db/schema";
import { requireUser } from "../session";
import { amount, back, firstError, formObject, isoDate, optionalAmount, optionalUuid, requiredStr, safeReturnTo, str } from "../form";
import { categorise, loadCategoriseContext } from "../services/categorise";
import { signedAmount } from "@/domain/ledger";
import { parseQuickEntry } from "@/domain/quick-entry";
import { getI18n } from "@/i18n/server";
import { fmt } from "@/i18n/config";
import { shortDate } from "@/domain/dates";

function revalidateAll() {
  for (const p of ["/", "/transactions", "/accounts", "/budgets", "/reports", "/recurring"]) revalidatePath(p);
}

async function ownedAccount(userId: string, id: string) {
  const [a] = await getDb()
    .select()
    .from(financialAccounts)
    .where(and(eq(financialAccounts.id, id), eq(financialAccounts.userId, userId)))
    .limit(1);
  return a ?? null;
}

function parseTags(raw: string | null): string[] {
  if (!raw) return [];
  return [...new Set(raw.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean))].slice(0, 20);
}

const txSchema = z.object({
  type: z.enum(TX_TYPES),
  accountId: z.string().uuid(),
  toAccountId: optionalUuid,
  amount,
  toAmount: optionalAmount,
  direction: z.enum(["in", "out"]).default("out"),
  occurredOn: isoDate,
  status: z.enum(TX_STATUSES).default("booked"),
  description: requiredStr(300),
  merchantName: str(120),
  categoryId: optionalUuid,
  notes: str(2000),
  tags: str(500),
  refundOfId: optionalUuid,
});

export async function createTransaction(fd: FormData) {
  const user = await requireUser();
  const { m } = await getI18n();
  const returnTo = safeReturnTo(fd.get("returnTo"), "/transactions");
  const errPath = `/transactions/new?type=${encodeURIComponent(String(fd.get("type") ?? "expense"))}`;
  const parsed = txSchema.safeParse(formObject(fd));
  if (!parsed.success) back(errPath, { error: firstError(parsed.error, m) });
  const d = parsed.data;
  if (d.amount === 0) back(errPath, { error: m.flash.amountZero });

  const account = await ownedAccount(user.id, d.accountId);
  if (!account) back(errPath, { error: m.flash.accountNotFound });
  const db = getDb();

  if (d.type === "transfer") {
    if (!d.toAccountId || d.toAccountId === d.accountId) back(errPath, { error: m.flash.pickOtherAccount });
    const to = await ownedAccount(user.id, d.toAccountId);
    if (!to) back(errPath, { error: m.flash.destinationNotFound });
    const outAbs = Math.abs(d.amount);
    const inAbs = to.currency === account.currency ? outAbs : Math.abs(d.toAmount ?? 0);
    if (to.currency !== account.currency && !inAbs)
      back(errPath, { error: fmt(m.flash.enterAmountReceived, { currency: to.currency }) });
    const groupId = crypto.randomUUID();
    const common = {
      userId: user.id,
      type: "transfer" as const,
      occurredOn: d.occurredOn,
      bookedOn: d.status === "booked" ? d.occurredOn : null,
      status: d.status,
      description: d.description,
      notes: d.notes,
      tags: parseTags(d.tags),
      transferGroupId: groupId,
    };
    await db.insert(transactions).values([
      { ...common, accountId: account.id, amountMinor: -outAbs, currency: account.currency, merchantName: to.name },
      { ...common, accountId: to.id, amountMinor: inAbs, currency: to.currency, merchantName: account.name },
    ]);
  } else {
    const ctx = await loadCategoriseContext(user.id);
    const c = categorise(ctx, { description: d.description, merchantName: d.merchantName, categoryId: d.categoryId });
    let refundOfId: string | null = null;
    if (d.type === "refund" && d.refundOfId) {
      const [orig] = await db
        .select({ id: transactions.id, categoryId: transactions.categoryId })
        .from(transactions)
        .where(and(eq(transactions.id, d.refundOfId), eq(transactions.userId, user.id)))
        .limit(1);
      if (orig) {
        refundOfId = orig.id;
        if (!d.categoryId && orig.categoryId) {
          c.categoryId = orig.categoryId;
          c.categorySource = "manual";
        }
      }
    }
    await db.insert(transactions).values({
      userId: user.id,
      accountId: account.id,
      type: d.type,
      amountMinor: signedAmount(d.type, d.amount, d.direction),
      currency: account.currency,
      occurredOn: d.occurredOn,
      bookedOn: d.status === "booked" ? d.occurredOn : null,
      status: d.status,
      description: d.description,
      merchantName: c.merchantName,
      categoryId: d.type === "adjustment" ? null : c.categoryId,
      categorySource: d.type === "adjustment" ? null : c.categorySource,
      ruleId: c.ruleId,
      notes: d.notes,
      tags: parseTags(d.tags),
      refundOfId,
    });
  }
  revalidateAll();
  redirect(`${returnTo}${returnTo.includes("?") ? "&" : "?"}notice=${encodeURIComponent(m.flash.transactionAdded)}`);
}

export async function quickAddTransaction(fd: FormData) {
  const user = await requireUser();
  const { m, intl } = await getI18n();
  const returnTo = safeReturnTo(fd.get("returnTo"), "/transactions");
  const text = String(fd.get("text") ?? "").slice(0, 300);
  const accountId = String(fd.get("accountId") ?? "");
  const entry = parseQuickEntry(text, user.today, m.flash.quickEntry);
  if (!entry) back(returnTo, { error: m.flash.noAmount });
  const account = await ownedAccount(user.id, accountId);
  if (!account) back(returnTo, { error: m.flash.pickQuickAccount });
  const ctx = await loadCategoriseContext(user.id);
  const c = categorise(ctx, { description: entry.description });
  await getDb().insert(transactions).values({
    userId: user.id,
    accountId: account.id,
    type: entry.type,
    amountMinor: signedAmount(entry.type, entry.amountMinor),
    currency: account.currency,
    occurredOn: entry.occurredOn,
    bookedOn: entry.occurredOn,
    status: "booked",
    description: entry.description,
    merchantName: c.merchantName,
    categoryId: c.categoryId,
    categorySource: c.categorySource,
    ruleId: c.ruleId,
  });
  revalidateAll();
  back(returnTo, { notice: fmt(m.flash.quickAdded, { description: entry.description, date: shortDate(entry.occurredOn, intl) }) });
}

const updateSchema = z.object({
  id: z.string().uuid(),
  type: z.enum(TX_TYPES),
  amount,
  direction: z.enum(["in", "out"]).default("out"),
  occurredOn: isoDate,
  status: z.enum(TX_STATUSES),
  description: requiredStr(300),
  merchantName: str(120),
  categoryId: optionalUuid,
  notes: str(2000),
  tags: str(500),
});

export async function updateTransaction(fd: FormData) {
  const user = await requireUser();
  const { m } = await getI18n();
  const id = String(fd.get("id") ?? "");
  const path = `/transactions/${id}`;
  const parsed = updateSchema.safeParse(formObject(fd));
  if (!parsed.success) back(path, { error: firstError(parsed.error, m) });
  const d = parsed.data;
  const db = getDb();
  const [tx] = await db
    .select()
    .from(transactions)
    .where(and(eq(transactions.id, d.id), eq(transactions.userId, user.id)))
    .limit(1);
  if (!tx) back("/transactions", { error: m.flash.transactionNotFound });

  if (tx.transferGroupId) {
    // Keep both legs consistent. Amount edits only for same-currency transfers.
    const legs = await db
      .select()
      .from(transactions)
      .where(and(eq(transactions.userId, user.id), eq(transactions.transferGroupId, tx.transferGroupId)));
    const sameCurrency = new Set(legs.map((l) => l.currency)).size === 1;
    const abs = Math.abs(d.amount);
    for (const leg of legs) {
      await db
        .update(transactions)
        .set({
          occurredOn: d.occurredOn,
          bookedOn: d.status === "booked" ? (leg.bookedOn ?? d.occurredOn) : null,
          status: d.status,
          description: d.description,
          notes: d.notes,
          tags: parseTags(d.tags),
          amountMinor: sameCurrency ? Math.sign(leg.amountMinor) * abs : leg.id === tx.id ? Math.sign(leg.amountMinor) * abs : leg.amountMinor,
          updatedAt: new Date(),
        })
        .where(and(eq(transactions.id, leg.id), eq(transactions.userId, user.id)));
    }
  } else {
    if (d.type === "transfer") back(path, { error: m.flash.useLinkTransfer });
    const categoryChanged = (d.categoryId ?? null) !== (tx.categoryId ?? null);
    await db
      .update(transactions)
      .set({
        type: d.type,
        amountMinor: signedAmount(d.type, d.amount, d.direction),
        occurredOn: d.occurredOn,
        bookedOn: d.status === "booked" ? (tx.bookedOn ?? d.occurredOn) : null,
        status: d.status,
        description: d.description,
        merchantName: d.merchantName,
        categoryId: d.type === "adjustment" ? null : d.categoryId,
        // Any category the user touches or confirms becomes a manual choice.
        categorySource: d.type === "adjustment" || !d.categoryId ? null : categoryChanged || fd.get("confirmCategory") ? "manual" : tx.categorySource,
        ruleId: categoryChanged ? null : tx.ruleId,
        notes: d.notes,
        tags: parseTags(d.tags),
        updatedAt: new Date(),
      })
      .where(and(eq(transactions.id, tx.id), eq(transactions.userId, user.id)));
  }
  revalidateAll();
  back(path, { notice: m.flash.saved });
}

export async function acceptSuggestion(fd: FormData) {
  const user = await requireUser();
  const { m } = await getI18n();
  const id = String(fd.get("id") ?? "");
  const returnTo = safeReturnTo(fd.get("returnTo"), `/transactions/${id}`);
  await getDb()
    .update(transactions)
    .set({ categorySource: "manual", updatedAt: new Date() })
    .where(and(eq(transactions.id, id), eq(transactions.userId, user.id)));
  revalidateAll();
  back(returnTo, { notice: m.flash.categoryConfirmed });
}

export async function deleteTransaction(fd: FormData) {
  const user = await requireUser();
  const { m } = await getI18n();
  const id = String(fd.get("id") ?? "");
  const db = getDb();
  const [tx] = await db
    .select()
    .from(transactions)
    .where(and(eq(transactions.id, id), eq(transactions.userId, user.id)))
    .limit(1);
  if (!tx) back("/transactions", { error: m.flash.transactionNotFound });
  if (tx.transferGroupId) {
    await db
      .delete(transactions)
      .where(and(eq(transactions.userId, user.id), eq(transactions.transferGroupId, tx.transferGroupId)));
  } else {
    await db.delete(transactions).where(and(eq(transactions.id, tx.id), eq(transactions.userId, user.id)));
  }
  revalidateAll();
  back("/transactions", { notice: tx.transferGroupId ? m.flash.transferDeleted : m.flash.transactionDeleted });
}

/** Links two existing opposite movements on different accounts as one transfer. */
export async function linkAsTransfer(fd: FormData) {
  const user = await requireUser();
  const { m } = await getI18n();
  const id = String(fd.get("id") ?? "");
  const otherId = String(fd.get("otherId") ?? "");
  const path = `/transactions/${id}`;
  const db = getDb();
  const legs = await db
    .select()
    .from(transactions)
    .where(and(eq(transactions.userId, user.id), inArray(transactions.id, [id, otherId])));
  if (legs.length !== 2) back(path, { error: m.flash.transactionsNotFound });
  const [a, b] = legs;
  if (a.accountId === b.accountId) back(path, { error: m.flash.transferTwoAccounts });
  if (Math.sign(a.amountMinor) === Math.sign(b.amountMinor)) back(path, { error: m.flash.transferOpposite });
  if (a.currency === b.currency && a.amountMinor + b.amountMinor !== 0) back(path, { error: m.flash.amountsMustMatch });
  if (a.transferGroupId || b.transferGroupId) back(path, { error: m.flash.alreadyTransfer });
  const groupId = crypto.randomUUID();
  await db
    .update(transactions)
    .set({ type: "transfer", transferGroupId: groupId, categoryId: null, categorySource: null, ruleId: null, updatedAt: new Date() })
    .where(and(eq(transactions.userId, user.id), inArray(transactions.id, [a.id, b.id])));
  revalidateAll();
  back(path, { notice: m.flash.linkedTransfer });
}

export async function unlinkTransfer(fd: FormData) {
  const user = await requireUser();
  const { m } = await getI18n();
  const id = String(fd.get("id") ?? "");
  const path = `/transactions/${id}`;
  const db = getDb();
  const [tx] = await db
    .select()
    .from(transactions)
    .where(and(eq(transactions.id, id), eq(transactions.userId, user.id)))
    .limit(1);
  if (!tx?.transferGroupId) back(path, { error: m.flash.notTransfer });
  await db
    .update(transactions)
    .set({
      type: sql`case when ${transactions.amountMinor} < 0 then 'expense' else 'income' end`,
      transferGroupId: null,
      updatedAt: new Date(),
    })
    .where(and(eq(transactions.userId, user.id), eq(transactions.transferGroupId, tx.transferGroupId)));
  revalidateAll();
  back(path, { notice: m.flash.unlinkedTransfer });
}

/** Deletes a transaction identified as a duplicate of the one being viewed. */
export async function resolveDuplicate(fd: FormData) {
  const user = await requireUser();
  const { m } = await getI18n();
  const keepId = String(fd.get("keepId") ?? "");
  const dropId = String(fd.get("dropId") ?? "");
  const db = getDb();
  const [drop] = await db
    .select()
    .from(transactions)
    .where(and(eq(transactions.id, dropId), eq(transactions.userId, user.id), ne(transactions.id, keepId), isNull(transactions.transferGroupId)))
    .limit(1);
  if (!drop) back(`/transactions/${keepId}`, { error: m.flash.duplicateNotFound });
  // Keep the bank's identity on the survivor so future imports still dedupe.
  if (drop.importHash) {
    await db.delete(transactions).where(and(eq(transactions.id, drop.id), eq(transactions.userId, user.id)));
    await db
      .update(transactions)
      .set({ importHash: drop.importHash, updatedAt: new Date() })
      .where(and(eq(transactions.id, keepId), eq(transactions.userId, user.id), isNull(transactions.importHash)));
  } else {
    await db.delete(transactions).where(and(eq(transactions.id, drop.id), eq(transactions.userId, user.id)));
  }
  revalidateAll();
  back(`/transactions/${keepId}`, { notice: m.flash.duplicateRemoved });
}
