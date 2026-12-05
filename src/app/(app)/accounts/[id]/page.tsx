import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/server/session";
import { listAccountsWithBalances } from "@/server/queries";
import { deleteAccount, updateAccount } from "@/server/actions/accounts";
import { BigMoney, Card, DangerZone, Field, Flash, Money, PageHeader, first } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { ACCOUNT_TYPES } from "@/server/db/schema";
import { minorToDecimal } from "@/domain/money";

export const metadata = { title: "Account" };

export default async function AccountPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const user = await requireUser();
  const account = (await listAccountsWithBalances(user.id, true)).find((a) => a.id === id);
  if (!account) notFound();
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <PageHeader title={account.name} subtitle={`${account.type} · ${account.currency}`} back="/accounts" />
      <Flash error={first(sp.error)} notice={first(sp.notice)} />
      <Card>
        <p className="text-sm text-muted">Balance</p>
        <BigMoney minor={account.balance} currency={account.currency} locale={user.locale} />
        {account.pending !== 0 && (
          <p className="mt-1 text-sm text-muted">
            <Money minor={account.pending} currency={account.currency} locale={user.locale} signed /> pending · available{" "}
            <Money minor={account.available} currency={account.currency} locale={user.locale} />
          </p>
        )}
        <Link href={`/transactions?accountId=${account.id}`} className="btn btn-secondary btn-sm mt-4">View transactions</Link>
      </Card>
      <Card title="Edit">
        <form action={updateAccount} className="space-y-4">
          <input type="hidden" name="id" value={account.id} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name" className="sm:col-span-2">
              <input name="name" defaultValue={account.name} className="input" required maxLength={80} />
            </Field>
            <Field label="Type">
              <select name="type" defaultValue={account.type} className="input">
                {ACCOUNT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </Field>
            <Field label="Opening balance" hint="Not counted as income">
              <input name="openingBalance" defaultValue={minorToDecimal(account.openingBalanceMinor)} inputMode="decimal" className="input" />
            </Field>
            <Field label="Opening date">
              <input type="date" name="openingDate" defaultValue={account.openingDate ?? ""} className="input" />
            </Field>
            <label className="flex items-center gap-3 self-end pb-3 text-sm font-medium">
              <input type="checkbox" name="isArchived" defaultChecked={account.isArchived} className="h-5 w-5 accent-[var(--color-accent)]" />
              Archived (hidden from totals and pickers)
            </label>
          </div>
          <SubmitButton>Save</SubmitButton>
        </form>
      </Card>
      <DangerZone label="Delete account">
        <form action={deleteAccount} className="space-y-3">
          <input type="hidden" name="id" value={account.id} />
          <p className="text-sm text-muted">This permanently deletes the account and its {account.txCount} transactions. Archiving is usually better.</p>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="confirm" className="h-4 w-4" /> I understand
          </label>
          <SubmitButton className="btn btn-danger">Delete permanently</SubmitButton>
        </form>
      </DangerZone>
    </div>
  );
}
