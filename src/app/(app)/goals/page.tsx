import { requireUser } from "@/server/session";
import { listGoals } from "@/server/queries";
import { addContribution, createGoal, deleteGoal, setGoalStatus } from "@/server/actions/planning";
import { Badge, Card, DangerZone, Empty, Field, Flash, Money, PageHeader, Progress, first } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { goalProgress } from "@/domain/budgets";

export const metadata = { title: "Savings goals" };

export default async function GoalsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const goals = await listGoals(user.id);
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <PageHeader title="Savings goals" />
      <Flash error={first(sp.error)} notice={first(sp.notice)} />
      {goals.length === 0 && (
        <Card><Empty title="No goals yet">An emergency fund, a trip, a new laptop. Set a target and log what you put aside.</Empty></Card>
      )}
      {goals.map((g) => {
        const p = goalProgress(g.targetAmountMinor, g.contributions.map((c) => c.amountMinor), user.today, g.targetDate);
        return (
          <Card key={g.id} className={g.status === "archived" ? "opacity-60" : ""}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold">{g.name}</h2>
                <p className="text-sm text-muted">
                  {g.targetDate ? `By ${g.targetDate}` : "No deadline"}
                  {p.monthlyNeeded && g.status === "active" && (
                    <> · save <Money minor={p.monthlyNeeded} currency={user.currency} locale={user.locale} />/month</>
                  )}
                </p>
              </div>
              {g.status !== "active" ? <Badge tone={g.status === "achieved" ? "positive" : "neutral"}>{g.status}</Badge> : <span className="text-2xl font-bold">{p.pct}%</span>}
            </div>
            <div className="my-3"><Progress pct={p.pct} /></div>
            <p className="text-sm">
              <Money minor={p.saved} currency={user.currency} locale={user.locale} className="font-semibold" />
              <span className="text-muted"> of <Money minor={p.target} currency={user.currency} locale={user.locale} /></span>
            </p>
            {g.status === "active" && (
              <form action={addContribution} className="mt-4 flex flex-wrap gap-2">
                <input type="hidden" name="goalId" value={g.id} />
                <select name="direction" className="input !w-28" aria-label="Direction">
                  <option value="in">Add</option>
                  <option value="out">Withdraw</option>
                </select>
                <input name="amount" inputMode="decimal" placeholder="50,00" className="input !w-32" required aria-label="Amount" />
                <input type="date" name="contributedOn" defaultValue={user.today} className="input !w-44" aria-label="Date" />
                <SubmitButton pendingText="…">Save</SubmitButton>
              </form>
            )}
            {g.contributions.length > 0 && (
              <details className="mt-3">
                <summary className="cursor-pointer text-sm font-semibold text-accent">History ({g.contributions.length})</summary>
                <ul className="mt-2 divide-y divide-line text-sm">
                  {g.contributions.map((c) => (
                    <li key={c.id} className="flex justify-between py-1.5">
                      <span className="text-muted">{c.contributedOn}{c.note ? ` · ${c.note}` : ""}</span>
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
                  <button className="btn btn-secondary btn-sm">{s === "active" ? "Reactivate" : s === "achieved" ? "Mark achieved" : "Archive"}</button>
                </form>
              ))}
            </div>
            <div className="mt-3">
              <DangerZone label="Delete goal">
                <form action={deleteGoal}>
                  <input type="hidden" name="id" value={g.id} />
                  <button className="btn btn-danger btn-sm">Delete goal and history</button>
                </form>
              </DangerZone>
            </div>
          </Card>
        );
      })}
      <Card title="New goal">
        <form action={createGoal} className="grid gap-3 sm:grid-cols-3">
          <Field label="Name"><input name="name" className="input" placeholder="Emergency fund" required maxLength={80} /></Field>
          <Field label="Target"><input name="amount" inputMode="decimal" className="input" placeholder="5000" required /></Field>
          <Field label="Target date" hint="Optional"><input type="date" name="targetDate" className="input" /></Field>
          <div><SubmitButton>Create goal</SubmitButton></div>
        </form>
      </Card>
    </div>
  );
}
