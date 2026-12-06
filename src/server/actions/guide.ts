"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq, sql } from "drizzle-orm";
import { getDb } from "../db";
import { userSettings } from "../db/schema";
import { requireUser } from "../session";
import { isGuideStep } from "@/domain/guide";

/** Skips the whole guide. It can be brought back from Settings. */
export async function hideGuide() {
  const user = await requireUser();
  await getDb().update(userSettings).set({ guideDismissedAt: new Date(), updatedAt: new Date() }).where(eq(userSettings.userId, user.id));
  revalidatePath("/");
}

/** Brings the guide back as a fresh start: skipped steps show up again. */
export async function showGuide() {
  const user = await requireUser();
  await getDb()
    .update(userSettings)
    .set({ guideDismissedAt: null, guideSkipped: [], updatedAt: new Date() })
    .where(eq(userSettings.userId, user.id));
  revalidatePath("/");
  redirect("/");
}

/** Marks one step as skipped. Idempotent: skipping twice keeps a single entry. */
export async function skipGuideStep(fd: FormData) {
  const user = await requireUser();
  const step = fd.get("step");
  if (!isGuideStep(step)) return;
  await getDb()
    .update(userSettings)
    .set({
      guideSkipped: sql`array_append(array_remove(${userSettings.guideSkipped}, ${step}::text), ${step}::text)`,
      updatedAt: new Date(),
    })
    .where(eq(userSettings.userId, user.id));
  revalidatePath("/");
}

/** Undoes a skip, so the step counts as pending again. */
export async function unskipGuideStep(fd: FormData) {
  const user = await requireUser();
  const step = fd.get("step");
  if (!isGuideStep(step)) return;
  await getDb()
    .update(userSettings)
    .set({ guideSkipped: sql`array_remove(${userSettings.guideSkipped}, ${step}::text)`, updatedAt: new Date() })
    .where(eq(userSettings.userId, user.id));
  revalidatePath("/");
}
