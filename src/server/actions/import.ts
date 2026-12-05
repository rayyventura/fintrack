"use server";

import { revalidatePath } from "next/cache";
import { and, eq, gte, isNotNull, isNull } from "drizzle-orm";
import { getDb } from "../db";
import { financialAccounts, transactions } from "../db/schema";
import { requireUser } from "../session";
import { back } from "../form";
import { categorise, loadCategoriseContext } from "../services/categorise";
import { guessMapping, parseCsv, parseCsvDate } from "@/domain/csv";
import { findLikelyMatch, importHash } from "@/domain/dedup";
import { parseAmountToMinor } from "@/domain/money";
import { addDays } from "@/domain/dates";
import { getI18n } from "@/i18n/server";
import { fmt } from "@/i18n/config";

const MAX_BYTES = 5 * 1024 * 1024;
const PATH = "/import";

export async function importCsv(fd: FormData) {
  const user = await requireUser();
  const { m } = await getI18n();
  const file = fd.get("file");
  const accountId = String(fd.get("accountId") ?? "");
  if (!(file instanceof File) || file.size === 0) back(PATH, { error: m.flash.chooseCsv });
  if (file.size > MAX_BYTES) back(PATH, { error: m.flash.fileTooLarge });
  const db = getDb();
  const [account] = await db
    .select()
    .from(financialAccounts)
    .where(and(eq(financialAccounts.id, accountId), eq(financialAccounts.userId, user.id)))
    .limit(1);
  if (!account) back(PATH, { error: m.flash.chooseAccount });

  const rows = parseCsv(await file.text());
  if (rows.length < 2) back(PATH, { error: m.flash.noRows });
  const header = rows[0];
  const map = guessMapping(header);
  if (!map) back(PATH, { error: m.flash.unknownColumns });
  const lower = header.map((h) => h.trim().toLowerCase());
  const feeCol = lower.indexOf("fee");
  const currencyCol = lower.indexOf("currency");
  const typeCol = lower.indexOf("type");

  interface Parsed {
    occurredOn: string;
    amountMinor: number;
    description: string;
    status: "booked" | "pending";
    isTransfer: boolean;
  }
  const parsedRows: Parsed[] = [];
  let skipped = 0;
  for (const r of rows.slice(1)) {
    const date = parseCsvDate(r[map.date] ?? "");
    const description = (r[map.description] ?? "").trim().slice(0, 300);
    let amt: number | null;
    if (map.amount !== undefined) amt = parseAmountToMinor(r[map.amount] ?? "");
    else {
      const debit = parseAmountToMinor(r[map.debit!] ?? "") ?? 0;
      const credit = parseAmountToMinor(r[map.credit!] ?? "") ?? 0;
      amt = credit - Math.abs(debit);
    }
    if (feeCol !== -1) {
      const fee = parseAmountToMinor(r[feeCol] ?? "");
      if (amt !== null && fee) amt -= Math.abs(fee);
    }
    const state = map.status !== undefined ? (r[map.status] ?? "").trim().toLowerCase() : "";
    const rowCurrency = currencyCol !== -1 ? (r[currencyCol] ?? "").trim().toUpperCase() : account.currency;
    if (!date || !description || amt === null || amt === 0 || /revert|declin|fail|cancel/.test(state) || (rowCurrency && rowCurrency !== account.currency)) {
      skipped++;
      continue;
    }
    const rowType = typeCol !== -1 ? (r[typeCol] ?? "").trim().toLowerCase() : "";
    parsedRows.push({
      occurredOn: date,
      amountMinor: amt,
      description,
      status: /pending/.test(state) ? "pending" : "booked",
      isTransfer: /^(topup|top-up|exchange)$/.test(rowType),
    });
  }
  if (!parsedRows.length) back(PATH, { error: fmt(m.flash.nothingToImport, { skipped }) });

  // Manual entries in this account without a bank identity can be reconciled.
  const minDate = parsedRows.reduce((m, p) => (p.occurredOn < m ? p.occurredOn : m), parsedRows[0].occurredOn);
  const manual = (
    await db
      .select()
      .from(transactions)
      .where(and(eq(transactions.userId, user.id), eq(transactions.accountId, account.id), isNull(transactions.importHash), isNull(transactions.transferGroupId)))
  ).filter((t) => t.occurredOn >= addDays(minDate, -3));
  const claimed = new Set<string>();
  const existingHashes = new Set(
    (
      await db
        .select({ h: transactions.importHash })
        .from(transactions)
        .where(and(eq(transactions.accountId, account.id), isNotNull(transactions.importHash), gte(transactions.occurredOn, addDays(minDate, -1))))
    ).map((r) => r.h),
  );
  let alreadyImported = 0;

  const ctx = await loadCategoriseContext(user.id);
  const occurrences = new Map<string, number>();
  const toInsert: (typeof transactions.$inferInsert)[] = [];
  let reconciled = 0;

  for (const p of parsedRows) {
    const baseKey = `${p.occurredOn}|${p.amountMinor}|${p.description.toLowerCase()}`;
    const occurrence = occurrences.get(baseKey) ?? 0;
    occurrences.set(baseKey, occurrence + 1);
    const hash = await importHash({ accountId: account.id, occurredOn: p.occurredOn, amountMinor: p.amountMinor, description: p.description, occurrence });

    if (existingHashes.has(hash)) {
      alreadyImported++;
      continue;
    }
    existingHashes.add(hash);

    const match = findLikelyMatch(
      { accountId: account.id, amountMinor: p.amountMinor, currency: account.currency, occurredOn: p.occurredOn, description: p.description },
      manual.filter((m) => !claimed.has(m.id)),
    );
    if (match) {
      claimed.add(match.id);
      // Keep the user's category and notes; record the bank's description and identity.
      const res = await db
        .update(transactions)
        .set({ importHash: hash, description: p.description, status: p.status, bookedOn: p.status === "booked" ? p.occurredOn : null, updatedAt: new Date() })
        .where(and(eq(transactions.id, match.id), eq(transactions.userId, user.id), isNull(transactions.importHash)))
        .returning({ id: transactions.id });
      if (res.length) {
        reconciled++;
        continue;
      }
    }

    const type = p.isTransfer ? "transfer" : p.amountMinor < 0 ? "expense" : "income";
    const c = type === "transfer" ? null : categorise(ctx, { description: p.description });
    toInsert.push({
      userId: user.id,
      accountId: account.id,
      type,
      amountMinor: p.amountMinor,
      currency: account.currency,
      occurredOn: p.occurredOn,
      bookedOn: p.status === "booked" ? p.occurredOn : null,
      status: p.status,
      description: p.description,
      merchantName: c?.merchantName ?? null,
      categoryId: c?.categoryId ?? null,
      categorySource: c?.categorySource ?? null,
      ruleId: c?.ruleId ?? null,
      isManual: false,
      importHash: hash,
    });
  }

  let inserted = 0;
  for (let i = 0; i < toInsert.length; i += 200) {
    const res = await db
      .insert(transactions)
      .values(toInsert.slice(i, i + 200))
      .onConflictDoNothing()
      .returning({ id: transactions.id });
    inserted += res.length;
  }
  const duplicates = toInsert.length - inserted + alreadyImported;
  for (const p of ["/", "/transactions", "/accounts", "/reports", "/budgets", "/recurring"]) revalidatePath(p);
  const parts = [fmt(m.flash.imported, { n: inserted })];
  if (reconciled) parts.push(fmt(m.flash.reconciled, { n: reconciled }));
  if (duplicates) parts.push(fmt(m.flash.alreadyImported, { n: duplicates }));
  if (skipped) parts.push(fmt(m.flash.skipped, { n: skipped }));
  back(PATH, { notice: parts.join(" · ") });
}
