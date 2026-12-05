/** Date helpers working on ISO calendar dates ("YYYY-MM-DD"). */

export function todayIn(timeZone = "Europe/Lisbon", now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Adds calendar months, clamping the day (Jan 31 + 1 month = Feb 28/29). */
export function addMonths(iso: string, months: number): string {
  const [y, m, day] = iso.split("-").map(Number);
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay));
  return target.toISOString().slice(0, 10);
}

export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

/** "2026-12" for a date. */
export function monthKey(iso: string): string {
  return iso.slice(0, 7);
}

/** Inclusive start, exclusive end for a "YYYY-MM" month. */
export function monthRange(month: string): { start: string; end: string } {
  const start = `${month}-01`;
  return { start, end: addMonths(start, 1) };
}

export function isValidIsoDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function formatDateLabel(
  iso: string,
  today: string,
  locale = "en-GB",
  labels: { today: string; yesterday: string } = { today: "Today", yesterday: "Yesterday" },
): string {
  if (iso === today) return labels.today;
  if (iso === addDays(today, -1)) return labels.yesterday;
  const d = new Date(`${iso}T00:00:00Z`);
  const sameYear = iso.slice(0, 4) === today.slice(0, 4);
  return new Intl.DateTimeFormat(locale, {
    timeZone: "UTC",
    weekday: sameYear ? "short" : undefined,
    day: "numeric",
    month: "long",
    year: sameYear ? undefined : "numeric",
  }).format(d);
}

export function monthLabel(month: string, locale = "en-GB"): string {
  const label = new Intl.DateTimeFormat(locale, { timeZone: "UTC", month: "long", year: "numeric" }).format(
    new Date(`${month}-01T00:00:00Z`),
  );
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/** Short month name ("Dec", "dez"), for chart axes. */
export function shortMonthLabel(month: string, locale = "en-GB"): string {
  const label = new Intl.DateTimeFormat(locale, { timeZone: "UTC", month: "short" }).format(new Date(`${month}-01T00:00:00Z`));
  return label.replace(".", "");
}

/** Compact date for lists: "5 dez 2026" / "5 Dec 2026". */
export function shortDate(iso: string, locale = "en-GB"): string {
  const [y, m, d] = iso.split("-");
  return `${Number(d)} ${shortMonthLabel(`${y}-${m}`, locale)} ${y}`;
}
