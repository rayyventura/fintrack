import "server-only";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getDb } from "../db";
import { CADENCES, budgets, categories, financialAccounts, recurringSchedules, transactions, userSettings, type Cadence } from "../db/schema";
import { listAccountsWithBalances, listCategories, listSchedules, listTransactions, type CategoryRow, type TxFilters } from "../queries";
import { monthOverview } from "../analytics";
import { categorise, loadCategoriseContext } from "../services/categorise";
import { postDueSchedules } from "../services/recurring";
import { normalizeText } from "@/domain/matching";
import { isValidIsoDate, monthKey, todayIn } from "@/domain/dates";
import { parseAmountToMinor, minorToDecimal } from "@/domain/money";
import { nextOccurrence } from "@/domain/recurring";

/** Thrown for problems the model should read and fix (bad input, unknown names). */
export class ToolError extends Error {}

type Args = Record<string, unknown>;

interface Ctx {
  userId: string;
  today: string;
  currency: string;
}

export interface ToolDef {
  name: string;
  title: string;
  description: string;
  inputSchema: { type: "object"; properties: Record<string, unknown>; required?: string[]; additionalProperties?: boolean };
  annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean; idempotentHint?: boolean; openWorldHint?: boolean };
  run: (ctx: Ctx, args: Args) => Promise<unknown>;
}

// ---------- Helpers ----------

function str(args: Args, key: string, max = 300): string | undefined {
  const v = args[key];
  if (v === undefined || v === null || v === "") return undefined;
  if (typeof v !== "string" && typeof v !== "number") throw new ToolError(`${key} must be a string`);
  return String(v).trim().slice(0, max) || undefined;
}

function requireStr(args: Args, key: string, max = 300): string {
  const v = str(args, key, max);
  if (!v) throw new ToolError(`${key} is required`);
  return v;
}

/** Amount in major units (euros). Accepts 12.5, "12,50", "€12.50". Always returned positive, in cents. */
function amountArg(args: Args, key = "amount"): number {
  const v = args[key];
  const minor = typeof v === "number" ? Math.round(v * 100) : typeof v === "string" ? parseAmountToMinor(v) : null;
  if (minor === null || !Number.isFinite(minor) || minor === 0) throw new ToolError(`${key} must be a non-zero number, e.g. 12.50`);
  return Math.abs(minor);
}

function dateArg(args: Args, key: string, ctx: Ctx): string {
  const v = str(args, key, 10);
  if (!v) return ctx.today;
  if (!isValidIsoDate(v)) throw new ToolError(`${key} must be a date like ${ctx.today}`);
  return v;
}

async function resolveAccount(ctx: Ctx, ref: string | undefined) {
  const accounts = (await listAccountsWithBalances(ctx.userId)).filter((a) => !a.isArchived);
  if (!accounts.length) throw new ToolError("The user has no accounts yet. Ask them to add one in fintrack first.");
  if (!ref) return accounts.find((a) => a.type === "checking") ?? accounts[0];
  const n = normalizeText(ref);
  const hit =
    accounts.find((a) => a.id === ref) ??
    accounts.find((a) => normalizeText(a.name) === n) ??
    accounts.find((a) => normalizeText(a.name).includes(n) || n.includes(normalizeText(a.name)));
  if (!hit) throw new ToolError(`No account matches "${ref}". Accounts: ${accounts.map((a) => a.name).join(", ")}`);
  return hit;
}

function categoryLabel(c: CategoryRow, cats: CategoryRow[]): string {
  const parent = c.parentId ? cats.find((p) => p.id === c.parentId) : null;
  return parent ? `${parent.name} > ${c.name}` : c.name;
}

async function resolveCategory(ctx: Ctx, ref: string | undefined, cats?: CategoryRow[]) {
  if (!ref) return null;
  const all = cats ?? (await listCategories(ctx.userId));
  const n = normalizeText(ref.replace(/\s*[›>/]\s*/g, " > "));
  const hit =
    all.find((c) => c.id === ref) ??
    all.find((c) => normalizeText(categoryLabel(c, all)) === n) ??
    all.find((c) => normalizeText(c.name) === n) ??
    all.find((c) => normalizeText(c.name) === n.split(" > ").pop());
  if (!hit) throw new ToolError(`No category matches "${ref}". Call list_categories to see the exact names.`);
  return hit;
}

/** Which category kinds fit a transaction type: refunds go back into expense categories. */
function kindsFor(type: "expense" | "income" | "refund"): string[] {
  return type === "income" ? ["income", "both"] : ["expense", "both"];
}

/** Category labels ('Parent > Child') that fit a transaction type, for hints and errors. */
function categoryOptions(cats: CategoryRow[], type: "expense" | "income" | "refund"): string[] {
  const kinds = kindsFor(type);
  return cats.filter((c) => kinds.includes(c.kind)).map((c) => categoryLabel(c, cats));
}

function revalidate() {
  for (const p of ["/", "/transactions", "/accounts", "/budgets", "/reports", "/recurring"]) revalidatePath(p);
}

function txView(t: typeof transactions.$inferSelect, extra: { account?: string; category?: string | null } = {}) {
  return {
    id: t.id,
    date: t.occurredOn,
    type: t.type,
    amount: minorToDecimal(t.amountMinor),
    currency: t.currency,
    description: t.description,
    merchant: t.merchantName,
    account: extra.account,
    category: extra.category ?? null,
    category_source: t.categorySource,
    status: t.status,
  };
}

// ---------- Tools ----------

export const TOOLS: ToolDef[] = [
  {
    name: "get_overview",
    title: "Overview",
    description:
      "Start here. Returns today's date, the reporting currency, every account with its balance, and this month's income, spending and net. Use it before adding transactions so you know the account names.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
    async run(ctx) {
      const month = monthKey(ctx.today);
      const [accounts, overview] = await Promise.all([listAccountsWithBalances(ctx.userId), monthOverview(ctx.userId, month, ctx.currency)]);
      return {
        today: ctx.today,
        currency: ctx.currency,
        accounts: accounts.map((a) => ({ id: a.id, name: a.name, type: a.type, currency: a.currency, balance: minorToDecimal(a.balance) })),
        this_month: {
          month,
          income: minorToDecimal(overview.summary.income),
          spending: minorToDecimal(overview.summary.spending),
          net: minorToDecimal(overview.summary.net),
        },
      };
    },
  },
  {
    name: "list_categories",
    title: "List categories",
    description:
      "Lists the user's categories (with subcategories as 'Parent > Child') and whether each is for expenses, income or both. Pick the best match from this list when adding a transaction.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
    async run(ctx) {
      const cats = await listCategories(ctx.userId);
      return { categories: cats.map((c) => ({ id: c.id, name: categoryLabel(c, cats), kind: c.kind })) };
    },
  },
  {
    name: "add_transaction",
    title: "Add a transaction",
    description:
      "Records an expense, income or refund. Amount is a positive number in the account's currency (the type decides the sign). " +
      "Always set `category` yourself: infer it from the merchant and the context of the user's message (e.g. 'Uber' or 'gasolina' → transport, " +
      "'jantar' or 'almoço fora' → restaurants, 'Continente' or 'Pingo Doce' → groceries), using the most specific subcategory from the user's own list. " +
      "Only leave it empty when nothing fits; then fintrack's rules and history try, and the result tells you if it is still uncategorised. " +
      "Dates are YYYY-MM-DD; resolve words like 'yesterday' or 'ontem' using today's date from get_overview. The user may write in Portuguese or English.",
    inputSchema: {
      type: "object",
      properties: {
        type: { type: "string", enum: ["expense", "income", "refund"], description: "expense = money out; income = money in; refund = money back for an earlier expense" },
        amount: { type: "number", exclusiveMinimum: 0, description: "Positive amount, e.g. 12.5" },
        description: { type: "string", description: "What it was, e.g. 'Jantar no Zé da Mouraria'" },
        date: { type: "string", description: "YYYY-MM-DD. Defaults to today." },
        account: { type: "string", description: "Account name or id. Defaults to the main current account." },
        category: { type: "string", description: "Category name, 'Parent > Child', or id" },
        merchant: { type: "string", description: "Clean merchant name, e.g. 'Pingo Doce'" },
        notes: { type: "string" },
        pending: { type: "boolean", description: "True if not yet booked by the bank" },
      },
      required: ["type", "amount", "description"],
      additionalProperties: false,
    },
    async run(ctx, args) {
      const type = str(args, "type");
      if (type !== "expense" && type !== "income" && type !== "refund") throw new ToolError("type must be expense, income or refund");
      const abs = amountArg(args);
      const description = requireStr(args, "description");
      const date = dateArg(args, "date", ctx);
      const account = await resolveAccount(ctx, str(args, "account", 120));
      const cats = await listCategories(ctx.userId);
      const cat = await resolveCategory(ctx, str(args, "category", 120), cats);
      if (cat && !kindsFor(type).includes(cat.kind)) {
        throw new ToolError(
          `"${categoryLabel(cat, cats)}" is a ${cat.kind} category and can't be used for a ${type}. Pick one of: ${categoryOptions(cats, type).join(", ")}`,
        );
      }
      const c = categorise(await loadCategoriseContext(ctx.userId), {
        description,
        merchantName: str(args, "merchant", 120) ?? null,
        categoryId: cat?.id ?? null,
      });
      const pending = args.pending === true;
      const [row] = await getDb()
        .insert(transactions)
        .values({
          userId: ctx.userId,
          accountId: account.id,
          type,
          amountMinor: type === "expense" ? -abs : abs,
          currency: account.currency,
          occurredOn: date,
          bookedOn: pending ? null : date,
          status: pending ? "pending" : "booked",
          description,
          merchantName: c.merchantName,
          categoryId: c.categoryId,
          categorySource: c.categorySource,
          ruleId: c.ruleId,
          notes: str(args, "notes", 2000) ?? null,
        })
        .returning();
      revalidate();
      const catRow = cats.find((x) => x.id === row.categoryId);
      const created = txView(row, { account: account.name, category: catRow ? categoryLabel(catRow, cats) : null });
      if (catRow) return { created };
      // Still uncategorised: hand the model the options so it can fix it in one call.
      return {
        created,
        needs_category: true,
        hint: "Saved without a category. Pick the best fit from category_options based on the user's message and call set_category with this transaction id.",
        category_options: categoryOptions(cats, type),
      };
    },
  },
  {
    name: "add_transfer",
    title: "Move money between accounts",
    description: "Records a transfer between two of the user's own accounts. Transfers never count as income or spending.",
    inputSchema: {
      type: "object",
      properties: {
        from_account: { type: "string" },
        to_account: { type: "string" },
        amount: { type: "number", exclusiveMinimum: 0, description: "Amount leaving from_account" },
        amount_received: { type: "number", exclusiveMinimum: 0, description: "Only when the two accounts use different currencies" },
        date: { type: "string", description: "YYYY-MM-DD. Defaults to today." },
        description: { type: "string" },
      },
      required: ["from_account", "to_account", "amount"],
      additionalProperties: false,
    },
    async run(ctx, args) {
      const from = await resolveAccount(ctx, requireStr(args, "from_account", 120));
      const to = await resolveAccount(ctx, requireStr(args, "to_account", 120));
      if (from.id === to.id) throw new ToolError("from_account and to_account must be different");
      const out = amountArg(args);
      const inAbs = from.currency === to.currency ? out : args.amount_received !== undefined ? amountArg(args, "amount_received") : 0;
      if (!inAbs) throw new ToolError(`The accounts use different currencies; also pass amount_received in ${to.currency}`);
      const date = dateArg(args, "date", ctx);
      const description = str(args, "description") ?? `${from.name} → ${to.name}`;
      const groupId = crypto.randomUUID();
      const common = { userId: ctx.userId, type: "transfer" as const, occurredOn: date, bookedOn: date, status: "booked" as const, description, transferGroupId: groupId };
      await getDb()
        .insert(transactions)
        .values([
          { ...common, accountId: from.id, amountMinor: -out, currency: from.currency, merchantName: to.name },
          { ...common, accountId: to.id, amountMinor: inAbs, currency: to.currency, merchantName: from.name },
        ]);
      revalidate();
      return { created: { from: from.name, to: to.name, amount: minorToDecimal(out), currency: from.currency, date } };
    },
  },
  {
    name: "list_transactions",
    title: "Find transactions",
    description: "Searches the user's transactions, newest first. Use it to answer questions or to find a transaction id before changing it.",
    inputSchema: {
      type: "object",
      properties: {
        search: { type: "string", description: "Text in merchant, description or notes" },
        from: { type: "string", description: "YYYY-MM-DD, inclusive" },
        to: { type: "string", description: "YYYY-MM-DD, inclusive" },
        account: { type: "string" },
        category: { type: "string", description: "Category name, or 'none' for uncategorised" },
        type: { type: "string", enum: ["expense", "income", "transfer", "refund", "adjustment"] },
        limit: { type: "integer", minimum: 1, maximum: 100, description: "Default 25" },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
    async run(ctx, args) {
      const f: TxFilters = {};
      const q = str(args, "search", 100);
      if (q) f.q = q;
      const from = str(args, "from", 10);
      if (from && isValidIsoDate(from)) f.from = from;
      const to = str(args, "to", 10);
      if (to && isValidIsoDate(to)) f.to = to;
      const acc = str(args, "account", 120);
      if (acc) f.accountId = (await resolveAccount(ctx, acc)).id;
      const catRef = str(args, "category", 120);
      const cats = await listCategories(ctx.userId, true);
      if (catRef) f.categoryId = normalizeText(catRef) === "none" ? "none" : (await resolveCategory(ctx, catRef, cats))!.id;
      const type = str(args, "type", 20);
      if (type) f.type = type;
      const limit = Math.min(100, Math.max(1, Number(args.limit) || 25));
      const list = await listTransactions(ctx.userId, f, 1, limit);
      return {
        total_matching: list.total,
        transactions: list.rows.map((r) => {
          const cat = cats.find((c) => c.id === r.tx.categoryId);
          return txView(r.tx, { account: r.accountName, category: cat ? categoryLabel(cat, cats) : null });
        }),
      };
    },
  },
  {
    name: "set_category",
    title: "Change a transaction's category",
    description: "Sets the category of one transaction (by id from list_transactions). This counts as the user's own choice and teaches future suggestions.",
    inputSchema: {
      type: "object",
      properties: { transaction_id: { type: "string" }, category: { type: "string", description: "Category name, 'Parent > Child', or id" } },
      required: ["transaction_id", "category"],
      additionalProperties: false,
    },
    annotations: { idempotentHint: true },
    async run(ctx, args) {
      const id = requireStr(args, "transaction_id", 40);
      const cat = await resolveCategory(ctx, requireStr(args, "category", 120));
      const [row] = await getDb()
        .update(transactions)
        .set({ categoryId: cat!.id, categorySource: "manual", ruleId: null, updatedAt: new Date() })
        .where(and(eq(transactions.id, id), eq(transactions.userId, ctx.userId), inArray(transactions.type, ["expense", "income", "refund"])))
        .returning();
      if (!row) throw new ToolError("Transaction not found, or it is a transfer/adjustment (those have no category)");
      revalidate();
      return { updated: { id: row.id, category: cat!.name } };
    },
  },
  {
    name: "delete_transaction",
    title: "Delete a transaction",
    description: "Permanently deletes one transaction (both sides if it is a transfer). Only do this when the user clearly asks.",
    inputSchema: { type: "object", properties: { transaction_id: { type: "string" } }, required: ["transaction_id"], additionalProperties: false },
    annotations: { destructiveHint: true },
    async run(ctx, args) {
      const id = requireStr(args, "transaction_id", 40);
      const db = getDb();
      const [tx] = await db.select().from(transactions).where(and(eq(transactions.id, id), eq(transactions.userId, ctx.userId))).limit(1);
      if (!tx) throw new ToolError("Transaction not found");
      if (tx.transferGroupId) {
        await db.delete(transactions).where(and(eq(transactions.userId, ctx.userId), eq(transactions.transferGroupId, tx.transferGroupId)));
      } else {
        await db.delete(transactions).where(and(eq(transactions.id, tx.id), eq(transactions.userId, ctx.userId)));
      }
      revalidate();
      return { deleted: { id: tx.id, description: tx.description, amount: minorToDecimal(tx.amountMinor), date: tx.occurredOn } };
    },
  },
  {
    name: "add_recurring",
    title: "Add recurring income or outgoing",
    description:
      "Sets up something that repeats: a salary (income) or rent, bills and subscriptions (expense). " +
      "With auto_post (default true) fintrack records the transaction itself on each due date, in the given account and category.",
    inputSchema: {
      type: "object",
      properties: {
        kind: { type: "string", enum: ["income", "expense"] },
        name: { type: "string", description: "e.g. 'Salário', 'Renda', 'Netflix'" },
        amount: { type: "number", exclusiveMinimum: 0 },
        cadence: { type: "string", enum: [...CADENCES] },
        next_date: { type: "string", description: "YYYY-MM-DD of the next occurrence" },
        account: { type: "string", description: "Needed for auto_post. Defaults to the main current account." },
        category: { type: "string", description: "Infer it from the name, e.g. 'Netflix' → subscriptions, 'Salário' → salary" },
        auto_post: { type: "boolean", description: "Default true" },
      },
      required: ["kind", "name", "amount", "cadence", "next_date"],
      additionalProperties: false,
    },
    async run(ctx, args) {
      const kind = str(args, "kind");
      if (kind !== "income" && kind !== "expense") throw new ToolError("kind must be income or expense");
      const cadence = str(args, "cadence") as Cadence | undefined;
      if (!cadence || !(CADENCES as readonly string[]).includes(cadence)) throw new ToolError(`cadence must be one of ${CADENCES.join(", ")}`);
      const name = requireStr(args, "name", 80);
      const abs = amountArg(args);
      const nextDue = dateArg(args, "next_date", ctx);
      const account = await resolveAccount(ctx, str(args, "account", 120));
      const cats = await listCategories(ctx.userId);
      const cat = await resolveCategory(ctx, str(args, "category", 120), cats);
      if (cat && !kindsFor(kind).includes(cat.kind)) {
        throw new ToolError(`"${categoryLabel(cat, cats)}" is a ${cat.kind} category. Pick one of: ${categoryOptions(cats, kind).join(", ")}`);
      }
      const autoPost = args.auto_post !== false;
      const [row] = await getDb()
        .insert(recurringSchedules)
        .values({
          userId: ctx.userId,
          name,
          accountId: account.id,
          categoryId: cat?.id ?? null,
          amountMinor: kind === "expense" ? -abs : abs,
          currency: account.currency,
          cadence,
          nextDueOn: nextDue,
          autoPost,
        })
        .returning();
      const posted = autoPost ? await postDueSchedules(ctx.userId, ctx.today) : 0;
      revalidate();
      return {
        created: { id: row.id, name, kind, amount: minorToDecimal(abs), cadence, next_date: nextDue, account: account.name, category: cat?.name ?? null, auto_post: autoPost },
        transactions_posted_now: posted,
      };
    },
  },
  {
    name: "create_category",
    title: "Create a category",
    description:
      "Creates a category (optionally under a parent, shown as 'Parent > Child'). Use it when nothing in the user's list fits, " +
      "or when the user asks for a new one. If a category with the same name and parent already exists, it is returned instead of duplicated.",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string", description: "e.g. 'Família', 'Personal interests'" },
        kind: { type: "string", enum: ["expense", "income", "both"], description: "Default expense" },
        parent: { type: "string", description: "Optional parent category name or id" },
      },
      required: ["name"],
      additionalProperties: false,
    },
    annotations: { idempotentHint: true },
    async run(ctx, args) {
      const name = requireStr(args, "name", 60);
      const kindArg = str(args, "kind") ?? "expense";
      if (kindArg !== "expense" && kindArg !== "income" && kindArg !== "both") throw new ToolError("kind must be expense, income or both");
      const cats = await listCategories(ctx.userId);
      const parentRef = str(args, "parent", 120);
      const parent = parentRef ? await resolveCategory(ctx, parentRef, cats) : null;
      if (parent?.parentId) throw new ToolError("Categories go two levels deep at most; pick a top-level parent.");
      const existing = cats.find((c) => normalizeText(c.name) === normalizeText(name) && (c.parentId ?? null) === (parent?.id ?? null));
      if (existing) return { existing: { id: existing.id, name: categoryLabel(existing, cats), kind: existing.kind } };
      const [row] = await getDb()
        .insert(categories)
        .values({ userId: ctx.userId, name, kind: parent?.kind ?? kindArg, parentId: parent?.id ?? null })
        .returning();
      revalidatePath("/categories");
      revalidate();
      return { created: { id: row.id, name: parent ? `${parent.name} > ${row.name}` : row.name, kind: row.kind } };
    },
  },
  {
    name: "set_budget",
    title: "Set a monthly budget",
    description:
      "Sets the monthly spending limit for one expense category. If the category already has an active budget, its amount is updated instead of adding a second one. " +
      "The user gets an alert at alert_pct (default 80%).",
    inputSchema: {
      type: "object",
      properties: {
        category: { type: "string", description: "Category name, 'Parent > Child', or id" },
        amount: { type: "number", exclusiveMinimum: 0, description: "Monthly limit, e.g. 250" },
        alert_pct: { type: "integer", minimum: 1, maximum: 100, description: "Default 80" },
        start_month: { type: "string", description: "YYYY-MM. Defaults to this month." },
      },
      required: ["category", "amount"],
      additionalProperties: false,
    },
    annotations: { idempotentHint: true },
    async run(ctx, args) {
      const cats = await listCategories(ctx.userId);
      const cat = (await resolveCategory(ctx, requireStr(args, "category", 120), cats))!;
      if (cat.kind === "income") throw new ToolError(`"${categoryLabel(cat, cats)}" is an income category; budgets are for spending.`);
      const abs = amountArg(args);
      const pctRaw = args.alert_pct === undefined ? 80 : Number(args.alert_pct);
      if (!Number.isInteger(pctRaw) || pctRaw < 1 || pctRaw > 100) throw new ToolError("alert_pct must be a whole number from 1 to 100");
      const sm = str(args, "start_month", 7);
      if (sm && !/^\d{4}-(0[1-9]|1[0-2])$/.test(sm)) throw new ToolError("start_month must look like 2026-12");
      const startsOn = `${sm ?? monthKey(ctx.today)}-01`;
      const db = getDb();
      const [active] = await db
        .select()
        .from(budgets)
        .where(and(eq(budgets.userId, ctx.userId), eq(budgets.categoryId, cat.id), isNull(budgets.endsOn)))
        .limit(1);
      const label = categoryLabel(cat, cats);
      if (active) {
        await db
          .update(budgets)
          .set({ amountMinor: abs, alertThresholdPct: pctRaw })
          .where(and(eq(budgets.id, active.id), eq(budgets.userId, ctx.userId)));
      } else {
        await db.insert(budgets).values({ userId: ctx.userId, categoryId: cat.id, amountMinor: abs, alertThresholdPct: pctRaw, startsOn });
      }
      revalidate();
      return {
        [active ? "updated" : "created"]: { category: label, monthly_limit: minorToDecimal(abs), alert_pct: pctRaw, starts: active?.startsOn ?? startsOn },
      };
    },
  },
  {
    name: "list_recurring",
    title: "List recurring income and outgoings",
    description: "Lists the user's recurring income and outgoings with their next due date.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
    async run(ctx) {
      const rows = await listSchedules(ctx.userId);
      const accounts = await getDb().select({ id: financialAccounts.id, name: financialAccounts.name }).from(financialAccounts).where(eq(financialAccounts.userId, ctx.userId));
      return {
        recurring: rows.map(({ schedule: s, categoryName }) => {
          let due = s.nextDueOn;
          while (due < ctx.today) due = nextOccurrence(due, s.cadence);
          return {
            id: s.id,
            name: s.name,
            kind: s.amountMinor < 0 ? "expense" : "income",
            amount: minorToDecimal(Math.abs(s.amountMinor)),
            currency: s.currency,
            cadence: s.cadence,
            next_date: due,
            account: accounts.find((a) => a.id === s.accountId)?.name ?? null,
            category: categoryName,
            auto_post: s.autoPost,
            active: s.isActive,
          };
        }),
      };
    },
  },
  {
    name: "month_summary",
    title: "Monthly summary",
    description: "Income, spending, net and spending by category for one month (YYYY-MM, default this month). Transfers are excluded.",
    inputSchema: { type: "object", properties: { month: { type: "string", description: "YYYY-MM" } }, additionalProperties: false },
    annotations: { readOnlyHint: true },
    async run(ctx, args) {
      const m = str(args, "month", 7);
      const month = m && /^\d{4}-(0[1-9]|1[0-2])$/.test(m) ? m : monthKey(ctx.today);
      const o = await monthOverview(ctx.userId, month, ctx.currency);
      return {
        month,
        currency: ctx.currency,
        income: minorToDecimal(o.summary.income),
        spending: minorToDecimal(o.summary.spending),
        net: minorToDecimal(o.summary.net),
        by_category: o.byCategory.map((r) => ({ category: r.category?.name ?? "Uncategorised", amount: minorToDecimal(r.amount) })),
        budgets: o.budgets.map((b) => ({ category: b.categoryName, limit: minorToDecimal(b.progress.limit), spent: minorToDecimal(b.progress.spent), state: b.progress.state })),
      };
    },
  },
];

/** Loads the per-user context every tool call needs. */
export async function toolContext(userId: string): Promise<Ctx> {
  const [s] = await getDb().select().from(userSettings).where(eq(userSettings.userId, userId)).limit(1);
  const timezone = s?.timezone ?? "Europe/Lisbon";
  return { userId, today: todayIn(timezone), currency: s?.currency ?? "EUR" };
}

/**
 * The tool list for one user, with their own category names written into the
 * `category` field descriptions, so the model can categorise straight from the
 * conversation without a separate list_categories call.
 */
export async function toolsFor(userId: string): Promise<ToolDef[]> {
  const cats = await listCategories(userId);
  if (!cats.length) return TOOLS;
  const label = (kinds: string[]) => cats.filter((c) => kinds.includes(c.kind)).map((c) => categoryLabel(c, cats)).join("; ");
  const expense = label(["expense", "both"]);
  const income = label(["income", "both"]);
  const withCategories = (t: ToolDef): ToolDef => {
    const props = t.inputSchema.properties;
    if (!props.category || (t.name !== "add_transaction" && t.name !== "add_recurring")) return t;
    const base = (props.category as { description?: string }).description ?? "Category name, 'Parent > Child', or id";
    return {
      ...t,
      inputSchema: {
        ...t.inputSchema,
        properties: {
          ...props,
          category: { type: "string", description: `${base}. Expense categories: ${expense}. Income categories: ${income}.` },
        },
      },
    };
  };
  return TOOLS.map(withCategories);
}
