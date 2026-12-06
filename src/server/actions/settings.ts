"use server";

import { revokeAll } from "../banking/connections";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../db";
import { categories, userSettings, users } from "../db/schema";
import { requireUser } from "../session";
import { back, firstError, formObject } from "../form";
import { signOut } from "@/auth";
import { getI18n } from "@/i18n/server";
import { plural } from "@/i18n/config";
import { defaultNamePairs } from "@/domain/default-categories";

export async function updateSettings(fd: FormData) {
  const user = await requireUser();
  const { m } = await getI18n();
  const parsed = z
    .object({
      timezone: z.string().refine((tz) => {
        try {
          new Intl.DateTimeFormat("en", { timeZone: tz });
          return true;
        } catch {
          return false;
        }
      }, "unknownTimezone"),
      locale: z.enum(["pt-PT", "en-GB", "en-IE", "pt-BR"]),
    })
    .safeParse(formObject(fd));
  if (!parsed.success) back("/settings", { error: firstError(parsed.error, m) });
  await getDb()
    .update(userSettings)
    .set({ ...parsed.data, updatedAt: new Date() })
    .where(eq(userSettings.userId, user.id));
  revalidatePath("/", "layout");
  back("/settings", { notice: m.flash.settingsSaved });
}

/**
 * Renames the built-in categories into the current UI language. Only names that
 * still exactly match a default in the other language are touched, so anything
 * the user renamed stays as it is.
 */
export async function translateDefaultCategories() {
  const user = await requireUser();
  const { locale, m } = await getI18n();
  const other = locale === "pt" ? "en" : "pt";
  const db = getDb();
  let renamed = 0;
  for (const pair of defaultNamePairs()) {
    if (pair[other] === pair[locale]) continue;
    try {
      const res = await db
        .update(categories)
        .set({ name: pair[locale] })
        .where(and(eq(categories.userId, user.id), eq(categories.name, pair[other])))
        .returning({ id: categories.id });
      renamed += res.length;
    } catch {
      // A category with the target name already exists at that level: leave this one.
    }
  }
  revalidatePath("/", "layout");
  back("/settings", { notice: plural(renamed, m.flash.categoriesTranslated) });
}

/** Deletes the user and, via ON DELETE CASCADE, every row they own. */
export async function deleteMyData(fd: FormData) {
  const user = await requireUser();
  const { m } = await getI18n();
  const typed = String(fd.get("confirm") ?? "").trim().toUpperCase();
  if (typed !== m.settings.deleteWord && typed !== "DELETE") back("/settings", { error: m.flash.typeToConfirm });
  // End every bank consent first, so nothing can still read the accounts afterwards.
  await revokeAll(user.id);
  await getDb().delete(users).where(eq(users.id, user.id));
  await signOut({ redirectTo: "/signin" });
}

export async function signOutAction() {
  await signOut({ redirectTo: "/signin" });
}
