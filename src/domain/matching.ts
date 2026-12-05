/** Shared text matching used by categorisation rules and merchant aliases. */
export type MatchType = "contains" | "equals" | "starts_with" | "regex";

export function normalizeText(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

const MAX_REGEX_LENGTH = 200;

export function isValidPattern(matchType: MatchType, pattern: string): boolean {
  if (!pattern.trim()) return false;
  if (matchType !== "regex") return true;
  if (pattern.length > MAX_REGEX_LENGTH) return false;
  try {
    new RegExp(pattern, "i");
    return true;
  } catch {
    return false;
  }
}

export function textMatches(matchType: MatchType, pattern: string, text: string | null | undefined): boolean {
  if (!text) return false;
  if (matchType === "regex") {
    if (!isValidPattern("regex", pattern)) return false;
    try {
      return new RegExp(pattern, "i").test(text);
    } catch {
      return false;
    }
  }
  const t = normalizeText(text);
  const p = normalizeText(pattern);
  if (!p) return false;
  switch (matchType) {
    case "contains":
      return t.includes(p);
    case "equals":
      return t === p;
    case "starts_with":
      return t.startsWith(p);
  }
}
