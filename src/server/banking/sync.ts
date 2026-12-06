import "server-only";
import { and, eq, gte, isNotNull, isNull, lt, or } from "drizzle-orm";
import { getDb } from "../db";
import { bankAccounts, bankConnections, financialAccounts, transactions, userSettings, type BankConnection } from "../db/schema";
import { categorise, loadCategoriseContext } from "../services/categorise";
import { EnableBankingError, enableBankingConfigured, fetchTransactions } from "./enablebanking";
import { decryptSecret, sha256 } from "./secrets";
import { findRecurringMatch, mapProviderTransaction, syncWindowStart, type BankTx } from "@/domain/bank";
import { findLikelyMatch } from "@/domain/dedup";
import { normalizeText } from "@/domain/matching";
import { addDays, todayIn } from "@/domain/dates";

/** Banks allow about 4 unattended reads per account per day (PSD2), so background syncs stay well under that. */
export const BACKGROUND_INTERVAL_MS = 8 * 60 * 60 * 1000;
export const MANUAL_INTERVAL_MS = 15 * 60 * 1000;
/** Re-read this many days before the last sync, for rows the bank books late. */
const OVERLAP_DAYS = 7;

export interface SyncResult {
  inserted: number;
  reconciled: number;
  skipped: number;
  errors: string[];
  expired: boolean;
}

const empty = (): SyncResult => ({ inserted: 0, reconciled: 0, skipped: 0, errors: [], expired: false });

/**
 * Atomically claims connections that haven't synced within `intervalMs`, so
 * concurrent requests (cron + app open + button) never sync the same bank twice.
 */
async function claim(userId: string | null, intervalMs: number, connectionId?: string): Promise<BankConnection[]> {
  const db = getDb();
  const threshold = new Date(Date.now() - intervalMs);
  return db
    .update(bankConnections)
    .set({ lastSyncedAt: new Date(), updatedAt: new Date() })
    .where(
      and(
        eq(bankConnections.status, "active"),
        userId ? eq(bankConnections.userId, userId) : undefined,
        connectionId ? eq(bankConnections.id, connectionId) : undefined,
        or(isNull(bankConnections.lastSyncedAt), lt(bankConnections.lastSyncedAt, threshold)),
      ),
    )
    .returning();
}

async function userToday(userId: string): Promise<string> {
  const [s] = await getDb().select({ tz: userSettings.timezone }).from(userSettings).where(eq(userSettings.userId, userId)).limit(1);
  return todayIn(s?.tz ?? "Europe/Lisbon");
}

/** Syncs one claimed connection: every linked account, new booked transactions only. */
export async function syncConnection(conn: BankConnection): Promise<SyncResult> {
  const db = getDb();
  const result = empty();
  if (conn.validUntil && conn.validUntil.getTime() < Date.now()) {
    await db.update(bankConnections).set({ status: "expired", updatedAt: new Date() }).where(eq(bankConnections.id, conn.id));
    return { ...result, expired: true };
  }
  const links = await db
    .select({ bank: bankAccounts, account: financialAccounts })
    .from(bankAccounts)
    .innerJoin(financialAccounts, eq(financialAccounts.id, bankAccounts.financialAccountId))
    .where(and(eq(bankAccounts.connectionId, conn.id), eq(bankAccounts.userId, conn.userId), isNotNull(bankAccounts.syncFrom)));
  if (!links.length) return result;

  const today = await userToday(conn.userId);
  const ctx = await loadCategoriseContext(conn.userId);

  for (const { bank, account } of links) {
    try {
      const r = await syncAccount({ userId: conn.userId, bank, account, today, ctx });
      result.inserted += r.inserted;
      result.reconciled += r.reconciled;
      result.skipped += r.skipped;
      await db
        .update(bankAccounts)
        .set({ syncedThrough: today, lastSyncedAt: new Date(), lastError: null })
        .where(eq(bankAccounts.id, bank.id));
    } catch (err) {
      if (err instanceof EnableBankingError && err.consentGone) {
        await db
          .update(bankConnections)
          .set({ status: "expired", lastError: err.message.slice(0, 500), updatedAt: new Date() })
          .where(eq(bankConnections.id, conn.id));
        return { ...result, expired: true };
      }
      const msg = err instanceof Error ? err.message : String(err);
      result.errors.push(msg);
      await db.update(bankAccounts).set({ lastError: msg.slice(0, 500) }).where(eq(bankAccounts.id, bank.id));
    }
  }
  await db
    .update(bankConnections)
    .set({ lastError: result.errors[0]?.slice(0, 500) ?? null, updatedAt: new Date() })
    .where(eq(bankConnections.id, conn.id));
  return result;
}

async function syncAccount(input: {
  userId: string;
  bank: typeof bankAccounts.$inferSelect;
  account: typeof financialAccounts.$inferSelect;
  today: string;
  ctx: Awaited<ReturnType<typeof loadCategoriseContext>>;
}) {
  const { userId, bank, account, today, ctx } = input;
  const db = getDb();
  const syncFrom = bank.syncFrom!;
  const dateFrom = syncWindowStart(syncFrom, bank.syncedThrough, OVERLAP_DAYS, addDays);
  if (dateFrom > today) return { inserted: 0, reconciled: 0, skipped: 0 };

  const raw = await fetchTransactions(decryptSecret(bank.accountUidEnc), dateFrom);

  // Booked rows only: pending ones often change id and amount when they book.
  const occurrences = new Map<string, number>();
  const incoming: (BankTx & { providerId: string })[] = [];
  let skipped = 0;
  for (const r of raw) {
    const t = mapProviderTransaction(r);
    if (!t || t.status !== "booked" || t.currency !== account.currency || t.occurredOn < syncFrom) {
      skipped++;
      continue;
    }
    let providerId = t.providerId;
    if (!providerId) {
      // Some banks send no id: derive a deterministic one, disambiguating identical same-day rows.
      const k = `${t.occurredOn}|${t.amountMinor}|${normalizeText(t.description)}`;
      const n = occurrences.get(k) ?? 0;
      occurrences.set(k, n + 1);
      providerId = `h:${sha256(`${k}|${n}`)}`;
    }
    incoming.push({ ...t, providerId: providerId.slice(0, 200) });
  }
  if (!incoming.length) return { inserted: 0, reconciled: 0, skipped };
  incoming.sort((a, b) => (a.occurredOn < b.occurredOn ? -1 : 1));

  const windowStart = addDays(incoming[0].occurredOn, -10);
  const recent = await db
    .select()
    .from(transactions)
    .where(and(eq(transactions.userId, userId), eq(transactions.accountId, account.id), gte(transactions.occurredOn, windowStart)));
  const known = new Set(recent.map((t) => t.providerTransactionId).filter((x): x is string => !!x));
  // Rows fintrack already has without a bank identity: manual entries, CSV imports, recurring postings.
  const open = recent.filter(
    (t) => !t.providerTransactionId && !t.transferGroupId && t.status !== "cancelled" && (t.type === "expense" || t.type === "income" || t.type === "refund"),
  );
  const claimed = new Set<string>();
  let reconciled = 0;
  const toInsert: (typeof transactions.$inferInsert)[] = [];

  for (const t of incoming) {
    if (known.has(t.providerId)) {
      skipped++;
      continue;
    }
    known.add(t.providerId);
    const free = open.filter((o) => !claimed.has(o.id));
    const exact = findLikelyMatch(
      { accountId: account.id, amountMinor: t.amountMinor, currency: t.currency, occurredOn: t.occurredOn, description: t.description },
      free,
    );
    const match = exact ?? findRecurringMatch(t, free.filter((o) => o.recurringId));
    if (match) {
      claimed.add(match.id);
      // Keep the person's category and notes; take the bank's amount, date status and identity.
      const res = await db
        .update(transactions)
        .set({
          providerTransactionId: t.providerId,
          amountMinor: t.amountMinor,
          status: "booked",
          bookedOn: t.occurredOn,
          updatedAt: new Date(),
        })
        .where(and(eq(transactions.id, match.id), eq(transactions.userId, userId), isNull(transactions.providerTransactionId)))
        .returning({ id: transactions.id });
      if (res.length) {
        reconciled++;
        continue;
      }
    }
    const c = categorise(ctx, { description: t.description });
    toInsert.push({
      userId,
      accountId: account.id,
      type: t.amountMinor < 0 ? "expense" : "income",
      amountMinor: t.amountMinor,
      currency: t.currency,
      occurredOn: t.occurredOn,
      bookedOn: t.occurredOn,
      status: "booked",
      description: t.description,
      merchantName: c.merchantName,
      categoryId: c.categoryId,
      categorySource: c.categorySource,
      ruleId: c.ruleId,
      isManual: false,
      providerTransactionId: t.providerId,
    });
  }

  let inserted = 0;
  for (let i = 0; i < toInsert.length; i += 200) {
    const res = await db.insert(transactions).values(toInsert.slice(i, i + 200)).onConflictDoNothing().returning({ id: transactions.id });
    inserted += res.length;
  }
  return { inserted, reconciled, skipped: skipped + (toInsert.length - inserted) };
}

function merge(a: SyncResult, b: SyncResult): SyncResult {
  return {
    inserted: a.inserted + b.inserted,
    reconciled: a.reconciled + b.reconciled,
    skipped: a.skipped + b.skipped,
    errors: [...a.errors, ...b.errors],
    expired: a.expired || b.expired,
  };
}

/** Syncs a person's connections that are due. Used by the "Sync now" button and on app open. */
export async function syncUser(userId: string, intervalMs: number, connectionId?: string): Promise<SyncResult & { ran: number }> {
  if (!enableBankingConfigured()) return { ...empty(), ran: 0 };
  const conns = await claim(userId, intervalMs, connectionId);
  let total = empty();
  for (const c of conns) total = merge(total, await syncConnection(c));
  return { ...total, ran: conns.length };
}

/** Cron entry point: every due connection of every person. */
export async function syncEveryone(): Promise<SyncResult & { ran: number }> {
  if (!enableBankingConfigured()) return { ...empty(), ran: 0 };
  const conns = await claim(null, 60 * 60 * 1000);
  let total = empty();
  for (const c of conns) {
    try {
      total = merge(total, await syncConnection(c));
    } catch (err) {
      total.errors.push(err instanceof Error ? err.message : String(err));
    }
  }
  return { ...total, ran: conns.length };
}
