import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { syncEveryone } from "@/server/banking/sync";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Vercel Cron calls this with `Authorization: Bearer $CRON_SECRET`. Nobody else can trigger a sync. */
function authorised(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(req.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export async function GET(req: Request) {
  if (!authorised(req)) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  const r = await syncEveryone();
  return NextResponse.json({ connections: r.ran, inserted: r.inserted, reconciled: r.reconciled, expired: r.expired, errors: r.errors.length });
}
