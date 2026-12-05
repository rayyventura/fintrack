import Link from "next/link";
import { requireUser } from "@/server/session";
import { getTransaction, listAccountsWithBalances, listCategories } from "@/server/queries";
import { createTransaction } from "@/server/actions/transactions";
import { Card, Empty, Flash, PageHeader, first } from "@/components/ui";
import { NewTransactionForm } from "@/components/tx-form";

export const metadata = { title: "New transaction" };
const TYPES = [
  { v: "expense", l: "Expense" },
  { v: "income", l: "Income" },
  { v: "transfer", l: "Transfer" },
  { v: "refund", l: "Refund" },
  { v: "adjustment", l: "Adjustment" },
];

export default async function NewTransactionPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const [accounts, cats] = await Promise.all([listAccountsWithBalances(user.id), listCategories(user.id)]);
  const typeParam = first(sp.type);
  const type = TYPES.some((t) => t.v === typeParam) ? typeParam! : "expense";
  const refundOf = first(sp.refundOf);
  const original = refundOf && /^[0-9a-f-]{36}$/i.test(refundOf) ? await getTransaction(user.id, refundOf) : null;

  if (accounts.length === 0) {
    return (
      <Card className="mx-auto max-w-xl">
        <Empty title="Add an account first" action={<Link href="/accounts" className="btn btn-primary">Add account</Link>} />
      </Card>
    );
  }

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="New transaction" back="/transactions" />
      <Flash error={first(sp.error)} />
      <div className="mb-4 flex gap-2 overflow-x-auto pb-1">
        {TYPES.map((t) => (
          <Link key={t.v} href={`/transactions/new?type=${t.v}`} className={t.v === type ? "chip chip-active" : "chip"}>
            {t.l}
          </Link>
        ))}
      </div>
      {type === "transfer" && accounts.length < 2 && (
        <Flash error="Transfers need at least two accounts." />
      )}
      {original && <p className="mb-3 text-sm text-muted">Refund of “{original.merchantName ?? original.description}” ({original.occurredOn})</p>}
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
            description: original ? `Refund: ${original.merchantName ?? original.description}` : undefined,
          }}
        />
      </Card>
    </div>
  );
}
