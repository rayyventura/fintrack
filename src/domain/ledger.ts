/**
 * Financial rules (see README "Financial rules"):
 *  1. Expenses: booked outflows to external parties (type "expense").
 *  2. Income: booked inflows from external parties (type "income").
 *  3. Transfers between own accounts are excluded from income and spending.
 *     Credit card repayments are transfers; the card purchase is the expense.
 *  4. Refunds reduce spending in their category.
 *  5. Pending transactions are shown separately and never mixed into booked totals.
 *  6. Adjustments and opening balances affect balances only, never income/spending.
 *  7. Amounts are only summed within a single currency.
 */
import type { Minor } from "./money";

export type TxType = "income" | "expense" | "transfer" | "refund" | "adjustment";
export type TxStatus = "pending" | "booked" | "cancelled";

export interface LedgerTx {
  type: TxType;
  status: TxStatus;
  amountMinor: Minor; // signed from the account's perspective
  currency: string;
  categoryId?: string | null;
  merchantName?: string | null;
  description?: string;
  occurredOn: string;
  accountId?: string;
}

/** Sign an unsigned user-entered amount according to the transaction type. */
export function signedAmount(type: TxType, absMinor: Minor, direction: "in" | "out" = "out"): Minor {
  const abs = Math.abs(absMinor);
  switch (type) {
    case "expense":
      return -abs;
    case "income":
    case "refund":
      return abs;
    case "transfer":
    case "adjustment":
      return direction === "in" ? abs : -abs;
  }
}

export function countsInSpending(tx: LedgerTx): boolean {
  return tx.status === "booked" && (tx.type === "expense" || tx.type === "refund");
}

export function countsInIncome(tx: LedgerTx): boolean {
  return tx.status === "booked" && tx.type === "income";
}

export interface CashFlowSummary {
  income: Minor;
  spending: Minor; // positive number = money spent (net of refunds)
  net: Minor;
  pendingOut: Minor; // positive, pending expenses not in totals
  pendingIn: Minor;
}

export function summarize(txs: LedgerTx[], currency = "EUR"): CashFlowSummary {
  let income = 0;
  let spending = 0;
  let pendingOut = 0;
  let pendingIn = 0;
  for (const tx of txs) {
    if (tx.currency !== currency) continue;
    if (countsInIncome(tx)) income += tx.amountMinor;
    else if (countsInSpending(tx)) spending -= tx.amountMinor;
    else if (tx.status === "pending" && tx.type !== "transfer") {
      if (tx.amountMinor < 0) pendingOut -= tx.amountMinor;
      else pendingIn += tx.amountMinor;
    }
  }
  return { income, spending, net: income - spending, pendingOut, pendingIn };
}

/** Spending per key (category, merchant, month...). Refunds net against their key. */
export function spendingBy(txs: LedgerTx[], key: (tx: LedgerTx) => string | null | undefined, currency = "EUR") {
  const map = new Map<string, Minor>();
  for (const tx of txs) {
    if (tx.currency !== currency || !countsInSpending(tx)) continue;
    const k = key(tx) ?? "__none__";
    map.set(k, (map.get(k) ?? 0) - tx.amountMinor);
  }
  return [...map.entries()]
    .map(([k, amount]) => ({ key: k, amount }))
    .filter((r) => r.amount !== 0)
    .sort((a, b) => b.amount - a.amount);
}

export interface AccountBalance {
  booked: Minor;
  pending: Minor;
  available: Minor; // booked + pending
}

/** Opening balance + booked movements. Cancelled ignored; pending reported separately. */
export function accountBalance(openingMinor: Minor, txs: Pick<LedgerTx, "status" | "amountMinor">[]): AccountBalance {
  let booked = openingMinor;
  let pending = 0;
  for (const tx of txs) {
    if (tx.status === "booked") booked += tx.amountMinor;
    else if (tx.status === "pending") pending += tx.amountMinor;
  }
  return { booked, pending, available: booked + pending };
}

/** A transfer group is valid when it nets to zero (same currency) or spans two currencies. */
export function isBalancedTransfer(legs: Pick<LedgerTx, "amountMinor" | "currency">[]): boolean {
  if (legs.length !== 2) return false;
  const [a, b] = legs;
  if (Math.sign(a.amountMinor) === Math.sign(b.amountMinor)) return false;
  return a.currency !== b.currency || a.amountMinor + b.amountMinor === 0;
}
