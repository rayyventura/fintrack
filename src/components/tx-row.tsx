import Link from "next/link";
import { Avatar, Badge, Money } from "./ui";
import type { TxListRow } from "@/server/queries";
import { getI18n } from "@/i18n/server";

export async function TxRow({ row, locale, showAccount }: { row: TxListRow; locale: string; showAccount?: boolean }) {
  const { m } = await getI18n();
  const t = row.tx;
  const title = t.merchantName || t.description;
  const isTransfer = t.type === "transfer";
  const subtitle = [
    isTransfer
      ? t.amountMinor < 0
        ? m.tx.transferOut
        : m.tx.transferIn
      : (row.categoryName ?? (t.type === "adjustment" ? m.tx.types.adjustment : m.common.uncategorised)),
    showAccount ? row.accountName : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <li>
      <Link href={`/transactions/${t.id}`} className="-mx-2 flex items-center gap-3 rounded-2xl px-2 py-2.5 transition hover:bg-subtle">
        <Avatar label={title} color={isTransfer ? "#00a3e0" : (row.categoryColor ?? undefined)} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-semibold">{title}</span>
          <span className="flex items-center gap-1.5 truncate text-[13px] text-muted">
            {subtitle}
            {t.status === "pending" && <Badge tone="warning">{m.tx.statuses.pending}</Badge>}
            {t.status === "cancelled" && <Badge>{m.tx.statuses.cancelled}</Badge>}
            {t.categorySource === "suggestion" && <Badge tone="accent">{m.tx.suggested}</Badge>}
          </span>
        </span>
        <span className={`text-right text-[15px] font-semibold ${t.status === "cancelled" ? "text-muted line-through" : ""}`}>
          <Money minor={t.amountMinor} currency={t.currency} locale={locale} signed colored={!isTransfer} />
        </span>
      </Link>
    </li>
  );
}
