"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../db";
import { userSettings, users } from "../db/schema";
import { requireUser } from "../session";
import { back, firstError, formObject } from "../form";
import { signOut } from "@/auth";

export async function updateSettings(fd: FormData) {
  const user = await requireUser();
  const parsed = z
    .object({
      timezone: z.string().refine((tz) => {
        try {
          new Intl.DateTimeFormat("en", { timeZone: tz });
          return true;
        } catch {
          return false;
        }
      }, "Unknown timezone"),
      locale: z.enum(["pt-PT", "en-GB", "en-IE", "pt-BR"]),
    })
    .safeParse(formObject(fd));
  if (!parsed.success) back("/settings", { error: firstError(parsed.error) });
  await getDb()
    .update(userSettings)
    .set({ ...parsed.data, updatedAt: new Date() })
    .where(eq(userSettings.userId, user.id));
  revalidatePath("/", "layout");
  back("/settings", { notice: "Settings saved" });
}

/** Deletes the user and, via ON DELETE CASCADE, every row they own. */
export async function deleteMyData(fd: FormData) {
  const user = await requireUser();
  if (String(fd.get("confirm") ?? "") !== "DELETE") back("/settings", { error: "Type DELETE to confirm" });
  await getDb().delete(users).where(eq(users.id, user.id));
  await signOut({ redirectTo: "/signin" });
}

export async function signOutAction() {
  await signOut({ redirectTo: "/signin" });
}
