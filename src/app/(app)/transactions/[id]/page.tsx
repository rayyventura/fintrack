import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq, gte, isNull, lte, ne, sql } from "drizzle-orm";
import { requireUser } from "@/server/session";
import { getDb } from "@/server/db";
import { categorisationRules, financialAccounts, transactions } from "@/server/db/schema";
import { getTransaction, getTransferLegs, listCategories } from "@/server/queries";
import {
  acceptSuggestion,
  deleteTransaction,
  linkAsTransfer,
  resolveDuplicate,
  unlinkTransfer,
  updateTransaction,
} from "@/server/actions/transactions";
import { Avatar, Badge, Card, DangerZone, Field, Flash, Money, PageHeader, first } from "@/components/ui";
import { CategorySelect } from "@/components/tx-form";
import { SubmitButton } from "@/components/submit-button";
import { addDays, formatDateLabel } from "@/domain/dates";
import { explainRule } from "@/domain/categorisation";
import { findLikelyMatch } from "@/domain/dedup";
import { minorToDecimal } from "@/domain/money";

export const metadata = { title: "Transaction" };

export default async function TransactionPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const user = await requireUser();
  const tx = await getTransaction(user.id, id);
  if (!tx) notFound();
  const db = getDb();

  const [cats, accounts, legs, rule] = await Promise.all([
    listCategories(user.id, true),
    db.select().from(financialAccounts).where(eq(financialAccounts.userId, user.id)),
    tx.transferGroupId ? getTransferLegs(user.id, tx.transferGroupId) : Promise.resolve([]),
    tx.ruleId
      ? db.select().from(categorisationRules).where(and(eq(categorisationRules.id, tx.ruleId), eq(categorisationRules.userId, user.id))).limit(1)
      : Promise.resolve([]),
  ]);
  const accName = new Map(accounts.map((a) => [a.id, a.name]));
  const category = cats.find((c) => c.id === tx.categoryId);
  const title = tx.merchantName || tx.description;
  const counterpart = legs.find((l) => l.id !== tx.id);

  // Candidates for "link as transfer": opposite movement on another account within ±5 days.
  const transferCandidates = !tx.transferGroupId
    ? await db
        .select()
        .from(transactions)
        .where(
          and(
            eq(transactions.userId, user.id),
            ne(transactions.accountId, tx.accountId),
            isNull(transactions.transferGroupId),
            gte(transactions.occurredOn, addDays(tx.occurredOn, -5)),
            lte(transactions.occurredOn, addDays(tx.occurredOn, 5)),
            tx.amountMinor < 0 ? sql`${transactions.amountMinor} > 0` : sql`${transactions.amountMinor} < 0`,
          ),
        )
        .limit(20)
    : [];
  const sortedCandidates = transferCandidates
    .sort((a, b) => Number(b.amountMinor === -tx.amountMinor) - Number(a.amountMinor === -tx.amountMinor))
    .slice(0, 6);

  // Possible duplicates: same account and amount within ±3 days.
  const dupPool = !tx.transferGroupId
    ? await db
        .select()
        .from(transactions)
        .where(
          and(
            eq(transactions.userId, user.id),
            eq(transactions.accountId, tx.accountId),
            eq(transactions.amountMinor, tx.amountMinor),
            ne(transactions.id, tx.id),
            isNull(transactions.transferGroupId),
            gte(transactions.occurredOn, addDays(tx.occurredOn, -3)),
            lte(transactions.occurredOn, addDays(tx.occurredOn, 3)),
          ),
        )
    : [];
  const likely = findLikelyMatch(tx, dupPool);
  const duplicates = likely ? [likely, ...dupPool.filter((d) => d.id !== likely.id)] : dupPool;

  const isTransfer = !!tx.transferGroupId;
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <PageHeader title="" back="/transactions" />
      <Flash error={first(sp.error)} notice={first(sp.notice)} />

      <section className="-mt-4 flex flex-col items-center text-center">
        <Avatar label={title} color={isTransfer ? "#4e5bf2" : (category?.color ?? undefined)} size={64} />
        <p className="mt-3 text-[34px] font-bold tracking-tight">
          <Money minor={tx.amountMinor} currency={tx.currency} locale={user.locale} signed colored={!isTransfer} />
        </p>
        <h1 className="mt-1 text-lg font-semibold">{title}</h1>
        <p className="text-sm text-muted">
          {formatDateLabel(tx.occurredOn, user.today)} · {accName.get(tx.accountId)}
        </p>
        <div className="mt-2 flex flex-wrap justify-center gap-1.5">
          <Badge>{tx.type}</Badge>
          {tx.status !== "booked" && <Badge tone="warning">{tx.status}</Badge>}
          {!tx.isManual && <Badge tone="accent">Imported</Badge>}
          {tx.tags.map((t) => <Badge key={t}>#{t}</Badge>)}
        </div>
      </section>

      {isTransfer && counterpart && (
        <Card>
          <p className="text-sm">
            {tx.amountMinor < 0 ? "Sent to " : "Received from "}
            <Link className="font-semibold text-accent" href={`/transactions/${counterpart.id}`}>{accName.get(counterpart.accountId)}</Link>
            . Transfers between your accounts don't count as income or spending.
          </p>
          <form action={unlinkTransfer} className="mt-3">
            <input type="hidden" name="id" value={tx.id} />
            <SubmitButton className="btn btn-secondary btn-sm">Unlink transfer</SubmitButton>
          </form>
        </Card>
      )}

      {!isTransfer && (tx.categorySource === "rule" || tx.categorySource === "suggestion") && category && (
        <Card>
          {tx.categorySource === "rule" && rule[0] ? (
            <p className="text-sm text-muted">
              <span className="font-semibold text-ink">Categorised by a rule:</span> {explainRule(rule[0], category.name)}.{" "}
              <Link href="/categories" className="font-semibold text-accent">Edit rules</Link>
            </p>
          ) : (
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm text-muted">
                <span className="font-semibold text-ink">Suggested: {category.name}</span> based on how you categorised this merchant before.
              </p>
              <form action={acceptSuggestion}>
                <input type="hidden" name="id" value={tx.id} />
                <SubmitButton className="btn btn-primary btn-sm">Confirm</SubmitButton>
              </form>
            </div>
          )}
        </Card>
      )}

      <Card title="Details">
        <form action={updateTransaction} className="space-y-4">
          <input type="hidden" name="id" value={tx.id} />
          {isTransfer && <input type="hidden" name="type" value={tx.type} />}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Amount" hint={isTransfer ? "Updates both sides" : undefined}>
              <input name="amount" inputMode="decimal" defaultValue={minorToDecimal(Math.abs(tx.amountMinor))} className="input" required />
            </Field>
            <Field label="Date">
              <input type="date" name="occurredOn" defaultValue={tx.occurredOn} className="input" required />
            </Field>
            {!isTransfer && (
              <Field label="Type">
                <select name="type" defaultValue={tx.type} className="input">
                  <option value="expense">Expense</option>
                  <option value="income">Income</option>
                  <option value="refund">Refund</option>
                  <option value="adjustment">Adjustment</option>
                </select>
              </Field>
            )}
            {!isTransfer && tx.type === "adjustment" && (
              <Field label="Direction">
                <select name="direction" defaultValue={tx.amountMinor < 0 ? "out" : "in"} className="input">
                  <option value="in">Increase balance</option>
                  <option value="out">Decrease balance</option>
                </select>
              </Field>
            )}
            {!isTransfer && (
              <Field label="Category">
                <CategorySelect cats={cats} defaultValue={tx.categoryId} />
              </Field>
            )}
            <Field label="Status">
              <select name="status" defaultValue={tx.status} className="input">
                <option value="booked">Booked</option>
                <option value="pending">Pending</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </Field>
            {!isTransfer && (
              <Field label="Merchant">
                <input name="merchantName" defaultValue={tx.merchantName ?? ""} className="input" maxLength={120} />
              </Field>
            )}
            <Field label={tx.isManual ? "Description" : "Bank description"} className="sm:col-span-2">
              <input name="description" defaultValue={tx.description} className="input" required maxLength={300} />
            </Field>
            <Field label="Tags" hint="Comma separated">
              <input name="tags" defaultValue={tx.tags.join(", ")} className="input" />
            </Field>
            <Field label="Notes" className="sm:col-span-2">
              <textarea name="notes" defaultValue={tx.notes ?? ""} rows={2} className="input !h-auto py-3" maxLength={2000} />
            </Field>
          </div>
          <SubmitButton>Save changes</SubmitButton>
        </form>
      </Card>

      {!isTransfer && tx.type === "expense" && (
        <Link href={`/transactions/new?type=refund&refundOf=${tx.id}`} className="btn btn-secondary w-full">Record a refund for this</Link>
      )}

      {!isTransfer && sortedCandidates.length > 0 && (
        <Card title="Is this a transfer between your accounts?">
          <p className="mb-3 text-sm text-muted">Link it to the matching movement so it stops counting as {tx.amountMinor < 0 ? "spending" : "income"}.</p>
          <ul className="divide-y divide-line">
            {sortedCandidates.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3 py-2.5">
                <span className="min-w-0 text-sm">
                  <span className="block truncate font-semibold">{c.merchantName ?? c.description}</span>
                  <span className="text-xs text-muted">{accName.get(c.accountId)} · {c.occurredOn}</span>
                </span>
                <Money minor={c.amountMinor} currency={c.currency} locale={user.locale} signed className="text-sm font-semibold" />
                <form action={linkAsTransfer}>
                  <input type="hidden" name="id" value={tx.id} />
                  <input type="hidden" name="otherId" value={c.id} />
                  <SubmitButton className="btn btn-secondary btn-sm" pendingText="…">Link</SubmitButton>
                </form>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {duplicates.length > 0 && (
        <Card title="Possible duplicates">
          <p className="mb-3 text-sm text-muted">Same account and amount within 3 days. Remove the copy so it isn't counted twice.</p>
          <ul className="divide-y divide-line">
            {duplicates.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-3 py-2.5">
                <Link href={`/transactions/${d.id}`} className="min-w-0 text-sm">
                  <span className="block truncate font-semibold">{d.merchantName ?? d.description}</span>
                  <span className="text-xs text-muted">{d.occurredOn} · {d.isManual ? "manual" : "imported"}</span>
                </Link>
                <form action={resolveDuplicate}>
                  <input type="hidden" name="keepId" value={tx.id} />
                  <input type="hidden" name="dropId" value={d.id} />
                  <SubmitButton className="btn btn-danger btn-sm" pendingText="…">Remove copy</SubmitButton>
                </form>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <DangerZone label={isTransfer ? "Delete transfer (both sides)" : "Delete transaction"}>
        <form action={deleteTransaction}>
          <input type="hidden" name="id" value={tx.id} />
          <SubmitButton className="btn btn-danger">Yes, delete</SubmitButton>
        </form>
      </DangerZone>
    </div>
  );
}
