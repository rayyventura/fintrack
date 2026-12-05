import { addDays, isValidIsoDate } from "./dates";
import { parseAmountToMinor, type Minor } from "./money";

export interface QuickEntry {
  description: string;
  amountMinor: Minor; // unsigned
  type: "expense" | "income";
  occurredOn: string;
}

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const WEEKDAYS_PT = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const INCOME_WORDS = /\b(salary|salário|salario|income|refund received|paid me|received|recebi|freelance|invoice paid)\b/i;

function parseDateToken(token: string, today: string): string | null {
  const t = token.trim().toLowerCase();
  if (t === "today" || t === "hoje") return today;
  if (t === "yesterday" || t === "ontem") return addDays(today, -1);
  if (t === "anteontem") return addDays(today, -2);
  const ago = t.match(/^(\d{1,3})\s*(days?|dias?)\s*(ago|atrás|atras)?$/);
  if (ago) return addDays(today, -Number(ago[1]));
  const wd = t.replace(/^(last|on)\s+/, "").replace(/-feira$/, "");
  let idx = WEEKDAYS.indexOf(wd);
  if (idx === -1) idx = WEEKDAYS_PT.indexOf(wd);
  if (idx !== -1) {
    const todayIdx = new Date(`${today}T00:00:00Z`).getUTCDay();
    let diff = (todayIdx - idx + 7) % 7;
    if (diff === 0) diff = 7;
    return addDays(today, -diff);
  }
  if (isValidIsoDate(t)) return t;
  const dm = t.match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?$/);
  if (dm) {
    const year = dm[3] ? (dm[3].length === 2 ? `20${dm[3]}` : dm[3]) : today.slice(0, 4);
    const iso = `${year}-${dm[2].padStart(2, "0")}-${dm[1].padStart(2, "0")}`;
    if (isValidIsoDate(iso)) return iso;
  }
  return null;
}

/**
 * Parses quick entries like "Dinner, €28.50, yesterday", "Uber 12,40",
 * "+1500 salary", "Groceries €54 on monday". Returns null if no amount found.
 */
export function parseQuickEntry(input: string, today: string, fallbackDescription = "Quick entry"): QuickEntry | null {
  const text = input.trim();
  if (!text) return null;

  const parts = text.includes(",") && /,\s/.test(text) ? text.split(/,\s+/) : [text];
  let amountMinor: Minor | null = null;
  let sign = 0;
  let occurredOn: string | null = null;
  const descParts: string[] = [];

  const amountRe = /([+-])?\s*(?:€|eur\s*)?\s*(\d[\d.,]*)\s*(?:€|eur)?/i;
  const dateRe =
    /\b(today|hoje|yesterday|ontem|anteontem|\d{1,3}\s*(?:days?|dias?)\s*(?:ago|atr[aá]s)?|(?:last |on )?(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)|(?:domingo|segunda|ter[cç]a|quarta|quinta|sexta|s[aá]bado)(?:-feira)?|\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)\b/i;

  for (let part of parts) {
    if (!occurredOn) {
      const dm = part.match(dateRe);
      if (dm) {
        const d = parseDateToken(dm[0], today);
        if (d) {
          occurredOn = d;
          part = part.replace(dm[0], " ");
        }
      }
    }
    if (amountMinor === null) {
      const am = part.match(amountRe);
      if (am && /\d/.test(am[2])) {
        const parsed = parseAmountToMinor(am[2].replace(/[.,]$/, ""));
        if (parsed !== null && parsed > 0) {
          amountMinor = parsed;
          sign = am[1] === "+" ? 1 : am[1] === "-" ? -1 : 0;
          part = part.replace(am[0], " ");
        }
      }
    }
    const rest = part.replace(/\s+/g, " ").replace(/^(on|em|no|na)\s+|\s+(on|em|no|na)$/i, "").trim();
    if (rest) descParts.push(rest);
  }

  if (amountMinor === null) return null;
  const description = descParts.join(", ").trim() || fallbackDescription;
  const type = sign > 0 || (sign === 0 && INCOME_WORDS.test(description)) ? "income" : "expense";
  return { description: description.charAt(0).toUpperCase() + description.slice(1), amountMinor, type, occurredOn: occurredOn ?? today };
}
