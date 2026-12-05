/** Minimal RFC 4180 CSV parsing/writing with delimiter detection ("," or ";"). */

export function detectDelimiter(text: string): "," | ";" | "\t" {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  const counts = { ",": 0, ";": 0, "\t": 0 } as Record<string, number>;
  let inQuotes = false;
  for (const ch of firstLine) {
    if (ch === '"') inQuotes = !inQuotes;
    else if (!inQuotes && ch in counts) counts[ch]++;
  }
  const best = (Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? ",") as "," | ";" | "\t";
  return counts[best] > 0 ? best : ",";
}

export function parseCsv(text: string, delimiter = detectDelimiter(text)): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  const src = text.replace(/^﻿/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else field += ch;
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

function escapeCell(v: unknown): string {
  let s = v === null || v === undefined ? "" : String(v);
  // Neutralise spreadsheet formula injection.
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(headers: string[], rows: unknown[][]): string {
  return [headers, ...rows].map((r) => r.map(escapeCell).join(",")).join("\r\n") + "\r\n";
}

export interface ColumnMapping {
  date: number;
  description: number;
  amount?: number; // signed amount column
  debit?: number; // or separate debit/credit columns
  credit?: number;
  status?: number;
}

const DATE_HEADERS = ["date", "data", "started date", "completed date", "booking date", "data movimento", "data valor", "created on"];
const DESC_HEADERS = ["description", "descrição", "descricao", "merchant", "payee", "reference", "details", "narrative"];
const AMOUNT_HEADERS = ["amount", "montante", "valor", "value", "importância", "importancia"];
const DEBIT_HEADERS = ["debit", "débito", "debito", "paid out", "money out"];
const CREDIT_HEADERS = ["credit", "crédito", "credito", "paid in", "money in"];

/** Guesses columns from a header row (Revolut, Wise and most PT bank exports). */
export function guessMapping(header: string[]): ColumnMapping | null {
  const h = header.map((c) => c.trim().toLowerCase());
  const find = (names: string[]) => {
    for (const n of names) {
      const i = h.indexOf(n);
      if (i !== -1) return i;
    }
    for (const n of names) {
      const i = h.findIndex((c) => c.includes(n));
      if (i !== -1) return i;
    }
    return undefined;
  };
  const date = find(DATE_HEADERS);
  const description = find(DESC_HEADERS);
  const amount = find(AMOUNT_HEADERS);
  const debit = find(DEBIT_HEADERS);
  const credit = find(CREDIT_HEADERS);
  const status = h.indexOf("state") !== -1 ? h.indexOf("state") : h.indexOf("status") !== -1 ? h.indexOf("status") : undefined;
  if (date === undefined || description === undefined) return null;
  if (amount === undefined && (debit === undefined || credit === undefined)) return null;
  return { date, description, amount, debit, credit, status };
}

/** Parses common date formats: ISO, ISO datetime, DD/MM/YYYY, DD-MM-YYYY, DD.MM.YYYY. */
export function parseCsvDate(raw: string): string | null {
  const s = raw.trim();
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const dmy = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/);
  if (dmy) {
    const y = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    return `${y}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  }
  return null;
}
