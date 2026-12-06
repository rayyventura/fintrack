import Link from "next/link";
import { requireUser } from "@/server/session";
import { guideProgress, listAccountsWithBalances, listSchedules, recentTransactions } from "@/server/queries";
import { Guide } from "@/components/guide";
import { AskClaude } from "@/components/ask-claude";
import { listConnections } from "@/server/oauth";
import { monthOverview } from "@/server/analytics";
import { quickAddTransaction } from "@/server/actions/transactions";
import { ActionCircle, Avatar, BigMoney, Card, Empty, Flash, Money, Progress, first } from "@/components/ui";
import { TxRow } from "@/components/tx-row";
import { ArrowsIcon, ChevronRight, PlusIcon, TargetIcon, UploadIcon } from "@/components/icons";
import { SubmitButton } from "@/components/submit-button";
import { addDays, monthLabel, shortDate } from "@/domain/dates";
import { nextOccurrence } from "@/domain/recurring";
import { getI18n } from "@/i18n/server";

export default async function Dashboard({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const { m, intl } = await getI18n();
  const h = m.home;
  const month = user.today.slice(0, 7);
  const [accounts, overview, recent, schedules, progress, connections] = await Promise.all([
    listAccountsWithBalances(user.id),
    monthOverview(user.id, month, user.currency),
    recentTransactions(user.id, 8),
    listSchedules(user.id),
    user.guideDismissed ? Promise.resolve(null) : guideProgress(user.id),
    listConnections(user.id),
  ]);
  const guide = progress ? <Guide progress={progress} skipped={user.guideSkipped} m={m.guide} /> : null;
  const home = accounts.filter((a) => a.currency === user.currency);
  const other = accounts.filter((a) => a.currency !== user.currency);
  const total = home.reduce((s, a) => s + a.balance, 0);
  const pending = home.reduce((s, a) => s + a.pending, 0);
  const alerts = overview.budgets.filter((b) => b.progress.state !== "ok");
  const horizon = addDays(user.today, 14);
  const upcoming = schedules
    .filter((s) => s.schedule.isActive)
    .map((s) => {
      let due = s.schedule.nextDueOn;
      while (due < user.today) due = nextOccurrence(due, s.schedule.cadence);
      return { ...s, due };
    })
    .filter((s) => s.due <= horizon)
    .sort((a, b) => a.due.localeCompare(b.due));
  const { summary } = overview;
  const maxCat = overview.byCategory[0]?.amount ?? 1;

  if (accounts.length === 0) {
    return (
      <div className="mx-auto max-w-xl space-y-4">
        <Card className="mt-6">
          <Empty title={h.welcomeTitle} action={<Link href="/accounts" className="btn btn-primary">{h.addAccount}</Link>}>
            {h.welcomeBody}
          </Empty>
        </Card>
        {guide}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Flash error={first(sp.error)} notice={first(sp.notice)} />

      <section className="pb-2 pt-4 text-center">
        <p className="mb-2 text-sm font-medium text-muted">{h.totalBalance} · {user.currency}</p>
        <BigMoney minor={total} currency={user.currency} locale={user.locale} />
        {pending !== 0 && (
          <p className="mt-2 text-xs text-muted">
            <Money minor={pending} currency={user.currency} locale={user.locale} signed /> {h.pending}
          </p>
        )}
        <div className="mt-6 flex justify-center gap-4 sm:gap-6">
          <ActionCircle href="/transactions/new" label={h.actions.add}><PlusIcon /></ActionCircle>
          <ActionCircle href="/transactions/new?type=transfer" label={h.actions.transfer}><ArrowsIcon /></ActionCircle>
          <ActionCircle href="/import" label={h.actions.import}><UploadIcon /></ActionCircle>
          <ActionCircle href="/goals" label={h.actions.goals}><TargetIcon /></ActionCircle>
        </div>
      </section>

      <Card>
        <form action={quickAddTransaction} className="flex flex-col gap-2 sm:flex-row">
          <input type="hidden" name="returnTo" value="/" />
          <input name="text" className="input flex-1" placeholder={h.quickAddPlaceholder} aria-label={m.common.quickAdd} autoComplete="off" required />
          <select name="accountId" className="input sm:w-44" aria-label={m.tx.form.account} defaultValue={home[0]?.id ?? accounts[0]?.id}>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </select>
          <SubmitButton pendingText={m.common.adding}>{m.common.add}</SubmitButton>
        </form>
      </Card>

      <AskClaude m={m.askClaude} connected={connections.length > 0} />

      {guide}

      <div className="grid grid-cols-3 gap-3">
        {[
          { label: h.income, value: summary.income, cls: "text-positive" },
          { label: h.spent, value: summary.spending, cls: "" },
          { label: h.net, value: summary.net, cls: summary.net >= 0 ? "text-positive" : "text-negative" },
        ].map((k) => (
          <div key={k.label} className="card !p-4">
            <p className="text-xs font-medium text-muted">{k.label}</p>
            <p className={`mt-1 truncate text-lg font-bold tracking-tight ${k.cls}`}>
              <Money minor={k.value} currency={user.currency} locale={user.locale} />
            </p>
          </div>
        ))}
      </div>
      <p className="-mt-2 px-1 text-xs text-muted">{monthLabel(month, intl)} · {h.transfersNotCounted}</p>

      {alerts.length > 0 && (
        <Card title={h.budgetAlerts} action={<Link href="/budgets" className="text-sm font-semibold text-accent">{m.common.seeAll}</Link>}>
          <ul className="space-y-3">
            {alerts.map((b) => (
              <li key={b.budget.id}>
                <div className="mb-1.5 flex justify-between text-sm">
                  <span className="font-semibold">{b.categoryName}</span>
                  <span className={b.progress.state === "over" ? "font-semibold text-negative" : "text-muted"}>
                    {b.progress.state === "over" ? `${h.overBy} ` : `${b.progress.pct}% · `}
                    <Money minor={Math.abs(b.progress.remaining)} currency={user.currency} locale={user.locale} />
                    {b.progress.state !== "over" && ` ${h.left}`}
                  </span>
                </div>
                <Progress pct={b.progress.pct} state={b.progress.state} />
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card title={m.nav.accounts} action={<Link href="/accounts" className="text-sm font-semibold text-accent">{h.manage}</Link>}>
        <ul className="divide-y divide-line">
          {[...home, ...other].map((a) => (
            <li key={a.id}>
              <Link href={`/transactions?accountId=${a.id}`} className="flex items-center gap-3 py-2.5">
                <Avatar label={a.name} color="#191c1f" size={36} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-semibold">{a.name}</span>
                  <span className="text-xs text-muted">{m.accounts.types[a.type]} · {a.currency}</span>
                </span>
                <span className="text-[15px] font-semibold"><Money minor={a.balance} currency={a.currency} locale={user.locale} /></span>
                <ChevronRight width={16} height={16} className="text-muted" />
              </Link>
            </li>
          ))}
        </ul>
        {other.length > 0 && <p className="mt-2 text-xs text-muted">{h.otherCurrencies}</p>}
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card title={h.spendingByCategory} action={<Link href="/reports" className="text-sm font-semibold text-accent">{m.nav.reports}</Link>}>
          {overview.byCategory.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted">{h.noSpending}</p>
          ) : (
            <ul className="space-y-3">
              {overview.byCategory.slice(0, 6).map((r) => (
                <li key={r.key}>
                  <div className="mb-1 flex justify-between text-sm">
                    <span className="font-medium">{r.category?.name ?? m.common.uncategorised}</span>
                    <Money minor={r.amount} currency={user.currency} locale={user.locale} className="font-semibold" />
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-subtle">
                    <div className="h-full rounded-full" style={{ width: `${Math.max(3, (r.amount / maxCat) * 100)}%`, background: r.category?.color ?? "#8b93a1" }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title={h.comingUp} action={<Link href="/recurring" className="text-sm font-semibold text-accent">{m.nav.recurring}</Link>}>
          {upcoming.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted">{h.nothingDue}</p>
          ) : (
            <ul className="divide-y divide-line">
              {upcoming.map((s) => (
                <li key={s.schedule.id} className="flex items-center justify-between py-2.5 text-sm">
                  <span>
                    <span className="block font-semibold">{s.schedule.name}</span>
                    <span className="text-xs text-muted">{s.due === user.today ? m.common.today : shortDate(s.due, intl)}</span>
                  </span>
                  <Money minor={s.schedule.amountMinor} currency={s.schedule.currency} locale={user.locale} signed colored className="font-semibold" />
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card title={h.recent} action={<Link href="/transactions" className="text-sm font-semibold text-accent">{m.common.seeAll}</Link>}>
        {recent.length === 0 ? (
          <Empty title={m.transactions.emptyTitle} action={<Link href="/transactions/new" className="btn btn-primary">{h.addOne}</Link>} />
        ) : (
          <ul>{recent.map((r) => <TxRow key={r.tx.id} row={r} locale={user.locale} showAccount />)}</ul>
        )}
      </Card>
    </div>
  );
}
