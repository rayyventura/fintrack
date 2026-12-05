import { normalizeText } from "./matching";
import { daysBetween } from "./dates";
import type { Minor } from "./money";

/**
 * Deterministic identity for an imported row, so re-importing the same file
 * never creates duplicates. Same-day identical rows are disambiguated by an
 * occurrence index within the file.
 */
export async function importHash(parts: {
  accountId: string;
  occurredOn: string;
  amountMinor: Minor;
  description: string;
  occurrence: number;
}): Promise<string> {
  const payload = [parts.accountId, parts.occurredOn, parts.amountMinor, normalizeText(parts.description), parts.occurrence].join("|");
  const bytes = new TextEncoder().encode(payload);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export interface MatchCandidate {
  id: string;
  accountId: string;
  amountMinor: Minor;
  currency: string;
  occurredOn: string;
  description: string;
  merchantName?: string | null;
  isManual: boolean;
}

/**
 * Fallback matching for when no provider ID exists: same account, amount and
 * currency, dates within `toleranceDays`, scored by description similarity.
 */
export function findLikelyMatch(
  incoming: Omit<MatchCandidate, "id" | "isManual">,
  existing: MatchCandidate[],
  toleranceDays = 3,
): MatchCandidate | null {
  let best: { c: MatchCandidate; score: number } | null = null;
  for (const c of existing) {
    if (c.accountId !== incoming.accountId || c.amountMinor !== incoming.amountMinor || c.currency !== incoming.currency) continue;
    const gap = Math.abs(daysBetween(c.occurredOn, incoming.occurredOn));
    if (gap > toleranceDays) continue;
    const sim = tokenSimilarity(`${c.description} ${c.merchantName ?? ""}`, `${incoming.description} ${incoming.merchantName ?? ""}`);
    const score = (toleranceDays - gap + 1) + sim * 3 + (c.isManual ? 1 : 0);
    if (!best || score > best.score) best = { c, score };
  }
  return best?.c ?? null;
}

export function tokenSimilarity(a: string, b: string): number {
  const ta = new Set(normalizeText(a).split(/[^a-z0-9]+/).filter((w) => w.length > 1));
  const tb = new Set(normalizeText(b).split(/[^a-z0-9]+/).filter((w) => w.length > 1));
  if (!ta.size || !tb.size) return 0;
  let inter = 0;
  for (const w of ta) if (tb.has(w)) inter++;
  return inter / Math.min(ta.size, tb.size);
}
