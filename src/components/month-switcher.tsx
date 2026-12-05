import Link from "next/link";
import { addMonths, monthKey, monthLabel } from "@/domain/dates";
import { getI18n } from "@/i18n/server";
import { ChevronLeft, ChevronRight } from "./icons";

export async function MonthSwitcher({ month, path, current }: { month: string; path: string; current: string }) {
  const { m, intl } = await getI18n();
  const prev = monthKey(addMonths(`${month}-01`, -1));
  const next = monthKey(addMonths(`${month}-01`, 1));
  return (
    <div className="flex items-center gap-1">
      <Link href={`${path}?month=${prev}`} className="flex h-9 w-9 items-center justify-center rounded-full bg-card" aria-label={m.common.prevMonth}>
        <ChevronLeft width={16} height={16} />
      </Link>
      <span className="min-w-32 text-center text-sm font-semibold">{monthLabel(month, intl)}</span>
      {next <= current ? (
        <Link href={`${path}?month=${next}`} className="flex h-9 w-9 items-center justify-center rounded-full bg-card" aria-label={m.common.nextMonth}>
          <ChevronRight width={16} height={16} />
        </Link>
      ) : (
        <span className="h-9 w-9" />
      )}
    </div>
  );
}

export function parseMonth(v: string | undefined, fallback: string): string {
  return v && /^\d{4}-(0[1-9]|1[0-2])$/.test(v) ? v : fallback;
}
