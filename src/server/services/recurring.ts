import "server-only";
import { and, eq, isNotNull, lte } from "drizzle-orm";
import { getDb } from "../db";
import { recurringSchedules, transactions } from "../db/schema";
import { nextOccurrence } from "@/domain/recurring";

/** Safety cap: never post more than this many missed occurrences of one schedule in one go. */
const MAX_CATCH_UP = 24;

/**
 * Posts every due occurrence of the user's auto-posting recurring income and
 * outgoings as real transactions, then moves each schedule's next due date forward.
 * Idempotent: a unique index on (recurring_id, occurred_on) stops double posting,
 * and the schedule is only advanced if nobody else advanced it first.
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

    const rows = await db
      .insert(transactions)
      .values(
        dates.map((on) => ({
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
