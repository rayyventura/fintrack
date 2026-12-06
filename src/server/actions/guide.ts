"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb } from "../db";
import { userSettings } from "../db/schema";
import { requireUser } from "../session";

export async function hideGuide() {
  const user = await requireUser();
  await getDb().update(userSettings).set({ guideDismissedAt: new Date(), updatedAt: new Date() }).where(eq(userSettings.userId, user.id));
  revalidatePath("/");
}

export async function showGuide() {
  const user = await requireUser();
  await getDb().update(userSettings).set({ guideDismissedAt: null, updatedAt: new Date() }).where(eq(userSettings.userId, user.id));
  revalidatePath("/");
  redirect("/");
}
