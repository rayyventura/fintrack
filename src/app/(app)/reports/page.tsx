import Link from "next/link";
import { requireUser } from "@/server/session";
import { monthOverview, monthlyTrend } from "@/server/analytics";
import { Card, Money, PageHeader, first } from "@/components/ui";
import { MonthSwitcher, parseMonth } from "@/components/month-switcher";
import { spendingBy, type LedgerTx } from "@/domain/ledger";
import { addDays, monthRange, shortMonthLabel } from "@/domain/dates";
import { getI18n } from "@/i18n/server";
import { fmt as tpl } from "@/i18n/config";
import { formatMoney } from "@/domain/money";

export async function generateMetadata() {
  const { m } = await getI18n();
  return { title: m.nav.reports };
}

export default async function ReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const { m: msg, intl } = await getI18n();
  const rp = msg.reports;
  const current = user.today.slice(0, 7);
  const month = parseMonth(first(sp.month), current);
  const [overview, trend] = await Promise.all([monthOverview(user.id, month, user.currency), monthlyTrend(user.id, month, 6, user.currency)]);
  const { summary, byCategory } = overview;
  const byMerchant = spendingBy(overview.txs as LedgerTx[], (t) => t.merchantName ?? t.description, user.currency).slice(0, 10);
  const maxTrend = Math.max(1, ...trend.flatMap((t) => [t.income, t.spending]));
  const maxCat = byCategory[0]?.amount ?? 1;
  const savingsRate = summary.income > 0 ? Math.round((summary.net / summary.income) * 100) : null;
  const fmt = (m: number) => formatMoney(m, user.currency, user.locale);
  const start = `${month}-01`;
  const end = addDays(monthRange(month).end, -1);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <PageHeader title={msg.nav.reports} action={<MonthSwitcher month={month} path="/reports" current={current} />} />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { l: msg.home.income, v: fmt(summary.income), c: "text-positive" },
          { l: msg.home.spent, v: fmt(summary.spending), c: "" },
          { l: msg.home.net, v: fmt(summary.net), c: summary.net >= 0 ? "text-positive" : "text-negative" },
          { l: rp.savingsRate, v: savingsRate === null ? "–" : `${savingsRate}%`, c: "" },
        ].map((k) => (
          <div key={k.l} className="card !p-4">
            <p className="text-xs font-medium text-muted">{k.l}</p>
            <p className={`mt-1 truncate text-lg font-bold tracking-tight ${k.c}`}>{k.v}</p>
          </div>
        ))}
      </div>
      {summary.pendingOut > 0 && (
        <p className="px-1 text-xs text-muted">{tpl(rp.pendingNote, { amount: fmt(summary.pendingOut) })}</p>
      )}

      <Card title={rp.trendTitle}>
        <div className="flex h-48 items-end gap-3" role="img" aria-label={rp.trendAria}>
          {trend.map((t) => (
            <Link key={t.month} href={`/reports?month=${t.month}`} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
              <div className="flex h-full w-full items-end justify-center gap-1">
                <div className="w-1/3 rounded-t-md bg-positive/80" style={{ height: `${(t.income / maxTrend) * 100}%` }} title={`${msg.home.income} ${fmt(t.income)}`} />
                <div className={`w-1/3 rounded-t-md ${t.month === month ? "bg-accent" : "bg-ink/25"}`} style={{ height: `${(t.spending / maxTrend) * 100}%` }} title={`${msg.home.spent} ${fmt(t.spending)}`} />
              </div>
              <span className={`text-[11px] ${t.month === month ? "font-bold" : "text-muted"}`}>{shortMonthLabel(t.month, intl)}</span>
            </Link>
          ))}
        </div>
        <div className="mt-3 flex gap-4 text-xs text-muted">
          <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-positive/80" /> {msg.home.income}</span>
          <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-accent" /> {rp.spending}</span>
        </div>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card title={msg.budgets.byCategory}>
          {byCategory.length === 0 ? (
            <p className="text-sm text-muted">{rp.noSpending}</p>
          ) : (
            <ul className="space-y-3">
              {byCategory.map((r) => (
                <li key={r.key}>
                  <Link href={`/transactions?${new URLSearchParams({ categoryId: r.category?.id ?? "none", from: start, to: end })}`} className="block">
                    <div className="mb-1 flex justify-between text-sm">
                      <span className="font-medium">{r.category?.name ?? msg.common.uncategorised}</span>
                      <span className="font-semibold"><Money minor={r.amount} currency={user.currency} locale={user.locale} /></span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-subtle">
                      <div className="h-full rounded-full" style={{ width: `${Math.max(3, (r.amount / maxCat) * 100)}%`, background: r.category?.color ?? "#8b93a1" }} />
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title={rp.topMerchants}>
          {byMerchant.length === 0 ? (
            <p className="text-sm text-muted">{rp.noSpending}</p>
          ) : (
            <ol className="divide-y divide-line">
              {byMerchant.map((r, i) => (
                <li key={r.key} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <span className="truncate"><span className="mr-2 text-muted">{i + 1}</span>{r.key}</span>
                  <Money minor={r.amount} currency={user.currency} locale={user.locale} className="font-semibold" />
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>
      <p className="px-1 text-xs text-muted">
        {tpl(rp.footnote, { currency: user.currency })}
      </p>
    </div>
  );
}
