import { requireUser } from "@/server/session";
import { MoneyInput } from "@/components/money-input";
import { ledgerBetween, listAccountsWithBalances, listCategories, listDismissedRecurring, listSchedules } from "@/server/queries";
import { confirmRecurring, createSchedule, deleteSchedule, dismissRecurring, setScheduleAutoPost, toggleSchedule } from "@/server/actions/planning";
import { Badge, Card, Empty, Field, Flash, Money, PageHeader, first } from "@/components/ui";
import { CategorySelect } from "@/components/tx-form";
import { CADENCES } from "@/server/db/schema";
import { SubmitButton } from "@/components/submit-button";
import { addDays, addMonths } from "@/domain/dates";
import { detectRecurring, monthlyEquivalent, nextOccurrence } from "@/domain/recurring";
import { merchantKey } from "@/domain/merchant";
import { minorToDecimal } from "@/domain/money";
import { shortDate } from "@/domain/dates";
import { getI18n } from "@/i18n/server";
import { fmt } from "@/i18n/config";

export async function generateMetadata() {
  const { m } = await getI18n();
  return { title: m.nav.recurring };
}

export default async function RecurringPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const { m, intl } = await getI18n();
  const rm = m.recurring;
  const [schedules, dismissed, cats, history, accounts] = await Promise.all([
    listSchedules(user.id),
    listDismissedRecurring(user.id),
    listCategories(user.id, true),
    ledgerBetween(user.id, addMonths(user.today, -13), addDays(user.today, 1)),
    listAccountsWithBalances(user.id, true),
  ]);
  const catName = new Map(cats.map((c) => [c.id, c.name]));
  const confirmedKeys = new Set(schedules.map((s) => s.schedule.merchantKey).filter(Boolean));
  const suggestions = detectRecurring(
    history
      .filter((t) => t.status === "booked" && (t.type === "expense" || t.type === "income"))
      .map((t) => {
        const name = t.merchantName ?? t.description;
        return { merchantKey: merchantKey(name), merchantName: name, amountMinor: t.amountMinor, occurredOn: t.occurredOn, categoryId: t.categoryId, accountId: t.accountId, currency: t.currency };
      }),
  ).filter((s) => !dismissed.has(s.merchantKey) && !confirmedKeys.has(s.merchantKey));

  const active = schedules.filter((s) => s.schedule.isActive && s.schedule.currency === user.currency);
  const monthlyOut = active
    .filter((s) => s.schedule.amountMinor < 0)
    .reduce((sum, s) => sum + monthlyEquivalent(-s.schedule.amountMinor, s.schedule.cadence), 0);
  const monthlyIn = active
    .filter((s) => s.schedule.amountMinor > 0)
    .reduce((sum, s) => sum + monthlyEquivalent(s.schedule.amountMinor, s.schedule.cadence), 0);
  const incomes = schedules.filter((s) => s.schedule.amountMinor > 0);
  const outgoings = schedules.filter((s) => s.schedule.amountMinor < 0);
  const openAccounts = accounts.filter((a) => !a.isArchived);

  const list = (rows: typeof schedules) => (
    <ul className="divide-y divide-line">
      {rows.map(({ schedule: s, categoryName }) => {
        let due = s.nextDueOn;
        while (due < user.today) due = nextOccurrence(due, s.cadence);
        return (
          <li key={s.id} className={`py-3 ${s.isActive ? "" : "opacity-50"}`}>
            <div className="flex items-center gap-3">
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 truncate font-semibold">
                  {s.name}
                  {s.autoPost && <Badge tone="accent">{rm.auto}</Badge>}
                </span>
                <span className="text-xs text-muted">
                  {rm.cadences[s.cadence]}
                  {categoryName ? ` · ${categoryName}` : ""} · {fmt(rm.next, { date: shortDate(due, intl) })}
                </span>
              </span>
              <Money minor={s.amountMinor} currency={s.currency} locale={user.locale} signed colored className="font-semibold" />
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              {s.accountId && (
                <form action={setScheduleAutoPost}>
                  <input type="hidden" name="id" value={s.id} />
                  <input type="hidden" name="autoPost" value={s.autoPost ? "0" : "1"} />
                  <button className="btn btn-secondary btn-sm">{s.autoPost ? rm.autoOff : rm.autoOn}</button>
                </form>
              )}
              <form action={toggleSchedule}>
                <input type="hidden" name="id" value={s.id} />
                <input type="hidden" name="active" value={s.isActive ? "0" : "1"} />
                <button className="btn btn-secondary btn-sm">{s.isActive ? rm.pause : rm.resume}</button>
              </form>
              <form action={deleteSchedule}>
                <input type="hidden" name="id" value={s.id} />
                <button className="btn btn-danger btn-sm">{rm.remove}</button>
              </form>
            </div>
          </li>
        );
      })}
    </ul>
  );

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <PageHeader title={m.nav.recurring} subtitle={rm.subtitle} />
      <Flash error={first(sp.error)} notice={first(sp.notice)} />

      <div className="grid grid-cols-2 gap-3">
        <div className="card !p-4">
          <p className="text-xs font-medium text-muted">{rm.incomePerMonth}</p>
          <p className="mt-1 truncate text-2xl font-bold tracking-tight text-positive">
            <Money minor={monthlyIn} currency={user.currency} locale={user.locale} />
          </p>
        </div>
        <div className="card !p-4">
          <p className="text-xs font-medium text-muted">{rm.perMonth}</p>
          <p className="mt-1 truncate text-2xl font-bold tracking-tight">
            <Money minor={monthlyOut} currency={user.currency} locale={user.locale} />
          </p>
        </div>
      </div>

      <Card title={rm.newTitle}>
        <form action={createSchedule} className="grid gap-3 sm:grid-cols-2">
          <Field label={rm.kind}>
            <select name="kind" className="input" defaultValue={first(sp.kind) === "income" ? "income" : "expense"}>
              <option value="expense">{rm.kinds.expense}</option>
              <option value="income">{rm.kinds.income}</option>
            </select>
          </Field>
          <Field label={rm.name}>
            <input name="name" className="input" placeholder={rm.namePlaceholder} required maxLength={80} />
          </Field>
          <Field label={m.tx.form.amount}>
            <MoneyInput name="amount" currency={user.currency} required />
          </Field>
          <Field label={rm.cadence}>
            <select name="cadence" className="input" defaultValue="monthly">
              {CADENCES.map((c) => <option key={c} value={c}>{rm.cadences[c]}</option>)}
            </select>
          </Field>
          <Field label={rm.firstDate} hint={rm.firstDateHint}>
            <input type="date" name="nextDueOn" defaultValue={user.today} className="input" required />
          </Field>
          <Field label={m.tx.form.account}>
            <select name="accountId" className="input" defaultValue={openAccounts[0]?.id ?? ""}>
              <option value="">{rm.noAccount}</option>
              {openAccounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}
            </select>
          </Field>
          <Field label={m.tx.form.category} className="sm:col-span-2">
            <CategorySelect cats={cats.filter((c) => !c.isArchived)} />
          </Field>
          <label className="flex items-start gap-3 text-sm sm:col-span-2">
            <input type="checkbox" name="autoPost" defaultChecked className="mt-0.5 h-5 w-5 accent-[var(--color-accent)]" />
            <span>
              <span className="block font-medium">{rm.autoPostLabel}</span>
              <span className="text-xs text-muted">{rm.autoPostHint}</span>
            </span>
          </label>
          <div className="sm:col-span-2"><SubmitButton>{rm.create}</SubmitButton></div>
        </form>
      </Card>

      <Card title={rm.incomeTitle}>
        {incomes.length === 0 ? <p className="text-sm text-muted">{rm.noIncome}</p> : list(incomes)}
      </Card>

      <Card title={rm.outgoingsTitle}>
        {outgoings.length === 0 ? <Empty title={rm.emptyTitle}>{rm.emptyBody}</Empty> : list(outgoings)}
      </Card>

      <Card title={rm.suggestions}>
        {suggestions.length === 0 ? (
          <p className="text-sm text-muted">{rm.noSuggestions}</p>
        ) : (
          <ul className="divide-y divide-line">
            {suggestions.map((s) => (
              <li key={s.merchantKey + s.currency} className="py-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{s.merchantName}</span>
                    <span className="text-xs text-muted">
                      <Badge tone="accent">{rm.cadences[s.cadence]}</Badge> {fmt(rm.seen, { n: s.occurrences, date: shortDate(s.lastOn, intl) })}
                      {s.categoryId && catName.get(s.categoryId) ? ` · ${catName.get(s.categoryId)}` : ""}
                    </span>
                  </span>
                  <Money minor={s.typicalAmountMinor} currency={s.currency} locale={user.locale} signed colored className="font-semibold" />
                </div>
                <div className="mt-2 flex gap-2">
                  <form action={confirmRecurring}>
                    <input type="hidden" name="name" value={s.merchantName} />
                    <input type="hidden" name="merchantKey" value={s.merchantKey} />
                    <input type="hidden" name="accountId" value={s.accountId ?? ""} />
                    <input type="hidden" name="categoryId" value={s.categoryId ?? ""} />
                    <input type="hidden" name="amount" value={minorToDecimal(s.typicalAmountMinor)} />
                    <input type="hidden" name="currency" value={s.currency} />
                    <input type="hidden" name="cadence" value={s.cadence} />
                    <input type="hidden" name="nextDueOn" value={s.nextDueOn} />
                    <SubmitButton className="btn btn-primary btn-sm" pendingText="…">{m.txDetail.confirm}</SubmitButton>
                  </form>
                  <form action={dismissRecurring}>
                    <input type="hidden" name="merchantKey" value={s.merchantKey} />
                    <button className="btn btn-secondary btn-sm">{rm.notRecurring}</button>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
