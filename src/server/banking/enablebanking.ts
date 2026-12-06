import "server-only";
import { createSign } from "node:crypto";
import type { ProviderTransaction } from "@/domain/bank";

/**
 * Minimal Enable Banking API client (https://enablebanking.com/docs/api/reference/).
 * Every request carries a short-lived RS256 JWT signed with the application's
 * private key; the key never leaves the server.
 */
const API = "https://api.enablebanking.com";

export class EnableBankingError extends Error {
  constructor(
    public status: number,
    public body: string,
  ) {
    super(`Enable Banking ${status}: ${body.slice(0, 300)}`);
  }
  /** The bank consent is gone (expired or revoked) and the person has to reconnect. */
  get consentGone(): boolean {
    return this.status === 401 || this.status === 403 || /EXPIRED|REVOKED|CLOSED_SESSION|INVALID_SESSION/i.test(this.body);
  }
}

export function enableBankingConfigured(): boolean {
  return !!(process.env.ENABLE_BANKING_APP_ID && process.env.ENABLE_BANKING_PRIVATE_KEY && process.env.BANK_ENCRYPTION_KEY);
}

/** Accepts the PEM as-is, with literal "\n" escapes (common in env UIs), or base64-encoded. */
function privateKey(): string {
  const raw = process.env.ENABLE_BANKING_PRIVATE_KEY ?? "";
  if (raw.includes("BEGIN")) return raw.replace(/\\n/g, "\n");
  return Buffer.from(raw, "base64").toString("utf8");
}

const b64url = (v: object | Buffer) => (Buffer.isBuffer(v) ? v : Buffer.from(JSON.stringify(v))).toString("base64url");

let cached: { jwt: string; exp: number } | null = null;

function jwt(): string {
  const now = Math.floor(Date.now() / 1000);
  if (cached && cached.exp - 60 > now) return cached.jwt;
  const appId = process.env.ENABLE_BANKING_APP_ID;
  if (!appId) throw new Error("ENABLE_BANKING_APP_ID is not set");
  const exp = now + 3600;
  const header = b64url({ typ: "JWT", alg: "RS256", kid: appId });
  const payload = b64url({ iss: "enablebanking.com", aud: "api.enablebanking.com", iat: now, exp });
  const signer = createSign("RSA-SHA256");
  signer.update(`${header}.${payload}`);
  const sig = signer.sign(privateKey()).toString("base64url");
  cached = { jwt: `${header}.${payload}.${sig}`, exp };
  return cached.jwt;
}

async function call<T>(method: "GET" | "POST" | "DELETE", path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${jwt()}`, "Content-Type": "application/json", Accept: "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  const text = await res.text();
  if (!res.ok) throw new EnableBankingError(res.status, text);
  return (text ? JSON.parse(text) : {}) as T;
}

export interface Aspsp {
  name: string;
  country: string;
  logo?: string;
  psu_types?: string[];
  maximum_consent_validity?: number;
}

export async function listAspsps(country: string): Promise<Aspsp[]> {
  const res = await call<{ aspsps: Aspsp[] }>("GET", `/aspsps?country=${encodeURIComponent(country)}&psu_type=personal`);
  return res.aspsps ?? [];
}

export async function startAuthorization(input: {
  aspsp: { name: string; country: string };
  validUntil: Date;
  redirectUrl: string;
  state: string;
  language?: string;
}): Promise<{ url: string; authorization_id: string }> {
  return call("POST", "/auth", {
    access: { valid_until: input.validUntil.toISOString() },
    aspsp: input.aspsp,
    state: input.state,
    redirect_url: input.redirectUrl,
    psu_type: "personal",
    language: input.language,
  });
}

export interface SessionAccount {
  uid: string;
  account_id?: { iban?: string | null } | null;
  identification_hash?: string | null;
  name?: string | null;
  details?: string | null;
  product?: string | null;
  currency?: string | null;
}

export interface AuthorizedSession {
  session_id: string;
  accounts: SessionAccount[];
  access?: { valid_until?: string | null } | null;
}

export async function createSession(code: string): Promise<AuthorizedSession> {
  return call("POST", "/sessions", { code });
}

export async function deleteSession(sessionId: string): Promise<void> {
  await call("DELETE", `/sessions/${encodeURIComponent(sessionId)}`);
}

/** Fetches every page of transactions from `dateFrom` (inclusive). Capped so a bad loop can't run forever. */
export async function fetchTransactions(accountUid: string, dateFrom: string, maxPages = 20): Promise<ProviderTransaction[]> {
  const out: ProviderTransaction[] = [];
  let continuation: string | undefined;
  for (let page = 0; page < maxPages; page++) {
    const qs = new URLSearchParams({ date_from: dateFrom });
    if (continuation) qs.set("continuation_key", continuation);
    const res = await call<{ transactions?: ProviderTransaction[]; continuation_key?: string | null }>(
      "GET",
      `/accounts/${encodeURIComponent(accountUid)}/transactions?${qs}`,
    );
    out.push(...(res.transactions ?? []));
    if (!res.continuation_key) break;
    continuation = res.continuation_key;
  }
  return out;
}
