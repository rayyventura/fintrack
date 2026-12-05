import Link from "next/link";
import { Avatar, Badge, Money } from "./ui";
import type { TxListRow } from "@/server/queries";

export function TxRow({ row, locale, showAccount }: { row: TxListRow; locale: string; showAccount?: boolean }) {
  const t = row.tx;
  const title = t.merchantName || t.description;
  const isTransfer = t.type === "transfer";
  const subtitle = [
    isTransfer ? (t.amountMinor < 0 ? "Transfer out" : "Transfer in") : (row.categoryName ?? (t.type === "adjustment" ? "Adjustment" : "Uncategorised")),
    showAccount ? row.accountName : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <li>
      <Link href={`/transactions/${t.id}`} className="-mx-2 flex items-center gap-3 rounded-2xl px-2 py-2.5 transition hover:bg-subtle">
        <Avatar label={title} color={isTransfer ? "#4e5bf2" : (row.categoryColor ?? undefined)} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-semibold">{title}</span>
          <span className="flex items-center gap-1.5 truncate text-[13px] text-muted">
            {subtitle}
            {t.status === "pending" && <Badge tone="warning">Pending</Badge>}
            {t.status === "cancelled" && <Badge>Cancelled</Badge>}
            {t.categorySource === "suggestion" && <Badge tone="accent">Suggested</Badge>}
          </span>
        </span>
        <span className={`text-right text-[15px] font-semibold ${t.status === "cancelled" ? "text-muted line-through" : ""}`}>
          <Money minor={t.amountMinor} currency={t.currency} locale={locale} signed colored={!isTransfer} />
        </span>
      </Link>
    </li>
  );
}
