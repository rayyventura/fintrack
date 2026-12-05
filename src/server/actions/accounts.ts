"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../db";
import { ACCOUNT_TYPES, financialAccounts } from "../db/schema";
import { requireUser } from "../session";
import { back, firstError, formObject, optionalAmount, optionalIsoDate, requiredStr } from "../form";
import { getI18n } from "@/i18n/server";
import { fmt } from "@/i18n/config";

const schema = z.object({
  name: requiredStr(80),
  type: z.enum(ACCOUNT_TYPES),
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/, "currencyCode")
    .default("EUR"),
  openingBalance: optionalAmount,
  openingDate: optionalIsoDate,
});

function revalidate() {
  for (const p of ["/", "/accounts", "/transactions", "/reports"]) revalidatePath(p);
}

export async function createAccount(fd: FormData) {
  const user = await requireUser();
  const { m } = await getI18n();
  const parsed = schema.safeParse(formObject(fd));
  if (!parsed.success) back("/accounts", { error: firstError(parsed.error, m) });
  const d = parsed.data;
  await getDb().insert(financialAccounts).values({
    userId: user.id,
    name: d.name,
    type: d.type,
    currency: d.currency,
    openingBalanceMinor: d.openingBalance ?? 0,
    openingDate: d.openingDate,
  });
  revalidate();
  back("/accounts", { notice: fmt(m.flash.accountCreated, { name: d.name }) });
}

export async function updateAccount(fd: FormData) {
  const user = await requireUser();
  const { m } = await getI18n();
  const id = String(fd.get("id") ?? "");
  const path = `/accounts/${id}`;
  const parsed = schema.omit({ currency: true }).safeParse(formObject(fd));
  if (!parsed.success) back(path, { error: firstError(parsed.error, m) });
  const d = parsed.data;
  await getDb()
    .update(financialAccounts)
    .set({
      name: d.name,
      type: d.type,
      openingBalanceMinor: d.openingBalance ?? 0,
      openingDate: d.openingDate,
      isArchived: fd.get("isArchived") === "on",
      updatedAt: new Date(),
    })
    .where(and(eq(financialAccounts.id, id), eq(financialAccounts.userId, user.id)));
  revalidate();
  back(path, { notice: m.flash.accountSaved });
}

export async function deleteAccount(fd: FormData) {
  const user = await requireUser();
  const { m } = await getI18n();
  const id = String(fd.get("id") ?? "");
  if (fd.get("confirm") !== "on") back(`/accounts/${id}`, { error: m.flash.confirmTick });
  await getDb()
    .delete(financialAccounts)
    .where(and(eq(financialAccounts.id, id), eq(financialAccounts.userId, user.id)));
  revalidate();
  back("/accounts", { notice: m.flash.accountDeleted });
}
