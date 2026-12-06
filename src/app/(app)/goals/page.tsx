import { requireUser } from "@/server/session";
import { MoneyInput } from "@/components/money-input";
import { listGoals } from "@/server/queries";
import { addContribution, createGoal, deleteGoal, setGoalStatus } from "@/server/actions/planning";
import { Badge, Card, DangerZone, Empty, Field, Flash, Money, PageHeader, Progress, first } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { goalProgress } from "@/domain/budgets";
import { shortDate } from "@/domain/dates";
import { getI18n } from "@/i18n/server";
import { fmt } from "@/i18n/config";

export async function generateMetadata() {
  const { m } = await getI18n();
  return { title: m.nav.goals };
}

export default async function GoalsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const { m, intl } = await getI18n();
  const gm = m.goals;
  const goals = await listGoals(user.id);
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <PageHeader title={m.nav.goals} />
      <Flash error={first(sp.error)} notice={first(sp.notice)} />
      {goals.length === 0 && (
        <Card><Empty title={gm.emptyTitle}>{gm.emptyBody}</Empty></Card>
      )}
      {goals.map((g) => {
        const p = goalProgress(g.targetAmountMinor, g.contributions.map((c) => c.amountMinor), user.today, g.targetDate);
        return (
          <Card key={g.id} className={g.status === "archived" ? "opacity-60" : ""}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold">{g.name}</h2>
                <p className="text-sm text-muted">
                  {g.targetDate ? fmt(gm.by, { date: shortDate(g.targetDate, intl) }) : gm.noDeadline}
                  {p.monthlyNeeded && g.status === "active" && (
                    <> · {gm.save} <Money minor={p.monthlyNeeded} currency={user.currency} locale={user.locale} />{gm.perMonth}</>
                  )}
                </p>
              </div>
              {g.status !== "active" ? <Badge tone={g.status === "achieved" ? "positive" : "neutral"}>{gm.statuses[g.status as keyof typeof gm.statuses] ?? g.status}</Badge> : <span className="text-2xl font-bold">{p.pct}%</span>}
            </div>
            <div className="my-3"><Progress pct={p.pct} /></div>
            <p className="text-sm">
              <Money minor={p.saved} currency={user.currency} locale={user.locale} className="font-semibold" />
              <span className="text-muted"> {m.budgets.of} <Money minor={p.target} currency={user.currency} locale={user.locale} /></span>
            </p>
            {g.status === "active" && (
              <form action={addContribution} className="mt-4 flex flex-wrap gap-2">
                <input type="hidden" name="goalId" value={g.id} />
                <select name="direction" className="input !w-28" aria-label={m.tx.form.direction}>
                  <option value="in">{gm.add}</option>
                  <option value="out">{gm.withdraw}</option>
                </select>
                <span className="w-36"><MoneyInput name="amount" currency={user.currency} required aria-label={m.tx.form.amount} /></span>
                <input type="date" name="contributedOn" defaultValue={user.today} className="input !w-44" aria-label={m.tx.form.date} />
                <SubmitButton pendingText="…">{m.common.save}</SubmitButton>
              </form>
            )}
            {g.contributions.length > 0 && (
              <details className="mt-3">
                <summary className="cursor-pointer text-sm font-semibold text-accent">{fmt(gm.history, { n: g.contributions.length })}</summary>
                <ul className="mt-2 divide-y divide-line text-sm">
                  {g.contributions.map((c) => (
                    <li key={c.id} className="flex justify-between py-1.5">
                      <span className="text-muted">{shortDate(c.contributedOn, intl)}{c.note ? ` · ${c.note}` : ""}</span>
                      <Money minor={c.amountMinor} currency={user.currency} locale={user.locale} signed colored />
                    </li>
                  ))}
                </ul>
              </details>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              {(["active", "achieved", "archived"] as const).filter((s) => s !== g.status).map((s) => (
                <form key={s} action={setGoalStatus}>
                  <input type="hidden" name="id" value={g.id} />
                  <input type="hidden" name="status" value={s} />
                  <button className="btn btn-secondary btn-sm">{s === "active" ? gm.reactivate : s === "achieved" ? gm.markAchieved : gm.archive}</button>
                </form>
              ))}
            </div>
            <div className="mt-3">
              <DangerZone label={gm.deleteTitle}>
                <form action={deleteGoal}>
                  <input type="hidden" name="id" value={g.id} />
                  <button className="btn btn-danger btn-sm">{gm.deleteConfirm}</button>
                </form>
              </DangerZone>
            </div>
          </Card>
        );
      })}
      <Card title={gm.newTitle}>
        <form action={createGoal} className="grid gap-3 sm:grid-cols-3">
          <Field label={gm.name}><input name="name" className="input" placeholder={gm.namePlaceholder} required maxLength={80} /></Field>
          <Field label={gm.target}><MoneyInput name="amount" currency={user.currency} required /></Field>
          <Field label={gm.targetDate} hint={m.common.optional}><input type="date" name="targetDate" className="input" /></Field>
          <div className="sm:col-span-3"><SubmitButton>{gm.create}</SubmitButton></div>
        </form>
      </Card>
    </div>
  );
}
