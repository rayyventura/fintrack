/**
 * As-you-type money mask. Keeps digits, one decimal mark and at most two decimals,
 * and groups thousands, e.g. "1234,5" → "1.234,5" (pt) or "1234.5" → "1,234.5" (en).
 * The output always parses back with parseAmountToMinor.
 */
export interface NumberSeparators {
  decimal: string; // "," or "."
  group: string; // ".", ",", " " or " "
}

const MAX_INT_DIGITS = 12;

export function separatorsFor(locale: string): NumberSeparators {
  const parts = new Intl.NumberFormat(locale).formatToParts(1234567.5);
  const decimal = parts.find((p) => p.type === "decimal")?.value ?? ",";
  const group = parts.find((p) => p.type === "group")?.value ?? ".";
  return { decimal, group };
}

function groupDigits(int: string, group: string): string {
  return int.replace(/\B(?=(\d{3})+(?!\d))/g, group);
}

export function maskMoney(raw: string, sep: NumberSeparators, allowNegative = false): string {
  let s = raw.replace(/[^\d.,\-]/g, "");
  const negative = allowNegative && s.trimStart().startsWith("-");
  s = s.replace(/-/g, "");
  // The user may reach for either key as the decimal mark: "12." in Portuguese means "12,".
  const other = sep.decimal === "," ? "." : ",";
  if (!s.includes(sep.decimal)) {
    const i = s.lastIndexOf(other);
    if (i !== -1 && s.length - i - 1 <= 2 && s.split(other).length === 2) s = s.slice(0, i) + sep.decimal + s.slice(i + 1);
  }
  // Group marks are ours, not the user's: drop them. Spaces were dropped above.
  s = s.split(other).join("");
  const idx = s.indexOf(sep.decimal);
  let int = (idx === -1 ? s : s.slice(0, idx)).replace(/\D/g, "");
  const frac = idx === -1 ? null : s.slice(idx + 1).replace(/\D/g, "").slice(0, 2);
  int = int.replace(/^0+(?=\d)/, "").slice(0, MAX_INT_DIGITS);
  if (!int && frac !== null) int = "0";
  if (!int && frac === null) return negative ? "-" : "";
  return `${negative ? "-" : ""}${groupDigits(int, sep.group)}${frac === null ? "" : sep.decimal + frac}`;
}

/** Formats stored minor units for an input's initial value, e.g. 123456 → "1.234,56". */
export function minorToMasked(minor: number, sep: NumberSeparators): string {
  const neg = minor < 0;
  const abs = Math.abs(minor);
  const int = groupDigits(String(Math.floor(abs / 100)), sep.group);
  return `${neg ? "-" : ""}${int}${sep.decimal}${String(abs % 100).padStart(2, "0")}`;
}
