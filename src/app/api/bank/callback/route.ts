import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { completeConnection, markConnectionFailed } from "@/server/banking/connections";
import { MANUAL_INTERVAL_MS, syncUser } from "@/server/banking/sync";
import { getDb } from "@/server/db";
import { userSettings } from "@/server/db/schema";
import { eq } from "drizzle-orm";
import { todayIn } from "@/domain/dates";
import { getI18n } from "@/i18n/server";
import { fmt } from "@/i18n/config";
import { originOf } from "@/server/http";

export const dynamic = "force-dynamic";

/** The bank sends the person back here after they approve (or refuse) access. */
export async function GET(req: Request) {
  const origin = originOf(req);
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return NextResponse.redirect(`${origin}/signin`);
  const { m } = await getI18n();
  const url = new URL(req.url);
  const state = url.searchParams.get("state") ?? "";
  const code = url.searchParams.get("code");
  const to = (params: Record<string, string>) => NextResponse.redirect(`${origin}/bank?${new URLSearchParams(params)}`);

  if (!state) return to({ error: m.bank.callbackFailed });
  if (!code) {
    await markConnectionFailed(userId, state, url.searchParams.get("error_description") ?? url.searchParams.get("error") ?? "denied");
    return to({ error: m.bank.callbackFailed });
  }
  try {
    const [s] = await getDb().select({ tz: userSettings.timezone }).from(userSettings).where(eq(userSettings.userId, userId)).limit(1);
    const { autoLinked, aspspName } = await completeConnection({ userId, state, code, today: todayIn(s?.tz ?? "Europe/Lisbon") });
    if (autoLinked) await syncUser(userId, 0).catch((err) => console.error("[bank] first sync", err));
    for (const p of ["/", "/transactions", "/accounts", "/bank"]) revalidatePath(p);
    return to({ notice: fmt(autoLinked ? m.bank.connectedAutoLinked : m.bank.connected, { bank: aspspName }) });
  } catch (err) {
    console.error("[bank] callback", err);
    await markConnectionFailed(userId, state, err instanceof Error ? err.message : String(err));
    return to({ error: m.bank.callbackFailed });
  }
}
