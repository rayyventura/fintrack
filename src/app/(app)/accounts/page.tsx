import Link from "next/link";
import { MoneyInput } from "@/components/money-input";
import { requireUser } from "@/server/session";
import { listAccountsWithBalances } from "@/server/queries";
import { createAccount } from "@/server/actions/accounts";
import { Avatar, Badge, Card, Field, Flash, Money, PageHeader, first } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { ChevronRight } from "@/components/icons";
import { ACCOUNT_TYPES } from "@/server/db/schema";
import { getI18n } from "@/i18n/server";
import { plural } from "@/i18n/config";

export async function generateMetadata() {
  const { m } = await getI18n();
  return { title: m.nav.accounts };
}

export default async function AccountsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const { m } = await getI18n();
  const a9 = m.accounts;
  const accounts = await listAccountsWithBalances(user.id, true);
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <PageHeader title={m.nav.accounts} subtitle={a9.subtitle} />
      <Flash error={first(sp.error)} notice={first(sp.notice)} />

      {accounts.length > 0 && (
        <Card>
          <ul className="divide-y divide-line">
            {accounts.map((a) => (
              <li key={a.id}>
                <Link href={`/accounts/${a.id}`} className={`flex items-center gap-3 py-3 ${a.isArchived ? "opacity-50" : ""}`}>
                  <Avatar label={a.name} color="#191c1f" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{a.name}</span>
                    <span className="flex items-center gap-1.5 text-xs text-muted">
                      {a9.types[a.type]} · {a.currency} · {plural(a.txCount, m.transactions.count)} {a.isArchived && <Badge>{a9.archived}</Badge>}
                    </span>
                  </span>
                  <span className="text-right">
                    <span className="block font-semibold"><Money minor={a.balance} currency={a.currency} locale={user.locale} /></span>
                    {a.pending !== 0 && (
                      <span className="text-xs text-muted"><Money minor={a.pending} currency={a.currency} locale={user.locale} signed /> {m.home.pending}</span>
                    )}
                  </span>
                  <ChevronRight width={16} height={16} className="text-muted" />
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card title={a9.addTitle}>
        <form action={createAccount} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={a9.name} className="sm:col-span-2">
              <input name="name" className="input" placeholder={a9.namePlaceholder} required maxLength={80} />
            </Field>
            <Field label={m.transactions.type}>
              <select name="type" className="input" defaultValue="checking">
                {ACCOUNT_TYPES.map((t) => <option key={t} value={t}>{a9.types[t]}</option>)}
              </select>
            </Field>
            <Field label={a9.currency}>
              <input name="currency" className="input uppercase" defaultValue="EUR" maxLength={3} required />
            </Field>
            <Field label={a9.openingBalance} hint={a9.openingBalanceHint}>
              <MoneyInput name="openingBalance" currency={null} allowNegative />
            </Field>
            <Field label={a9.openingDate}>
              <input type="date" name="openingDate" className="input" defaultValue={user.today} />
            </Field>
          </div>
          <SubmitButton>{a9.create}</SubmitButton>
        </form>
      </Card>
    </div>
  );
}
