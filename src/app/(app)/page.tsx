import Link from "next/link";
import { requireUser } from "@/server/session";
import { listAccountsWithBalances, listSchedules, recentTransactions } from "@/server/queries";
import { monthOverview } from "@/server/analytics";
import { quickAddTransaction } from "@/server/actions/transactions";
import { ActionCircle, Avatar, BigMoney, Card, Empty, Flash, Money, Progress, first } from "@/components/ui";
import { TxRow } from "@/components/tx-row";
import { ArrowsIcon, ChevronRight, PlusIcon, TargetIcon, UploadIcon } from "@/components/icons";
import { SubmitButton } from "@/components/submit-button";
import { addDays, monthLabel } from "@/domain/dates";
import { nextOccurrence } from "@/domain/recurring";

export default async function Dashboard({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const month = user.today.slice(0, 7);
  const [accounts, overview, recent, schedules] = await Promise.all([
    listAccountsWithBalances(user.id),
    monthOverview(user.id, month, user.currency),
    recentTransactions(user.id, 8),
    listSchedules(user.id),
  ]);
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
      <div className="mx-auto max-w-xl">
        <Card className="mt-6">
          <Empty title="Welcome! Let's add your first account" action={<Link href="/accounts" className="btn btn-primary">Add an account</Link>}>
            Start with your current account, cash, or savings. Add the balance it has today as the opening balance.
          </Empty>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Flash error={first(sp.error)} notice={first(sp.notice)} />

      <section className="pb-2 pt-4 text-center">
        <p className="mb-2 text-sm font-medium text-muted">Total balance · {user.currency}</p>
        <BigMoney minor={total} currency={user.currency} locale={user.locale} />
        {pending !== 0 && (
          <p className="mt-2 text-xs text-muted">
            <Money minor={pending} currency={user.currency} locale={user.locale} signed /> pending
          </p>
        )}
        <div className="mt-6 flex justify-center gap-4 sm:gap-6">
          <ActionCircle href="/transactions/new" label="Add"><PlusIcon /></ActionCircle>
          <ActionCircle href="/transactions/new?type=transfer" label="Transfer"><ArrowsIcon /></ActionCircle>
          <ActionCircle href="/import" label="Import"><UploadIcon /></ActionCircle>
          <ActionCircle href="/goals" label="Goals"><TargetIcon /></ActionCircle>
        </div>
      </section>

      <Card>
        <form action={quickAddTransaction} className="flex flex-col gap-2 sm:flex-row">
          <input type="hidden" name="returnTo" value="/" />
          <input name="text" className="input flex-1" placeholder="Quick add: Dinner, €28.50, yesterday" aria-label="Quick add" autoComplete="off" required />
          <select name="accountId" className="input sm:w-44" aria-label="Account" defaultValue={home[0]?.id ?? accounts[0]?.id}>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </select>
          <SubmitButton pendingText="Adding…">Add</SubmitButton>
        </form>
      </Card>

      <div className="grid grid-cols-3 gap-3">
        {[
          { label: "Income", value: summary.income, cls: "text-positive" },
          { label: "Spent", value: summary.spending, cls: "" },
          { label: "Net", value: summary.net, cls: summary.net >= 0 ? "text-positive" : "text-negative" },
        ].map((k) => (
          <div key={k.label} className="card !p-4">
            <p className="text-xs font-medium text-muted">{k.label}</p>
            <p className={`mt-1 truncate text-lg font-bold tracking-tight ${k.cls}`}>
              <Money minor={k.value} currency={user.currency} locale={user.locale} />
            </p>
          </div>
        ))}
      </div>
      <p className="-mt-2 px-1 text-xs text-muted">{monthLabel(month)} · transfers between your accounts aren't counted</p>

      {alerts.length > 0 && (
        <Card title="Budget alerts" action={<Link href="/budgets" className="text-sm font-semibold text-accent">See all</Link>}>
          <ul className="space-y-3">
            {alerts.map((b) => (
              <li key={b.budget.id}>
                <div className="mb-1.5 flex justify-between text-sm">
                  <span className="font-semibold">{b.categoryName}</span>
                  <span className={b.progress.state === "over" ? "font-semibold text-negative" : "text-muted"}>
                    {b.progress.state === "over" ? "Over by " : `${b.progress.pct}% · `}
                    <Money minor={Math.abs(b.progress.remaining)} currency={user.currency} locale={user.locale} />
                    {b.progress.state !== "over" && " left"}
                  </span>
                </div>
                <Progress pct={b.progress.pct} state={b.progress.state} />
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card title="Accounts" action={<Link href="/accounts" className="text-sm font-semibold text-accent">Manage</Link>}>
        <ul className="divide-y divide-line">
          {[...home, ...other].map((a) => (
            <li key={a.id}>
              <Link href={`/transactions?accountId=${a.id}`} className="flex items-center gap-3 py-2.5">
                <Avatar label={a.name} color="#191c1f" size={36} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-semibold">{a.name}</span>
                  <span className="text-xs capitalize text-muted">{a.type} · {a.currency}</span>
                </span>
                <span className="text-[15px] font-semibold"><Money minor={a.balance} currency={a.currency} locale={user.locale} /></span>
                <ChevronRight width={16} height={16} className="text-muted" />
              </Link>
            </li>
          ))}
        </ul>
        {other.length > 0 && <p className="mt-2 text-xs text-muted">Accounts in other currencies aren't included in the total.</p>}
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Spending by category" action={<Link href="/reports" className="text-sm font-semibold text-accent">Reports</Link>}>
          {overview.byCategory.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted">No spending yet this month.</p>
          ) : (
            <ul className="space-y-3">
              {overview.byCategory.slice(0, 6).map((r) => (
                <li key={r.key}>
                  <div className="mb-1 flex justify-between text-sm">
                    <span className="font-medium">{r.category?.name ?? "Uncategorised"}</span>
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

        <Card title="Coming up" action={<Link href="/recurring" className="text-sm font-semibold text-accent">Recurring</Link>}>
          {upcoming.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted">Nothing due in the next 2 weeks.</p>
          ) : (
            <ul className="divide-y divide-line">
              {upcoming.map((s) => (
                <li key={s.schedule.id} className="flex items-center justify-between py-2.5 text-sm">
                  <span>
                    <span className="block font-semibold">{s.schedule.name}</span>
                    <span className="text-xs text-muted">{s.due === user.today ? "Today" : s.due}</span>
                  </span>
                  <Money minor={s.schedule.amountMinor} currency={s.schedule.currency} locale={user.locale} signed colored className="font-semibold" />
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card title="Recent" action={<Link href="/transactions" className="text-sm font-semibold text-accent">See all</Link>}>
        {recent.length === 0 ? (
          <Empty title="No transactions yet" action={<Link href="/transactions/new" className="btn btn-primary">Add one</Link>} />
        ) : (
          <ul>{recent.map((r) => <TxRow key={r.tx.id} row={r} locale={user.locale} showAccount />)}</ul>
        )}
      </Card>
    </div>
  );
}
