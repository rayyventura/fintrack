import "server-only";
import { and, asc, count, desc, eq, gte, ilike, inArray, lt, or, sql, type SQL } from "drizzle-orm";
import { getDb } from "./db";
import {
  budgets,
  categories,
  categorisationRules,
  financialAccounts,
  goalContributions,
  merchantAliases,
  recurringDismissals,
  recurringSchedules,
  savingsGoals,
  transactions,
} from "./db/schema";

export async function listAccountsWithBalances(userId: string, includeArchived = false) {
  const db = getDb();
  const rows = await db
    .select({
      account: financialAccounts,
      booked: sql<string>`coalesce(sum(${transactions.amountMinor}) filter (where ${transactions.status} = 'booked'), 0)`,
      pending: sql<string>`coalesce(sum(${transactions.amountMinor}) filter (where ${transactions.status} = 'pending'), 0)`,
      txCount: sql<string>`count(${transactions.id})`,
    })
    .from(financialAccounts)
    .leftJoin(transactions, eq(transactions.accountId, financialAccounts.id))
    .where(
      and(eq(financialAccounts.userId, userId), includeArchived ? undefined : eq(financialAccounts.isArchived, false)),
    )
    .groupBy(financialAccounts.id)
    .orderBy(asc(financialAccounts.isArchived), asc(financialAccounts.createdAt));
  return rows.map((r) => {
    const booked = r.account.openingBalanceMinor + Number(r.booked);
    const pending = Number(r.pending);
    return { ...r.account, balance: booked, pending, available: booked + pending, txCount: Number(r.txCount) };
  });
}
export type AccountWithBalance = Awaited<ReturnType<typeof listAccountsWithBalances>>[number];

export async function getAccount(userId: string, id: string) {
  const [a] = await getDb()
    .select()
    .from(financialAccounts)
    .where(and(eq(financialAccounts.id, id), eq(financialAccounts.userId, userId)))
    .limit(1);
  return a ?? null;
}

export async function listCategories(userId: string, includeArchived = false) {
  return getDb()
    .select()
    .from(categories)
    .where(and(eq(categories.userId, userId), includeArchived ? undefined : eq(categories.isArchived, false)))
    .orderBy(asc(categories.kind), asc(categories.name));
}
export type CategoryRow = Awaited<ReturnType<typeof listCategories>>[number];

export interface TxFilters {
  q?: string;
  accountId?: string;
  categoryId?: string; // "none" = uncategorised
  type?: string;
  status?: string;
  from?: string;
  to?: string;
}

function txWhere(userId: string, f: TxFilters): SQL | undefined {
  const conds: (SQL | undefined)[] = [eq(transactions.userId, userId)];
  if (f.q) {
    const like = `%${f.q.replace(/[%_\\]/g, (m) => `\\${m}`)}%`;
    conds.push(or(ilike(transactions.description, like), ilike(transactions.merchantName, like), ilike(transactions.notes, like)));
  }
  if (f.accountId) conds.push(eq(transactions.accountId, f.accountId));
  if (f.categoryId === "none") conds.push(sql`${transactions.categoryId} is null and ${transactions.type} in ('expense','income','refund')`);
  else if (f.categoryId) conds.push(eq(transactions.categoryId, f.categoryId));
  if (f.type) conds.push(eq(transactions.type, f.type as never));
  if (f.status) conds.push(eq(transactions.status, f.status as never));
  if (f.from) conds.push(gte(transactions.occurredOn, f.from));
  if (f.to) conds.push(sql`${transactions.occurredOn} <= ${f.to}`);
  return and(...conds);
}

export async function listTransactions(userId: string, f: TxFilters, page = 1, pageSize = 50) {
  const db = getDb();
  const where = txWhere(userId, f);
  const [rows, [{ total }]] = await Promise.all([
    db
      .select({
        tx: transactions,
        accountName: financialAccounts.name,
        categoryName: categories.name,
        categoryColor: categories.color,
      })
      .from(transactions)
      .innerJoin(financialAccounts, eq(financialAccounts.id, transactions.accountId))
      .leftJoin(categories, eq(categories.id, transactions.categoryId))
      .where(where)
      .orderBy(desc(transactions.occurredOn), desc(transactions.createdAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    db.select({ total: count() }).from(transactions).where(where),
  ]);
  return { rows, total: Number(total), page, pageSize };
}
export type TxListRow = Awaited<ReturnType<typeof listTransactions>>["rows"][number];

export async function getTransaction(userId: string, id: string) {
  const [t] = await getDb()
    .select()
    .from(transactions)
    .where(and(eq(transactions.id, id), eq(transactions.userId, userId)))
    .limit(1);
  return t ?? null;
}

export async function getTransferLegs(userId: string, groupId: string) {
  return getDb()
    .select()
    .from(transactions)
    .where(and(eq(transactions.userId, userId), eq(transactions.transferGroupId, groupId)));
}

/** Lightweight rows for analytics within [start, end). */
export async function ledgerBetween(userId: string, start: string, end: string) {
  return getDb()
    .select({
      id: transactions.id,
      type: transactions.type,
      status: transactions.status,
      amountMinor: transactions.amountMinor,
      currency: transactions.currency,
      categoryId: transactions.categoryId,
      merchantName: transactions.merchantName,
      description: transactions.description,
      occurredOn: transactions.occurredOn,
      accountId: transactions.accountId,
    })
    .from(transactions)
    .where(and(eq(transactions.userId, userId), gte(transactions.occurredOn, start), lt(transactions.occurredOn, end)));
}

export async function recentTransactions(userId: string, limit = 8) {
  return (await listTransactions(userId, {}, 1, limit)).rows;
}

export async function listRules(userId: string) {
  return getDb()
    .select({ rule: categorisationRules, categoryName: categories.name })
    .from(categorisationRules)
    .innerJoin(categories, eq(categories.id, categorisationRules.categoryId))
    .where(eq(categorisationRules.userId, userId))
    .orderBy(asc(categorisationRules.priority), asc(categorisationRules.createdAt));
}

export async function listAliases(userId: string) {
  return getDb()
    .select()
    .from(merchantAliases)
    .where(eq(merchantAliases.userId, userId))
    .orderBy(asc(merchantAliases.merchantName));
}

export async function listBudgets(userId: string) {
  return getDb()
    .select({ budget: budgets, categoryName: categories.name, categoryColor: categories.color })
    .from(budgets)
    .innerJoin(categories, eq(categories.id, budgets.categoryId))
    .where(eq(budgets.userId, userId))
    .orderBy(asc(categories.name));
}

export async function listGoals(userId: string) {
  const db = getDb();
  const goals = await db
    .select()
    .from(savingsGoals)
    .where(eq(savingsGoals.userId, userId))
    .orderBy(asc(savingsGoals.status), asc(savingsGoals.createdAt));
  const ids = goals.map((g) => g.id);
  const contribs = ids.length
    ? await db
        .select()
        .from(goalContributions)
        .where(and(eq(goalContributions.userId, userId), inArray(goalContributions.goalId, ids)))
        .orderBy(desc(goalContributions.contributedOn))
    : [];
  return goals.map((g) => ({ ...g, contributions: contribs.filter((c) => c.goalId === g.id) }));
}

export async function listSchedules(userId: string) {
  return getDb()
    .select({ schedule: recurringSchedules, categoryName: categories.name })
    .from(recurringSchedules)
    .leftJoin(categories, eq(categories.id, recurringSchedules.categoryId))
    .where(eq(recurringSchedules.userId, userId))
    .orderBy(asc(recurringSchedules.nextDueOn));
}

export async function listDismissedRecurring(userId: string) {
  const rows = await getDb()
    .select({ key: recurringDismissals.merchantKey })
    .from(recurringDismissals)
    .where(eq(recurringDismissals.userId, userId));
  return new Set(rows.map((r) => r.key));
}

/** What the person has already set up, for the getting-started guide on Home. */
export async function guideProgress(userId: string) {
  const res = await getDb().execute(sql`
    select
      exists(select 1 from financial_accounts where user_id = ${userId}) as account,
      exists(select 1 from transactions where user_id = ${userId}) as transaction,
      exists(select 1 from transactions where user_id = ${userId} and is_manual = false) as import,
      exists(select 1 from budgets where user_id = ${userId}) as budget,
      exists(select 1 from categorisation_rules where user_id = ${userId}) as rule,
      exists(select 1 from oauth_tokens where user_id = ${userId}) as claude
  `);
  const row = (res.rows[0] ?? {}) as Record<string, unknown>;
  const flag = (k: string) => row[k] === true || row[k] === "t";
  return {
    account: flag("account"),
    transaction: flag("transaction"),
    import: flag("import"),
    budget: flag("budget"),
    rule: flag("rule"),
    claude: flag("claude"),
  };
}
export type GuideProgress = Awaited<ReturnType<typeof guideProgress>>;
