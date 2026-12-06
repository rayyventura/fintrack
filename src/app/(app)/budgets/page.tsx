import { requireUser } from "@/server/session";
import { MoneyInput } from "@/components/money-input";
import { listCategories } from "@/server/queries";
import { monthOverview } from "@/server/analytics";
import { createBudget, deleteBudget, updateBudget } from "@/server/actions/planning";
import { Card, Empty, Field, Flash, Money, PageHeader, Progress, first } from "@/components/ui";
import { CategorySelect } from "@/components/tx-form";
import { SubmitButton } from "@/components/submit-button";
import { MonthSwitcher, parseMonth } from "@/components/month-switcher";
import { minorToDecimal } from "@/domain/money";
import { getI18n } from "@/i18n/server";
import { fmt } from "@/i18n/config";

export async function generateMetadata() {
  const { m } = await getI18n();
  return { title: m.nav.budgets };
}

export default async function BudgetsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const { m } = await getI18n();
  const bm = m.budgets;
  const current = user.today.slice(0, 7);
  const month = parseMonth(first(sp.month), current);
  const [overview, cats] = await Promise.all([monthOverview(user.id, month, user.currency), listCategories(user.id)]);
  const budgets = overview.budgets;
  const totalLimit = budgets.reduce((s, b) => s + b.progress.limit, 0);
  const totalSpent = budgets.reduce((s, b) => s + b.progress.spent, 0);
  const expenseCats = cats.filter((c) => c.kind !== "income");

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <PageHeader title={m.nav.budgets} action={<MonthSwitcher month={month} path="/budgets" current={current} />} />
      <Flash error={first(sp.error)} notice={first(sp.notice)} />

      {budgets.length > 0 && (
        <Card>
          <div className="flex items-end justify-between">
            <div>
              <p className="text-sm text-muted">{bm.leftToSpend}</p>
              <p className="text-3xl font-bold tracking-tight">
                <Money minor={totalLimit - totalSpent} currency={user.currency} locale={user.locale} />
              </p>
            </div>
            <p className="text-sm text-muted">
              <Money minor={totalSpent} currency={user.currency} locale={user.locale} /> {bm.of}{" "}
              <Money minor={totalLimit} currency={user.currency} locale={user.locale} />
            </p>
          </div>
          <div className="mt-3">
            <Progress pct={totalLimit ? Math.round((totalSpent / totalLimit) * 100) : 0} state={totalSpent > totalLimit ? "over" : "ok"} />
          </div>
        </Card>
      )}

      <Card title={bm.byCategory}>
        {budgets.length === 0 ? (
          <Empty title={bm.emptyTitle}>{bm.emptyBody}</Empty>
        ) : (
          <ul className="space-y-5">
            {budgets.map((b) => (
              <li key={b.budget.id}>
                <div className="mb-1.5 flex items-baseline justify-between gap-3">
                  <span className="flex items-center gap-2 font-semibold">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: b.categoryColor ?? "#8b93a1" }} />
                    {b.categoryName}
                  </span>
                  <span className="text-sm">
                    <Money minor={b.progress.spent} currency={user.currency} locale={user.locale} className="font-semibold" />
                    <span className="text-muted"> / <Money minor={b.progress.limit} currency={user.currency} locale={user.locale} /></span>
                  </span>
                </div>
                <Progress pct={b.progress.pct} state={b.progress.state} />
                <p className={`mt-1 text-xs ${b.progress.state === "over" ? "font-semibold text-negative" : "text-muted"}`}>
                  {b.progress.state === "over" ? (
                    <>{m.home.overBy} <Money minor={-b.progress.remaining} currency={user.currency} locale={user.locale} /></>
                  ) : (
                    <><Money minor={b.progress.remaining} currency={user.currency} locale={user.locale} /> {fmt(bm.leftAlertAt, { pct: b.budget.alertThresholdPct })}</>
                  )}
                </p>
                <details className="mt-1">
                  <summary className="cursor-pointer text-xs font-semibold text-accent">{bm.edit}</summary>
                  <div className="mt-2 flex flex-wrap items-end gap-2">
                    <form action={updateBudget} className="flex flex-wrap items-end gap-2">
                      <input type="hidden" name="id" value={b.budget.id} />
                      <Field label={bm.monthlyLimit}><span className="block w-36"><MoneyInput name="amount" defaultMinor={b.budget.amountMinor} currency={user.currency} className="input !h-10" /></span></Field>
                      <Field label={bm.alertAtPct}><input name="alertThresholdPct" type="number" min={1} max={100} defaultValue={b.budget.alertThresholdPct} className="input !h-10 w-24" /></Field>
                      <button className="btn btn-secondary btn-sm">{m.common.save}</button>
                    </form>
                    <form action={deleteBudget}>
                      <input type="hidden" name="id" value={b.budget.id} />
                      <button className="btn btn-danger btn-sm">{m.common.delete}</button>
                    </form>
                  </div>
                </details>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title={bm.newTitle}>
        <form action={createBudget} className="grid gap-3 sm:grid-cols-2">
          <input type="hidden" name="startMonth" value={month} />
          <Field label={m.tx.form.category}><CategorySelect cats={expenseCats} /></Field>
          <Field label={bm.monthlyLimit}><MoneyInput name="amount" currency={user.currency} required /></Field>
          <Field label={bm.alertMeAt} hint={bm.alertHint}>
            <input name="alertThresholdPct" type="number" min={1} max={100} defaultValue={80} className="input" />
          </Field>
          <div className="self-end"><SubmitButton>{bm.create}</SubmitButton></div>
        </form>
      </Card>
    </div>
  );
}
