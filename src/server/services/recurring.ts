import "server-only";
import { and, eq, gte, isNotNull, isNull, lte, ne } from "drizzle-orm";
import { getDb } from "../db";
import { recurringSchedules, transactions } from "../db/schema";
import { nextOccurrence } from "@/domain/recurring";
import { findRecurringMatch } from "@/domain/bank";
import { addDays } from "@/domain/dates";

/** Safety cap: never post more than this many missed occurrences of one schedule in one go. */
const MAX_CATCH_UP = 24;

/**
 * Posts every due occurrence of the user's auto-posting recurring income and
 * outgoings as real transactions, then moves each schedule's next due date forward.
 * Idempotent: a unique index on (recurring_id, occurred_on) stops double posting,
 * and the schedule is only advanced if nobody else advanced it first.
 *
 * When the account is synced with a bank and the real payment already arrived
 * (same sign, amount within 5%, date within 5 days), that bank transaction is
 * adopted as this occurrence instead of posting a duplicate.
 */
export async function postDueSchedules(userId: string, today: string): Promise<number> {
  const db = getDb();
  const due = await db
    .select()
    .from(recurringSchedules)
    .where(
      and(
        eq(recurringSchedules.userId, userId),
        eq(recurringSchedules.isActive, true),
        eq(recurringSchedules.autoPost, true),
        isNotNull(recurringSchedules.accountId),
        lte(recurringSchedules.nextDueOn, today),
      ),
    );

  let posted = 0;
  for (const s of due) {
    const dates: string[] = [];
    let d = s.nextDueOn;
    while (d <= today && dates.length < MAX_CATCH_UP) {
      dates.push(d);
      d = nextOccurrence(d, s.cadence);
    }
    // Claim the schedule first by advancing it; if another request got here first, skip.
    const claimed = await db
      .update(recurringSchedules)
      .set({ nextDueOn: d, lastPostedOn: dates[dates.length - 1] })
      .where(and(eq(recurringSchedules.id, s.id), eq(recurringSchedules.nextDueOn, s.nextDueOn)))
      .returning({ id: recurringSchedules.id });
    if (!claimed.length) continue;

    const toPost = await adoptBankTransactions(userId, s, dates);
    if (!toPost.length) continue;
    const rows = await db
      .insert(transactions)
      .values(
        toPost.map((on) => ({
          userId,
          accountId: s.accountId!,
          type: s.amountMinor < 0 ? ("expense" as const) : ("income" as const),
          amountMinor: s.amountMinor,
          currency: s.currency,
          occurredOn: on,
          bookedOn: on,
          status: "booked" as const,
          description: s.name,
          merchantName: s.name,
          categoryId: s.categoryId,
          categorySource: s.categoryId ? ("manual" as const) : null,
          recurringId: s.id,
        })),
      )
      .onConflictDoNothing()
      .returning({ id: transactions.id });
    posted += rows.length;
  }
  return posted;
}

/** Links already-synced bank transactions to due occurrences; returns the dates that still need posting. */
async function adoptBankTransactions(userId: string, s: typeof recurringSchedules.$inferSelect, dates: string[]): Promise<string[]> {
  const db = getDb();
  const bankRows = await db
    .select({ id: transactions.id, amountMinor: transactions.amountMinor, occurredOn: transactions.occurredOn, categorySource: transactions.categorySource })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.accountId, s.accountId!),
        isNotNull(transactions.providerTransactionId),
        isNull(transactions.recurringId),
        ne(transactions.status, "cancelled"),
        gte(transactions.occurredOn, addDays(dates[0], -5)),
        lte(transactions.occurredOn, addDays(dates[dates.length - 1], 5)),
      ),
    );
  if (!bankRows.length) return dates;
  const used = new Set<string>();
  const remaining: string[] = [];
  for (const on of dates) {
    const match = findRecurringMatch({ amountMinor: s.amountMinor, occurredOn: on }, bankRows.filter((r) => !used.has(r.id)));
    if (!match) {
      remaining.push(on);
      continue;
    }
    used.add(match.id);
    try {
      const keepCategory = match.categorySource === "manual" || !s.categoryId;
      await db
        .update(transactions)
        .set({
          recurringId: s.id,
          ...(keepCategory ? {} : { categoryId: s.categoryId, categorySource: "manual" as const, ruleId: null }),
          updatedAt: new Date(),
        })
        .where(and(eq(transactions.id, match.id), isNull(transactions.recurringId)));
    } catch (err) {
      // e.g. the unique (recurring_id, occurred_on) index: fall back to posting normally.
      console.error("[recurring] could not adopt bank transaction", err);
      remaining.push(on);
    }
  }
  return remaining;
}
