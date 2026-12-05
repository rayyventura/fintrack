import type { AccountWithBalance, CategoryRow } from "@/server/queries";
import { Field } from "./ui";
import { SubmitButton } from "./submit-button";

export function CategorySelect({ cats, defaultValue, name = "categoryId" }: { cats: CategoryRow[]; defaultValue?: string | null; name?: string }) {
  const parents = cats.filter((c) => !c.parentId);
  const childrenOf = (id: string) => cats.filter((c) => c.parentId === id);
  const groups: { label: string; kind: string }[] = [
    { label: "Expenses", kind: "expense" },
    { label: "Income", kind: "income" },
    { label: "Both", kind: "both" },
  ];
  return (
    <select name={name} defaultValue={defaultValue ?? ""} className="input">
      <option value="">Uncategorised</option>
      {groups.map((g) => {
        const ps = parents.filter((p) => p.kind === g.kind);
        if (!ps.length) return null;
        return (
          <optgroup key={g.kind} label={g.label}>
            {ps.flatMap((p) => [
              <option key={p.id} value={p.id}>{p.name}</option>,
              ...childrenOf(p.id).map((c) => (
                <option key={c.id} value={c.id}>{`   ${p.name} › ${c.name}`}</option>
              )),
            ])}
          </optgroup>
        );
      })}
    </select>
  );
}

/** Create form. Type-specific fields are labelled so it works without client JS. */
export function NewTransactionForm({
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
  const type = defaults.type ?? "expense";
  const isTransfer = type === "transfer";
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="type" value={type} />
      {defaults.refundOfId && <input type="hidden" name="refundOfId" value={defaults.refundOfId} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Amount">
          <input name="amount" inputMode="decimal" className="input !text-2xl !font-bold" placeholder="0,00" required autoFocus />
        </Field>
        <Field label="Date">
          <input type="date" name="occurredOn" defaultValue={today} className="input" required />
        </Field>
        <Field label={isTransfer ? "From account" : "Account"}>
          <select name="accountId" defaultValue={defaults.accountId ?? accounts[0]?.id} className="input" required>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}
          </select>
        </Field>
        {isTransfer ? (
          <Field label="To account">
            <select name="toAccountId" defaultValue={accounts[1]?.id} className="input" required>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}
            </select>
          </Field>
        ) : (
          <Field label="Category" hint="Leave empty to let your rules decide">
            <CategorySelect cats={cats} />
          </Field>
        )}
        {isTransfer && (
          <Field label="Amount received" hint="Only needed when the accounts use different currencies" className="sm:col-span-2">
            <input name="toAmount" inputMode="decimal" className="input" placeholder="Same as amount" />
          </Field>
        )}
        {type === "adjustment" && (
          <Field label="Direction">
            <select name="direction" className="input" defaultValue="in">
              <option value="in">Increase balance</option>
              <option value="out">Decrease balance</option>
            </select>
          </Field>
        )}
        <Field label="Description" className="sm:col-span-2">
          <input name="description" defaultValue={defaults.description} className="input" placeholder={isTransfer ? "Move to savings" : "e.g. Lunch at Time Out Market"} required maxLength={300} />
        </Field>
        {!isTransfer && (
          <Field label="Merchant" hint="Optional. We'll tidy it up from the description otherwise">
            <input name="merchantName" className="input" maxLength={120} />
          </Field>
        )}
        <Field label="Status">
          <select name="status" className="input" defaultValue="booked">
            <option value="booked">Booked</option>
            <option value="pending">Pending</option>
          </select>
        </Field>
        <Field label="Tags" hint="Comma separated">
          <input name="tags" className="input" placeholder="holiday, work" />
        </Field>
        <Field label="Notes" className="sm:col-span-2">
          <textarea name="notes" rows={2} className="input !h-auto py-3" maxLength={2000} />
        </Field>
      </div>
      <SubmitButton>{isTransfer ? "Save transfer" : "Save transaction"}</SubmitButton>
    </form>
  );
}
