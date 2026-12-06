import type { AccountWithBalance, CategoryRow } from "@/server/queries";
import { MoneyInput } from "@/components/money-input";
import { getI18n } from "@/i18n/server";
import { Field } from "./ui";
import { SubmitButton } from "./submit-button";

export async function CategorySelect({ cats, defaultValue, name = "categoryId" }: { cats: CategoryRow[]; defaultValue?: string | null; name?: string }) {
  const { m } = await getI18n();
  const parents = cats.filter((c) => !c.parentId);
  const childrenOf = (id: string) => cats.filter((c) => c.parentId === id);
  const groups: { label: string; kind: string }[] = [
    { label: m.categories.kinds.expensePlural, kind: "expense" },
    { label: m.categories.kinds.income, kind: "income" },
    { label: m.categories.kinds.both, kind: "both" },
  ];
  return (
    <select name={name} defaultValue={defaultValue ?? ""} className="input">
      <option value="">{m.common.uncategorised}</option>
      {groups.map((g) => {
        const ps = parents.filter((p) => p.kind === g.kind);
        if (!ps.length) return null;
        return (
          <optgroup key={g.kind} label={g.label}>
            {ps.flatMap((p) => [
              <option key={p.id} value={p.id}>{p.name}</option>,
              ...childrenOf(p.id).map((c) => (
                <option key={c.id} value={c.id}>{`   ${p.name} › ${c.name}`}</option>
              )),
            ])}
          </optgroup>
        );
      })}
    </select>
  );
}

/** Create form. Type-specific fields are labelled so it works without client JS. */
export async function NewTransactionForm({
  action,
  accounts,
  cats,
  today,
  defaults,
}: {
  action: (fd: FormData) => Promise<void>;
  accounts: AccountWithBalance[];
  cats: CategoryRow[];
  today: string;
  defaults: { type?: string; accountId?: string; refundOfId?: string; description?: string };
}) {
  const { m } = await getI18n();
  const f = m.tx.form;
  const type = defaults.type ?? "expense";
  const isTransfer = type === "transfer";
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="type" value={type} />
      {defaults.refundOfId && <input type="hidden" name="refundOfId" value={defaults.refundOfId} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={f.amount}>
          <MoneyInput name="amount" currency={null} className="input !text-2xl !font-bold" required autoFocus />
        </Field>
        <Field label={f.date}>
          <input type="date" name="occurredOn" defaultValue={today} className="input" required />
        </Field>
        <Field label={isTransfer ? f.fromAccount : f.account}>
          <select name="accountId" defaultValue={defaults.accountId ?? accounts[0]?.id} className="input" required>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}
          </select>
        </Field>
        {isTransfer ? (
          <Field label={f.toAccount}>
            <select name="toAccountId" defaultValue={accounts[1]?.id} className="input" required>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}
            </select>
          </Field>
        ) : (
          <Field label={f.category} hint={f.categoryHint}>
            <CategorySelect cats={cats} />
          </Field>
        )}
        {isTransfer && (
          <Field label={f.amountReceived} hint={f.amountReceivedHint} className="sm:col-span-2">
            <MoneyInput name="toAmount" currency={null} placeholder={f.sameAsAmount} />
          </Field>
        )}
        {type === "adjustment" && (
          <Field label={f.direction}>
            <select name="direction" className="input" defaultValue="in">
              <option value="in">{f.increase}</option>
              <option value="out">{f.decrease}</option>
            </select>
          </Field>
        )}
        <Field label={f.description} className="sm:col-span-2">
          <input
            name="description"
            defaultValue={defaults.description}
            className="input"
            placeholder={isTransfer ? f.transferPlaceholder : f.descriptionPlaceholder}
            required
            maxLength={300}
          />
        </Field>
        {!isTransfer && (
          <Field label={f.merchant} hint={f.merchantHint}>
            <input name="merchantName" className="input" maxLength={120} />
          </Field>
        )}
        <Field label={f.status}>
          <select name="status" className="input" defaultValue="booked">
            <option value="booked">{m.tx.statuses.booked}</option>
            <option value="pending">{m.tx.statuses.pending}</option>
          </select>
        </Field>
        <Field label={f.tags} hint={f.tagsHint}>
          <input name="tags" className="input" placeholder={f.tagsPlaceholder} />
        </Field>
        <Field label={f.notes} className="sm:col-span-2">
          <textarea name="notes" rows={2} className="input !h-auto py-3" maxLength={2000} />
        </Field>
      </div>
      <SubmitButton>{isTransfer ? f.saveTransfer : f.saveTransaction}</SubmitButton>
    </form>
  );
}
