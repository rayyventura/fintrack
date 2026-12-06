import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { auth } from "@/auth";
import { getDb } from "./db";
import { categories, userSettings } from "./db/schema";
import { DEFAULT_CATEGORIES } from "@/domain/default-categories";
import { todayIn } from "@/domain/dates";
import { isGuideStep, type GuideStep } from "@/domain/guide";
import { getLocale } from "@/i18n/server";
import { postDueSchedules } from "./services/recurring";
import { after } from "next/server";
import { BACKGROUND_INTERVAL_MS, syncUser } from "./banking/sync";

export interface CurrentUser {
  id: string;
  name: string | null;
  email: string | null;
  image: string | null;
  timezone: string;
  locale: string;
  currency: string;
  today: string;
  guideDismissed: boolean;
  guideSkipped: GuideStep[];
}

/**
 * Returns the signed-in user or redirects to /signin. Every query and mutation
 * scopes by the id returned here, never by an id from the client.
 */
export const requireUser = cache(async (): Promise<CurrentUser> => {
  const session = await auth();
  const id = session?.user?.id;
  if (!session || !id) redirect("/signin");
  const db = getDb();
  let [settings] = await db.select().from(userSettings).where(eq(userSettings.userId, id)).limit(1);
  if (!settings) {
    await setupNewUser(id);
    [settings] = await db.select().from(userSettings).where(eq(userSettings.userId, id)).limit(1);
  }
  const today = todayIn(settings.timezone);
  try {
    await postDueSchedules(id, today);
  } catch (err) {
    // Never block the app on this; the next request will try again.
    console.error("[recurring] auto-post failed", err);
  }
  // Bank sync runs after the response is sent, at most every few hours per bank.
  try {
    after(() =>
      syncUser(id, BACKGROUND_INTERVAL_MS).catch((err) => console.error("[bank] background sync failed", err)),
    );
  } catch {
    // Outside a request scope (e.g. tests): skip.
  }
  return {
    id,
    name: session.user?.name ?? null,
    email: session.user?.email ?? null,
    image: session.user?.image ?? null,
    timezone: settings.timezone,
    locale: settings.locale,
    currency: settings.currency,
    today,
    guideDismissed: !!settings.guideDismissedAt,
    guideSkipped: (settings.guideSkipped ?? []).filter(isGuideStep),
  };
});

/** First sign-in: settings row plus default categories in the visitor's UI language. */
async function setupNewUser(userId: string) {
  const db = getDb();
  const locale = await getLocale();
  await db
    .insert(userSettings)
    .values({ userId, locale: locale === "en" ? "en-IE" : "pt-PT" })
    .onConflictDoNothing();
  const existing = await db.select({ id: categories.id }).from(categories).where(eq(categories.userId, userId)).limit(1);
  if (existing.length) return;
  for (const c of DEFAULT_CATEGORIES) {
    const [parent] = await db
      .insert(categories)
      .values({ userId, name: c.name[locale], kind: c.kind, color: c.color })
      .onConflictDoNothing()
      .returning({ id: categories.id });
    if (parent && c.children?.length) {
      await db
        .insert(categories)
        .values(c.children.map((name) => ({ userId, name: name[locale], kind: c.kind, parentId: parent.id })))
        .onConflictDoNothing();
    }
  }
}
