import { textMatches, type MatchType } from "./matching";

export interface AliasLike {
  matchType: MatchType;
  pattern: string;
  merchantName: string;
}

const NOISE = [
  /\b(card|cartao|cartão|compra|pagamento|payment|purchase|pos|debit|debito|débito|visa|mastercard|contactless)\b/gi,
  /\b\d{2}[/.-]\d{2}([/.-]\d{2,4})?\b/g, // dates
  /\*+\w*/g, // "AMZN*2K3J4" style references
  /\b[A-Z]{0,3}\d{4,}\w*\b/gi, // long reference numbers
  /\b(lisboa|lisbon|porto|pt|prt|portugal)\b/gi,
  /[#:]/g,
];

/**
 * Turns a raw bank description into a readable merchant name.
 * User aliases win; otherwise noise is stripped heuristically.
 */
export function normalizeMerchant(description: string, aliases: AliasLike[] = []): string {
  for (const a of aliases) {
    if (textMatches(a.matchType, a.pattern, description)) return a.merchantName;
  }
  let s = description;
  for (const re of NOISE) s = s.replace(re, " ");
  s = s.replace(/\s+/g, " ").trim();
  if (!s) return description.trim();
  return s
    .toLowerCase()
    .split(" ")
    .slice(0, 4)
    .map((w) => (w.length <= 2 && w !== "de" ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(" ");
}

/** Stable grouping key for a merchant (used by recurring detection and suggestions). */
export function merchantKey(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}
