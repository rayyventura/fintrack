import { requireUser } from "@/server/session";
import { ledgerBetween, listCategories, listDismissedRecurring, listSchedules } from "@/server/queries";
import { confirmRecurring, deleteSchedule, dismissRecurring, toggleSchedule } from "@/server/actions/planning";
import { Badge, Card, Empty, Flash, Money, PageHeader, first } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { addDays, addMonths } from "@/domain/dates";
import { detectRecurring, monthlyEquivalent, nextOccurrence } from "@/domain/recurring";
import { merchantKey } from "@/domain/merchant";
import { minorToDecimal } from "@/domain/money";

export const metadata = { title: "Recurring" };

export default async function RecurringPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const [schedules, dismissed, cats, history] = await Promise.all([
    listSchedules(user.id),
    listDismissedRecurring(user.id),
    listCategories(user.id, true),
    ledgerBetween(user.id, addMonths(user.today, -13), addDays(user.today, 1)),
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

  const active = schedules.filter((s) => s.schedule.isActive);
  const monthlyOut = active
    .filter((s) => s.schedule.amountMinor < 0 && s.schedule.currency === user.currency)
    .reduce((sum, s) => sum + monthlyEquivalent(-s.schedule.amountMinor, s.schedule.cadence), 0);

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <PageHeader title="Recurring" subtitle="Subscriptions and regular bills. These are reminders, not transactions." />
      <Flash error={first(sp.error)} notice={first(sp.notice)} />

      <Card>
        <p className="text-sm text-muted">Regular outgoings, per month</p>
        <p className="text-3xl font-bold tracking-tight"><Money minor={monthlyOut} currency={user.currency} locale={user.locale} /></p>
      </Card>

      <Card title="Your recurring payments">
        {schedules.length === 0 ? (
          <Empty title="None confirmed yet">Confirm a suggestion below once we've spotted a pattern in your transactions.</Empty>
        ) : (
          <ul className="divide-y divide-line">
            {schedules.map(({ schedule: s, categoryName }) => {
              let due = s.nextDueOn;
              while (due < user.today) due = nextOccurrence(due, s.cadence);
              return (
                <li key={s.id} className={`flex items-center gap-3 py-3 ${s.isActive ? "" : "opacity-50"}`}>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{s.name}</span>
                    <span className="text-xs capitalize text-muted">{s.cadence}{categoryName ? ` · ${categoryName}` : ""} · next {due}</span>
                  </span>
                  <Money minor={s.amountMinor} currency={s.currency} locale={user.locale} signed colored className="font-semibold" />
                  <form action={toggleSchedule}>
                    <input type="hidden" name="id" value={s.id} />
                    <input type="hidden" name="active" value={s.isActive ? "0" : "1"} />
                    <button className="btn btn-secondary btn-sm">{s.isActive ? "Pause" : "Resume"}</button>
                  </form>
                  <form action={deleteSchedule}>
                    <input type="hidden" name="id" value={s.id} />
                    <button className="btn btn-danger btn-sm" aria-label="Remove">✕</button>
                  </form>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <Card title="Suggestions">
        {suggestions.length === 0 ? (
          <p className="text-sm text-muted">No new patterns found. We look for the same merchant at a regular interval with a similar amount, at least 3 times.</p>
        ) : (
          <ul className="divide-y divide-line">
            {suggestions.map((s) => (
              <li key={s.merchantKey + s.currency} className="py-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{s.merchantName}</span>
                    <span className="text-xs text-muted">
                      <Badge tone="accent">{s.cadence}</Badge> seen {s.occurrences}× · last {s.lastOn}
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
                    <SubmitButton className="btn btn-primary btn-sm" pendingText="…">Confirm</SubmitButton>
                  </form>
                  <form action={dismissRecurring}>
                    <input type="hidden" name="merchantKey" value={s.merchantKey} />
                    <button className="btn btn-secondary btn-sm">Not recurring</button>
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
