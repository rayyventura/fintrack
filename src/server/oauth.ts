import "server-only";
import { and, desc, eq, gt, isNull, lt } from "drizzle-orm";
import { getDb } from "./db";
import { oauthClients, oauthCodes, oauthTokens } from "./db/schema";

/**
 * A small OAuth 2.1 authorization server for the MCP connector.
 * Public clients only (no client secrets), PKCE S256 required, short-lived
 * access tokens, rotating refresh tokens. Only token hashes are stored.
 */

export const SCOPE = "fintrack";
const CODE_TTL_MS = 5 * 60 * 1000;
const ACCESS_TTL_S = 60 * 60;
const REFRESH_TTL_MS = 90 * 24 * 60 * 60 * 1000;

function base64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function randomToken(bytes = 32): string {
  return base64url(crypto.getRandomValues(new Uint8Array(bytes)));
}

export async function sha256(input: string): Promise<string> {
  return base64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input))));
}

/** Redirect URIs must be https, or http on localhost for local development tools. */
export function isAllowedRedirectUri(uri: string): boolean {
  try {
    const u = new URL(uri);
    if (u.hash) return false;
    if (u.protocol === "https:") return true;
    return u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1");
  } catch {
    return false;
  }
}

// ---------- Clients ----------

export async function registerClient(input: { redirectUris: string[]; clientName?: string | null }) {
  const clientId = `ftc_${randomToken(18)}`;
  await getDb()
    .insert(oauthClients)
    .values({ clientId, clientName: input.clientName?.slice(0, 100) || null, redirectUris: input.redirectUris });
  return clientId;
}

export async function getClient(clientId: string) {
  const [c] = await getDb().select().from(oauthClients).where(eq(oauthClients.clientId, clientId)).limit(1);
  return c ?? null;
}

// ---------- Authorization codes ----------

export async function createAuthCode(input: { clientId: string; userId: string; redirectUri: string; codeChallenge: string; scope: string }) {
  const code = randomToken(32);
  await getDb()
    .insert(oauthCodes)
    .values({ codeHash: await sha256(code), ...input, expiresAt: new Date(Date.now() + CODE_TTL_MS) });
  return code;
}

export interface TokenResponse {
  access_token: string;
  token_type: "Bearer";
  expires_in: number;
  refresh_token: string;
  scope: string;
}

export class OAuthError extends Error {
  constructor(
    public code: "invalid_request" | "invalid_grant" | "invalid_client" | "unsupported_grant_type" | "invalid_client_metadata" | "invalid_redirect_uri",
    message: string,
  ) {
    super(message);
  }
}

async function issueTokens(grantId: string, clientId: string, userId: string, scope: string): Promise<TokenResponse> {
  const access = randomToken(32);
  const refresh = randomToken(32);
  const now = Date.now();
  await getDb()
    .insert(oauthTokens)
    .values([
      { tokenHash: await sha256(access), kind: "access", grantId, clientId, userId, scope, expiresAt: new Date(now + ACCESS_TTL_S * 1000) },
      { tokenHash: await sha256(refresh), kind: "refresh", grantId, clientId, userId, scope, expiresAt: new Date(now + REFRESH_TTL_MS) },
    ]);
  return { access_token: access, token_type: "Bearer", expires_in: ACCESS_TTL_S, refresh_token: refresh, scope };
}

/** authorization_code grant, with PKCE S256 verification. Codes are single-use. */
export async function exchangeCode(input: { code: string; clientId: string; redirectUri: string; codeVerifier: string }): Promise<TokenResponse> {
  const db = getDb();
  const [row] = await db
    .delete(oauthCodes)
    .where(eq(oauthCodes.codeHash, await sha256(input.code)))
    .returning();
  if (!row || row.expiresAt.getTime() < Date.now()) throw new OAuthError("invalid_grant", "Code is invalid or expired");
  if (row.clientId !== input.clientId) throw new OAuthError("invalid_grant", "Code was issued to another client");
  if (row.redirectUri !== input.redirectUri) throw new OAuthError("invalid_grant", "redirect_uri does not match");
  if (!input.codeVerifier || (await sha256(input.codeVerifier)) !== row.codeChallenge)
    throw new OAuthError("invalid_grant", "PKCE verification failed");
  return issueTokens(crypto.randomUUID(), row.clientId, row.userId, row.scope ?? SCOPE);
}

/** refresh_token grant. The old refresh token is revoked (rotation); reuse revokes the whole grant. */
export async function refreshTokens(input: { refreshToken: string; clientId: string }): Promise<TokenResponse> {
  const db = getDb();
  const [row] = await db
    .select()
    .from(oauthTokens)
    .where(and(eq(oauthTokens.tokenHash, await sha256(input.refreshToken)), eq(oauthTokens.kind, "refresh")))
    .limit(1);
  if (!row || row.clientId !== input.clientId) throw new OAuthError("invalid_grant", "Refresh token is invalid");
  if (row.revokedAt) {
    // A rotated token came back: treat it as stolen and cut off the whole grant.
    await db.update(oauthTokens).set({ revokedAt: new Date() }).where(eq(oauthTokens.grantId, row.grantId));
    throw new OAuthError("invalid_grant", "Refresh token was already used");
  }
  if (row.expiresAt.getTime() < Date.now()) throw new OAuthError("invalid_grant", "Refresh token expired");
  await db.update(oauthTokens).set({ revokedAt: new Date() }).where(eq(oauthTokens.tokenHash, row.tokenHash));
  return issueTokens(row.grantId, row.clientId, row.userId, row.scope ?? SCOPE);
}

/** Resolves a bearer token to the user it acts for, or null. */
export async function verifyAccessToken(token: string): Promise<{ userId: string; clientId: string } | null> {
  if (!token || token.length > 200) return null;
  const db = getDb();
  const hash = await sha256(token);
  const [row] = await db
    .select()
    .from(oauthTokens)
    .where(and(eq(oauthTokens.tokenHash, hash), eq(oauthTokens.kind, "access"), isNull(oauthTokens.revokedAt), gt(oauthTokens.expiresAt, new Date())))
    .limit(1);
  if (!row) return null;
  // Best effort, for the "last used" shown in Settings.
  db.update(oauthTokens).set({ lastUsedAt: new Date() }).where(eq(oauthTokens.tokenHash, hash)).catch(() => {});
  return { userId: row.userId, clientId: row.clientId };
}

// ---------- Connected apps, for Settings ----------

export async function listConnections(userId: string) {
  const rows = await getDb()
    .select({
      grantId: oauthTokens.grantId,
      clientName: oauthClients.clientName,
      createdAt: oauthTokens.createdAt,
      lastUsedAt: oauthTokens.lastUsedAt,
    })
    .from(oauthTokens)
    .innerJoin(oauthClients, eq(oauthClients.clientId, oauthTokens.clientId))
    .where(and(eq(oauthTokens.userId, userId), eq(oauthTokens.kind, "refresh"), isNull(oauthTokens.revokedAt), gt(oauthTokens.expiresAt, new Date())))
    .orderBy(desc(oauthTokens.createdAt));
  return rows;
}

export async function revokeConnection(userId: string, grantId: string) {
  await getDb()
    .update(oauthTokens)
    .set({ revokedAt: new Date() })
    .where(and(eq(oauthTokens.userId, userId), eq(oauthTokens.grantId, grantId), isNull(oauthTokens.revokedAt)));
}

/** Housekeeping: drop expired codes. Cheap, called on each authorize. */
export async function pruneExpiredCodes() {
  await getDb().delete(oauthCodes).where(lt(oauthCodes.expiresAt, new Date()));
}
