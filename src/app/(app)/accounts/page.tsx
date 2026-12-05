import Link from "next/link";
import { requireUser } from "@/server/session";
import { listAccountsWithBalances } from "@/server/queries";
import { createAccount } from "@/server/actions/accounts";
import { Avatar, Badge, Card, Field, Flash, Money, PageHeader, first } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { ChevronRight } from "@/components/icons";
import { ACCOUNT_TYPES } from "@/server/db/schema";

export const metadata = { title: "Accounts" };

export default async function AccountsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const accounts = await listAccountsWithBalances(user.id, true);
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <PageHeader title="Accounts" subtitle="Balances are opening balance plus booked transactions." />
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
                    <span className="flex items-center gap-1.5 text-xs capitalize text-muted">
                      {a.type} · {a.currency} · {a.txCount} transactions {a.isArchived && <Badge>Archived</Badge>}
                    </span>
                  </span>
                  <span className="text-right">
                    <span className="block font-semibold"><Money minor={a.balance} currency={a.currency} locale={user.locale} /></span>
                    {a.pending !== 0 && (
                      <span className="text-xs text-muted"><Money minor={a.pending} currency={a.currency} locale={user.locale} signed /> pending</span>
                    )}
                  </span>
                  <ChevronRight width={16} height={16} className="text-muted" />
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card title="Add an account">
        <form action={createAccount} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name" className="sm:col-span-2">
              <input name="name" className="input" placeholder="e.g. Revolut, Wise EUR, Cash" required maxLength={80} />
            </Field>
            <Field label="Type">
              <select name="type" className="input" defaultValue="checking">
                {ACCOUNT_TYPES.map((t) => <option key={t} value={t}>{t === "checking" ? "Current account" : t[0].toUpperCase() + t.slice(1)}</option>)}
              </select>
            </Field>
            <Field label="Currency">
              <input name="currency" className="input uppercase" defaultValue="EUR" maxLength={3} required />
            </Field>
            <Field label="Opening balance" hint="What the account holds today. For credit cards, enter what you owe as negative.">
              <input name="openingBalance" inputMode="decimal" className="input" placeholder="0,00" />
            </Field>
            <Field label="Opening date">
              <input type="date" name="openingDate" className="input" defaultValue={user.today} />
            </Field>
          </div>
          <SubmitButton>Create account</SubmitButton>
        </form>
      </Card>
    </div>
  );
}
