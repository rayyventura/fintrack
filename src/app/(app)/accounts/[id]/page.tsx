import Link from "next/link";
import { MoneyInput } from "@/components/money-input";
import { notFound } from "next/navigation";
import { requireUser } from "@/server/session";
import { listAccountsWithBalances } from "@/server/queries";
import { deleteAccount, updateAccount } from "@/server/actions/accounts";
import { BigMoney, Card, DangerZone, Field, Flash, Money, PageHeader, first } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { ACCOUNT_TYPES } from "@/server/db/schema";
import { minorToDecimal } from "@/domain/money";
import { getI18n } from "@/i18n/server";
import { plural } from "@/i18n/config";

export async function generateMetadata() {
  const { m } = await getI18n();
  return { title: m.accounts.single };
}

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
  const { m } = await getI18n();
  const a9 = m.accounts;
  const account = (await listAccountsWithBalances(user.id, true)).find((a) => a.id === id);
  if (!account) notFound();
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <PageHeader title={account.name} subtitle={`${a9.types[account.type]} · ${account.currency}`} back="/accounts" />
      <Flash error={first(sp.error)} notice={first(sp.notice)} />
      <Card>
        <p className="text-sm text-muted">{a9.balance}</p>
        <BigMoney minor={account.balance} currency={account.currency} locale={user.locale} />
        {account.pending !== 0 && (
          <p className="mt-1 text-sm text-muted">
            <Money minor={account.pending} currency={account.currency} locale={user.locale} signed /> {m.home.pending} · {a9.available}{" "}
            <Money minor={account.available} currency={account.currency} locale={user.locale} />
          </p>
        )}
        <Link href={`/transactions?accountId=${account.id}`} className="btn btn-secondary btn-sm mt-4">{a9.viewTransactions}</Link>
      </Card>
      <Card title={a9.edit}>
        <form action={updateAccount} className="space-y-4">
          <input type="hidden" name="id" value={account.id} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={a9.name} className="sm:col-span-2">
              <input name="name" defaultValue={account.name} className="input" required maxLength={80} />
            </Field>
            <Field label={m.transactions.type}>
              <select name="type" defaultValue={account.type} className="input">
                {ACCOUNT_TYPES.map((t) => <option key={t} value={t}>{a9.types[t]}</option>)}
              </select>
            </Field>
            <Field label={a9.openingBalance} hint={a9.notIncome}>
              <MoneyInput name="openingBalance" defaultMinor={account.openingBalanceMinor} currency={account.currency} allowNegative />
            </Field>
            <Field label={a9.openingDate}>
              <input type="date" name="openingDate" defaultValue={account.openingDate ?? ""} className="input" />
            </Field>
            <label className="flex items-center gap-3 self-end pb-3 text-sm font-medium">
              <input type="checkbox" name="isArchived" defaultChecked={account.isArchived} className="h-5 w-5 accent-[var(--color-accent)]" />
              {a9.archivedLabel}
            </label>
          </div>
          <SubmitButton>{m.common.save}</SubmitButton>
        </form>
      </Card>
      <DangerZone label={a9.deleteTitle}>
        <form action={deleteAccount} className="space-y-3">
          <input type="hidden" name="id" value={account.id} />
          <p className="text-sm text-muted">{plural(account.txCount, a9.deleteBody)}</p>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="confirm" className="h-4 w-4" /> {a9.understand}
          </label>
          <SubmitButton className="btn btn-danger">{a9.deletePermanently}</SubmitButton>
        </form>
      </DangerZone>
    </div>
  );
}
