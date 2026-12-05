/** Money helpers. All amounts are integer minor units (cents). */

export type Minor = number;

/**
 * Parses a user-typed amount into minor units. Accepts "28.50", "28,50",
 * "1.234,56", "1,234.56", "€ 28", "-12.3". Returns null if unparseable.
 */
export function parseAmountToMinor(input: string): Minor | null {
  let s = input.trim().replace(/[€$£\s]/g, "").replace(/(EUR|USD|GBP)/gi, "");
  if (!s) return null;
  let negative = false;
  if (s.startsWith("-")) {
    negative = true;
    s = s.slice(1);
  } else if (s.startsWith("+")) {
    s = s.slice(1);
  }
  if (!/^[\d.,]+$/.test(s)) return null;

  const hasDot = s.includes(".");
  const hasComma = s.includes(",");
  let intPart = s;
  let fracPart = "";
  if (hasDot && hasComma) {
    // Whichever separator comes last is the decimal mark; the other groups thousands.
    const decimal = s.lastIndexOf(".") > s.lastIndexOf(",") ? "." : ",";
    const idx = s.lastIndexOf(decimal);
    intPart = s.slice(0, idx).replace(/[.,]/g, "");
    fracPart = s.slice(idx + 1);
  } else if (hasDot || hasComma) {
    const sep = hasDot ? "." : ",";
    const parts = s.split(sep);
    const last = parts[parts.length - 1];
    if (parts.length > 2 || last.length === 3) {
      // "1.234.567" or "1.234": thousands grouping (cents never have 3 digits).
      if (!parts.slice(1).every((p) => p.length === 3)) return null;
      intPart = parts.join("");
    } else {
      intPart = parts[0];
      fracPart = last;
    }
  }
  if (fracPart.length > 2) return null;
  if (!/^\d*$/.test(intPart) || !/^\d*$/.test(fracPart)) return null;
  if (!intPart && !fracPart) return null;
  const cents = Number(intPart || "0") * 100 + Number((fracPart + "00").slice(0, 2));
  if (!Number.isSafeInteger(cents)) return null;
  return negative ? -cents : cents;
}

export function formatMoney(minor: Minor, currency = "EUR", locale = "pt-PT", opts: { signed?: boolean } = {}): string {
  const fmt = new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    signDisplay: opts.signed ? "exceptZero" : "auto",
  });
  return fmt.format(minor / 100);
}

/** Minor units to a plain decimal string ("-28.50"), for CSV and form defaults. */
export function minorToDecimal(minor: Minor): string {
  const sign = minor < 0 ? "-" : "";
  const abs = Math.abs(minor);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}
