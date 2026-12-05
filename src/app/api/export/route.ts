import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { auth } from "@/auth";
import { getDb } from "@/server/db";
import {
  budgets,
  categories,
  categorisationRules,
  financialAccounts,
  goalContributions,
  merchantAliases,
  recurringSchedules,
  savingsGoals,
  transactions,
  userSettings,
} from "@/server/db/schema";
import { toCsv } from "@/domain/csv";
import { minorToDecimal } from "@/domain/money";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  const format = new URL(req.url).searchParams.get("format") === "json" ? "json" : "csv";
  const db = getDb();
  const stamp = new Date().toISOString().slice(0, 10);

  const [accs, cats, txs] = await Promise.all([
    db.select().from(financialAccounts).where(eq(financialAccounts.userId, userId)),
    db.select().from(categories).where(eq(categories.userId, userId)),
    db.select().from(transactions).where(eq(transactions.userId, userId)).orderBy(asc(transactions.occurredOn)),
  ]);

  if (format === "csv") {
    const accName = new Map(accs.map((a) => [a.id, a.name]));
    const catName = new Map(cats.map((c) => [c.id, c.name]));
    const csv = toCsv(
      ["date", "account", "type", "status", "amount", "currency", "description", "merchant", "category", "tags", "notes", "transfer_group"],
      txs.map((t) => [
        t.occurredOn,
        accName.get(t.accountId) ?? "",
        t.type,
        t.status,
        minorToDecimal(t.amountMinor),
        t.currency,
        t.description,
        t.merchantName ?? "",
        t.categoryId ? (catName.get(t.categoryId) ?? "") : "",
        t.tags.join(";"),
        t.notes ?? "",
        t.transferGroupId ?? "",
      ]),
    );
    return new NextResponse(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="transactions-${stamp}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  }

  const [settings, rules, aliases, buds, goals, contribs, schedules] = await Promise.all([
    db.select().from(userSettings).where(eq(userSettings.userId, userId)),
    db.select().from(categorisationRules).where(eq(categorisationRules.userId, userId)),
    db.select().from(merchantAliases).where(eq(merchantAliases.userId, userId)),
    db.select().from(budgets).where(eq(budgets.userId, userId)),
    db.select().from(savingsGoals).where(eq(savingsGoals.userId, userId)),
    db.select().from(goalContributions).where(eq(goalContributions.userId, userId)),
    db.select().from(recurringSchedules).where(eq(recurringSchedules.userId, userId)),
  ]);
  const body = JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      note: "Amounts are integer minor units (cents).",
      user: { email: session.user?.email, settings: settings[0] ?? null },
      accounts: accs,
      categories: cats,
      categorisationRules: rules,
      merchantAliases: aliases,
      transactions: txs,
      budgets: buds,
      savingsGoals: goals,
      goalContributions: contribs,
      recurringSchedules: schedules,
    },
    null,
    2,
  );
  return new NextResponse(body, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="finance-export-${stamp}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
