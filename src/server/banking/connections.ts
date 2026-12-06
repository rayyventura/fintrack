import "server-only";
import { and, eq, ne, sql } from "drizzle-orm";
import { getDb } from "../db";
import { bankAccounts, bankConnections, financialAccounts } from "../db/schema";
import { createSession, deleteSession, startAuthorization } from "./enablebanking";
import { decryptSecret, encryptSecret, randomToken, sha256 } from "./secrets";
import { maskIban } from "@/domain/bank";
import { normalizeText } from "@/domain/matching";

/** PSD2 allows up to 180 days of access per consent; banks may allow less. */
const MAX_CONSENT_SECONDS = 180 * 24 * 60 * 60;

export function callbackUrl(origin: string): string {
  return process.env.ENABLE_BANKING_REDIRECT_URL || `${origin}/api/bank/callback`;
}

/** Creates a pending connection and returns the bank's consent page URL. */
export async function beginConnection(input: {
  userId: string;
  aspspName: string;
  aspspCountry: string;
  maxConsentSeconds?: number;
  origin: string;
  language: string;
}): Promise<string> {
  const state = randomToken();
  const seconds = Math.min(input.maxConsentSeconds || MAX_CONSENT_SECONDS, MAX_CONSENT_SECONDS);
  const validUntil = new Date(Date.now() + (seconds - 60) * 1000);
  const db = getDb();
  const [conn] = await db
    .insert(bankConnections)
    .values({ userId: input.userId, aspspName: input.aspspName, aspspCountry: input.aspspCountry, stateHash: sha256(state), validUntil })
    .returning({ id: bankConnections.id });
  try {
    const res = await startAuthorization({
      aspsp: { name: input.aspspName, country: input.aspspCountry },
      validUntil,
      redirectUrl: callbackUrl(input.origin),
      state,
      language: input.language,
    });
    return res.url;
  } catch (err) {
    await db
      .update(bankConnections)
      .set({ status: "error", stateHash: null, lastError: String(err instanceof Error ? err.message : err).slice(0, 500) })
      .where(eq(bankConnections.id, conn.id));
    throw err;
  }
}

/**
 * Finishes the bank redirect: exchanges the one-time code for a session,
 * stores it encrypted, and records the accounts. Accounts seen before (same
 * bank identification) keep their link to a fintrack account and sync position,
 * so reconnecting after a consent expires is seamless.
 */
export async function completeConnection(input: { userId: string; state: string; code: string; today: string }): Promise<{ connectionId: string; aspspName: string; autoLinked: number }> {
  const db = getDb();
  const [conn] = await db
    .update(bankConnections)
    .set({ stateHash: null, updatedAt: new Date() })
    .where(and(eq(bankConnections.stateHash, sha256(input.state)), eq(bankConnections.userId, input.userId), eq(bankConnections.status, "pending")))
    .returning();
  if (!conn) throw new Error("Unknown or already used bank authorisation");

  const session = await createSession(input.code);
  const validUntil = session.access?.valid_until ? new Date(session.access.valid_until) : conn.validUntil;
  await db
    .update(bankConnections)
    .set({ status: "active", sessionEnc: encryptSecret(session.session_id), validUntil, lastError: null, updatedAt: new Date() })
    .where(eq(bankConnections.id, conn.id));

  const fintrackAccounts = await db
    .select()
    .from(financialAccounts)
    .where(and(eq(financialAccounts.userId, input.userId), eq(financialAccounts.isArchived, false)));
  const alreadyLinked = new Set(
    (await db.select({ id: bankAccounts.financialAccountId }).from(bankAccounts).where(eq(bankAccounts.userId, input.userId))).map((r) => r.id),
  );

  let autoLinked = 0;
  for (const a of session.accounts ?? []) {
    const identity = sha256(`${conn.aspspCountry}|${conn.aspspName}|${a.identification_hash || a.account_id?.iban || a.uid}`);
    const currency = (a.currency || "EUR").toUpperCase().slice(0, 3);
    // A single fintrack account named like the bank (e.g. "Novo Banco") is linked automatically.
    const nameMatches = fintrackAccounts.filter(
      (f) => f.currency === currency && !alreadyLinked.has(f.id) && normalizeText(f.name) === normalizeText(conn.aspspName),
    );
    const auto = (session.accounts ?? []).length === 1 && nameMatches.length === 1 ? nameMatches[0] : null;
    const [row] = await db
      .insert(bankAccounts)
      .values({
        userId: input.userId,
        connectionId: conn.id,
        identityHash: identity,
        accountUidEnc: encryptSecret(a.uid),
        name: a.name || a.product || a.details || null,
        ibanMasked: maskIban(a.account_id?.iban),
        currency,
        financialAccountId: auto?.id ?? null,
        syncFrom: auto ? input.today : null,
      })
      .onConflictDoUpdate({
        target: [bankAccounts.userId, bankAccounts.identityHash],
        set: {
          connectionId: conn.id,
          accountUidEnc: encryptSecret(a.uid),
          name: sql`coalesce(excluded.name, ${bankAccounts.name})`,
          lastError: null,
        },
      })
      .returning({ financialAccountId: bankAccounts.financialAccountId });
    if (auto && row?.financialAccountId === auto.id) {
      autoLinked++;
      alreadyLinked.add(auto.id);
    }
  }

  // Older connections to the same bank are superseded by this one.
  const older = await db
    .update(bankConnections)
    .set({ status: "replaced", updatedAt: new Date() })
    .where(
      and(
        eq(bankConnections.userId, input.userId),
        eq(bankConnections.aspspName, conn.aspspName),
        eq(bankConnections.aspspCountry, conn.aspspCountry),
        ne(bankConnections.id, conn.id),
        ne(bankConnections.status, "pending"),
      ),
    )
    .returning({ sessionEnc: bankConnections.sessionEnc });
  for (const o of older) await revokeQuietly(o.sessionEnc);

  return { connectionId: conn.id, aspspName: conn.aspspName, autoLinked };
}

export async function markConnectionFailed(userId: string, state: string, reason: string) {
  await getDb()
    .update(bankConnections)
    .set({ status: "error", stateHash: null, lastError: reason.slice(0, 500), updatedAt: new Date() })
    .where(and(eq(bankConnections.stateHash, sha256(state)), eq(bankConnections.userId, userId)));
}

async function revokeQuietly(sessionEnc: string | null) {
  if (!sessionEnc) return;
  try {
    await deleteSession(decryptSecret(sessionEnc));
  } catch (err) {
    console.error("[bank] could not revoke session", err);
  }
}

/** Ends the consent at the bank (best effort) and stops syncing. Imported transactions stay. */
export async function disconnect(userId: string, connectionId: string): Promise<boolean> {
  const db = getDb();
  const where = and(eq(bankConnections.id, connectionId), eq(bankConnections.userId, userId));
  const [conn] = await db.select({ sessionEnc: bankConnections.sessionEnc }).from(bankConnections).where(where).limit(1);
  if (!conn) return false;
  await revokeQuietly(conn.sessionEnc);
  await db.update(bankConnections).set({ status: "revoked", sessionEnc: null, stateHash: null, updatedAt: new Date() }).where(where);
  return true;
}

/** Revokes every consent the person gave. Called before deleting their data. */
export async function revokeAll(userId: string): Promise<void> {
  const rows = await getDb().select({ sessionEnc: bankConnections.sessionEnc }).from(bankConnections).where(eq(bankConnections.userId, userId));
  for (const r of rows) await revokeQuietly(r.sessionEnc);
}
