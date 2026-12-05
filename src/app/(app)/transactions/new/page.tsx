import Link from "next/link";
import { requireUser } from "@/server/session";
import { getTransaction, listAccountsWithBalances, listCategories } from "@/server/queries";
import { createTransaction } from "@/server/actions/transactions";
import { Card, Empty, Flash, PageHeader, first } from "@/components/ui";
import { NewTransactionForm } from "@/components/tx-form";
import { getI18n } from "@/i18n/server";
import { fmt } from "@/i18n/config";
import { TX_TYPES } from "@/server/db/schema";
import { shortDate } from "@/domain/dates";

export async function generateMetadata() {
  const { m } = await getI18n();
  return { title: m.newTx.title };
}
const TYPES = ["expense", "income", "transfer", "refund", "adjustment"] as const satisfies readonly (typeof TX_TYPES)[number][];

export default async function NewTransactionPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const { m, intl } = await getI18n();
  const [accounts, cats] = await Promise.all([listAccountsWithBalances(user.id), listCategories(user.id)]);
  const typeParam = first(sp.type);
  const type = TYPES.find((t) => t === typeParam) ?? "expense";
  const refundOf = first(sp.refundOf);
  const original = refundOf && /^[0-9a-f-]{36}$/i.test(refundOf) ? await getTransaction(user.id, refundOf) : null;

  if (accounts.length === 0) {
    return (
      <Card className="mx-auto max-w-xl">
        <Empty title={m.newTx.accountFirst} action={<Link href="/accounts" className="btn btn-primary">{m.newTx.addAccount}</Link>} />
      </Card>
    );
  }

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={m.newTx.title} back="/transactions" />
      <Flash error={first(sp.error)} />
      <div className="mb-4 flex gap-2 overflow-x-auto pb-1">
        {TYPES.map((t) => (
          <Link key={t} href={`/transactions/new?type=${t}`} className={t === type ? "chip chip-active" : "chip"}>
            {m.tx.types[t]}
          </Link>
        ))}
      </div>
      {type === "transfer" && accounts.length < 2 && (
        <Flash error={m.newTx.needTwoAccounts} />
      )}
      {original && (
        <p className="mb-3 text-sm text-muted">
          {fmt(m.newTx.refundOf, { name: original.merchantName ?? original.description, date: shortDate(original.occurredOn, intl) })}
        </p>
      )}
      <Card>
        <NewTransactionForm
          action={createTransaction}
          accounts={accounts}
          cats={cats}
          today={user.today}
          defaults={{
            type,
            accountId: original?.accountId ?? first(sp.accountId),
            refundOfId: original?.id,
            description: original ? fmt(m.newTx.refundDescription, { name: original.merchantName ?? original.description }) : undefined,
          }}
        />
      </Card>
    </div>
  );
}
