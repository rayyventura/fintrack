"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { getDb } from "../db";
import { bankAccounts, financialAccounts } from "../db/schema";
import { requireUser } from "../session";
import { back } from "../form";
import { beginConnection, disconnect } from "../banking/connections";
import { enableBankingConfigured, listAspsps } from "../banking/enablebanking";
import { MANUAL_INTERVAL_MS, syncUser } from "../banking/sync";
import { isValidIsoDate } from "@/domain/dates";
import { getI18n } from "@/i18n/server";
import { fmt } from "@/i18n/config";

const PATH = "/bank";

function revalidateAll() {
  for (const p of ["/", "/transactions", "/accounts", "/reports", "/budgets", "/recurring", PATH]) revalidatePath(p);
}

async function originFromHeaders(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  return `${h.get("x-forwarded-proto") ?? "https"}://${host}`;
}

/** Sends the person to their bank to approve read-only access. */
export async function connectBank(fd: FormData) {
  const user = await requireUser();
  const { m, locale } = await getI18n();
  if (!enableBankingConfigured()) back(PATH, { error: m.bank.notConfigured });
  const [name, country] = String(fd.get("aspsp") ?? "").split("|");
  if (!name || !/^[A-Z]{2}$/.test(country ?? "")) back(PATH, { error: m.bank.chooseBank });

  // Only banks Enable Banking actually lists can be used.
  let url: string;
  try {
    const aspsp = (await listAspsps(country)).find((a) => a.name === name);
    if (!aspsp) back(PATH, { error: m.bank.chooseBank });
    url = await beginConnection({
      userId: user.id,
      aspspName: aspsp.name,
      aspspCountry: country,
      maxConsentSeconds: aspsp.maximum_consent_validity,
      origin: await originFromHeaders(),
      language: locale === "en" ? "en" : "pt",
    });
  } catch (err) {
    if (err && typeof err === "object" && "digest" in err) throw err; // redirect() from back()
    console.error("[bank] connect failed", err);
    back(PATH, { error: m.bank.connectFailed });
  }
  redirect(url);
}

/** Links a bank account to a fintrack account and chooses where syncing starts. */
export async function linkBankAccount(fd: FormData) {
  const user = await requireUser();
  const { m } = await getI18n();
  const id = String(fd.get("bankAccountId") ?? "");
  const target = String(fd.get("financialAccountId") ?? "");
  const syncFrom = String(fd.get("syncFrom") ?? "") || user.today;
  if (!isValidIsoDate(syncFrom)) back(PATH, { error: m.errors.invalidDate });
  const db = getDb();
  const [bank] = await db.select().from(bankAccounts).where(and(eq(bankAccounts.id, id), eq(bankAccounts.userId, user.id))).limit(1);
  if (!bank) back(PATH, { error: m.bank.notFound });

  if (!target) {
    await db.update(bankAccounts).set({ financialAccountId: null, syncFrom: null, syncedThrough: null }).where(eq(bankAccounts.id, bank.id));
    revalidateAll();
    back(PATH, { notice: m.bank.unlinked });
  }
  const [account] = await db
    .select()
    .from(financialAccounts)
    .where(and(eq(financialAccounts.id, target), eq(financialAccounts.userId, user.id)))
    .limit(1);
  if (!account) back(PATH, { error: m.flash.chooseAccount });
  if (account.currency !== bank.currency) back(PATH, { error: m.bank.currencyMismatch });

  const [taken] = await db
    .select({ id: bankAccounts.id })
    .from(bankAccounts)
    .where(and(eq(bankAccounts.financialAccountId, account.id), eq(bankAccounts.userId, user.id)))
    .limit(1);
  if (taken && taken.id !== bank.id) back(PATH, { error: m.bank.alreadyLinked });

  const changedStart = bank.syncFrom !== syncFrom || bank.financialAccountId !== account.id;
  await db
    .update(bankAccounts)
    .set({ financialAccountId: account.id, syncFrom, ...(changedStart ? { syncedThrough: null } : {}) })
    .where(eq(bankAccounts.id, bank.id));
  revalidateAll();
  back(PATH, { notice: fmt(m.bank.linked, { account: account.name }) });
}

export async function syncBankNow(fd: FormData) {
  const user = await requireUser();
  const { m } = await getI18n();
  const connectionId = String(fd.get("connectionId") ?? "") || undefined;
  const r = await syncUser(user.id, MANUAL_INTERVAL_MS, connectionId);
  revalidateAll();
  if (!r.ran) back(PATH, { notice: m.bank.syncedRecently });
  if (r.expired) back(PATH, { error: m.bank.consentExpired });
  if (r.errors.length) back(PATH, { error: m.bank.syncFailed });
  back(PATH, { notice: fmt(m.bank.syncDone, { inserted: r.inserted, reconciled: r.reconciled }) });
}

export async function disconnectBank(fd: FormData) {
  const user = await requireUser();
  const { m } = await getI18n();
  const ok = await disconnect(user.id, String(fd.get("connectionId") ?? ""));
  revalidateAll();
  back(PATH, ok ? { notice: m.bank.disconnected } : { error: m.bank.notFound });
}
