import Link from "next/link";
import { MoneyInput } from "@/components/money-input";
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
import { addDays, formatDateLabel, shortDate } from "@/domain/dates";
import { explainRule } from "@/domain/categorisation";
import { findLikelyMatch } from "@/domain/dedup";
import { minorToDecimal } from "@/domain/money";
import { getI18n } from "@/i18n/server";

export async function generateMetadata() {
  const { m } = await getI18n();
  return { title: m.txDetail.title };
}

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
  const { m, intl } = await getI18n();
  const d = m.txDetail;
  const f = m.tx.form;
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
        <Avatar label={title} color={isTransfer ? "#00a3e0" : (category?.color ?? undefined)} size={64} />
        <p className="mt-3 text-[34px] font-bold tracking-tight">
          <Money minor={tx.amountMinor} currency={tx.currency} locale={user.locale} signed colored={!isTransfer} />
        </p>
        <h1 className="mt-1 text-lg font-semibold">{title}</h1>
        <p className="text-sm text-muted">
          {formatDateLabel(tx.occurredOn, user.today, intl, { today: m.common.today, yesterday: m.common.yesterday })} · {accName.get(tx.accountId)}
        </p>
        <div className="mt-2 flex flex-wrap justify-center gap-1.5">
          <Badge>{m.tx.types[tx.type]}</Badge>
          {tx.status !== "booked" && <Badge tone="warning">{m.tx.statuses[tx.status]}</Badge>}
          {!tx.isManual && <Badge tone="accent">{d.imported}</Badge>}
          {tx.tags.map((t) => <Badge key={t}>#{t}</Badge>)}
        </div>
      </section>

      {isTransfer && counterpart && (
        <Card>
          <p className="text-sm">
            {tx.amountMinor < 0 ? d.sentTo : d.receivedFrom}{" "}
            <Link className="font-semibold text-accent" href={`/transactions/${counterpart.id}`}>{accName.get(counterpart.accountId)}</Link>
            . {d.transferNote}
          </p>
          <form action={unlinkTransfer} className="mt-3">
            <input type="hidden" name="id" value={tx.id} />
            <SubmitButton className="btn btn-secondary btn-sm">{d.unlink}</SubmitButton>
          </form>
        </Card>
      )}

      {!isTransfer && (tx.categorySource === "rule" || tx.categorySource === "suggestion") && category && (
        <Card>
          {tx.categorySource === "rule" && rule[0] ? (
            <p className="text-sm text-muted">
              <span className="font-semibold text-ink">{d.byRule}</span> {explainRule(rule[0], category.name, m.rules.labels)}.{" "}
              <Link href="/categories" className="font-semibold text-accent">{d.editRules}</Link>
            </p>
          ) : (
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm text-muted">
                <span className="font-semibold text-ink">{d.suggested} {category.name}</span> {d.suggestedWhy}
              </p>
              <form action={acceptSuggestion}>
                <input type="hidden" name="id" value={tx.id} />
                <SubmitButton className="btn btn-primary btn-sm">{d.confirm}</SubmitButton>
              </form>
            </div>
          )}
        </Card>
      )}

      <Card title={d.details}>
        <form action={updateTransaction} className="space-y-4">
          <input type="hidden" name="id" value={tx.id} />
          {isTransfer && <input type="hidden" name="type" value={tx.type} />}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={f.amount} hint={isTransfer ? d.bothSides : undefined}>
              <MoneyInput name="amount" defaultMinor={Math.abs(tx.amountMinor)} currency={tx.currency} required />
            </Field>
            <Field label={f.date}>
              <input type="date" name="occurredOn" defaultValue={tx.occurredOn} className="input" required />
            </Field>
            {!isTransfer && (
              <Field label={m.transactions.type}>
                <select name="type" defaultValue={tx.type} className="input">
                  <option value="expense">{m.tx.types.expense}</option>
                  <option value="income">{m.tx.types.income}</option>
                  <option value="refund">{m.tx.types.refund}</option>
                  <option value="adjustment">{m.tx.types.adjustment}</option>
                </select>
              </Field>
            )}
            {!isTransfer && tx.type === "adjustment" && (
              <Field label={f.direction}>
                <select name="direction" defaultValue={tx.amountMinor < 0 ? "out" : "in"} className="input">
                  <option value="in">{f.increase}</option>
                  <option value="out">{f.decrease}</option>
                </select>
              </Field>
            )}
            {!isTransfer && (
              <Field label={f.category}>
                <CategorySelect cats={cats} defaultValue={tx.categoryId} />
              </Field>
            )}
            <Field label={f.status}>
              <select name="status" defaultValue={tx.status} className="input">
                <option value="booked">{m.tx.statuses.booked}</option>
                <option value="pending">{m.tx.statuses.pending}</option>
                <option value="cancelled">{m.tx.statuses.cancelled}</option>
              </select>
            </Field>
            {!isTransfer && (
              <Field label={f.merchant}>
                <input name="merchantName" defaultValue={tx.merchantName ?? ""} className="input" maxLength={120} />
              </Field>
            )}
            <Field label={tx.isManual ? f.description : d.bankDescription} className="sm:col-span-2">
              <input name="description" defaultValue={tx.description} className="input" required maxLength={300} />
            </Field>
            <Field label={f.tags} hint={f.tagsHint}>
              <input name="tags" defaultValue={tx.tags.join(", ")} className="input" />
            </Field>
            <Field label={f.notes} className="sm:col-span-2">
              <textarea name="notes" defaultValue={tx.notes ?? ""} rows={2} className="input !h-auto py-3" maxLength={2000} />
            </Field>
          </div>
          <SubmitButton>{d.saveChanges}</SubmitButton>
        </form>
      </Card>

      {!isTransfer && tx.type === "expense" && (
        <Link href={`/transactions/new?type=refund&refundOf=${tx.id}`} className="btn btn-secondary w-full">{d.recordRefund}</Link>
      )}

      {!isTransfer && sortedCandidates.length > 0 && (
        <Card title={d.isTransferTitle}>
          <p className="mb-3 text-sm text-muted">{tx.amountMinor < 0 ? d.linkHintSpending : d.linkHintIncome}</p>
          <ul className="divide-y divide-line">
            {sortedCandidates.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3 py-2.5">
                <span className="min-w-0 text-sm">
                  <span className="block truncate font-semibold">{c.merchantName ?? c.description}</span>
                  <span className="text-xs text-muted">{accName.get(c.accountId)} · {shortDate(c.occurredOn, intl)}</span>
                </span>
                <Money minor={c.amountMinor} currency={c.currency} locale={user.locale} signed className="text-sm font-semibold" />
                <form action={linkAsTransfer}>
                  <input type="hidden" name="id" value={tx.id} />
                  <input type="hidden" name="otherId" value={c.id} />
                  <SubmitButton className="btn btn-secondary btn-sm" pendingText="…">{d.link}</SubmitButton>
                </form>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {duplicates.length > 0 && (
        <Card title={d.duplicatesTitle}>
          <p className="mb-3 text-sm text-muted">{d.duplicatesBody}</p>
          <ul className="divide-y divide-line">
            {duplicates.map((dup) => (
              <li key={dup.id} className="flex items-center justify-between gap-3 py-2.5">
                <Link href={`/transactions/${dup.id}`} className="min-w-0 text-sm">
                  <span className="block truncate font-semibold">{dup.merchantName ?? dup.description}</span>
                  <span className="text-xs text-muted">{shortDate(dup.occurredOn, intl)} · {dup.isManual ? d.manual : d.importedLower}</span>
                </Link>
                <form action={resolveDuplicate}>
                  <input type="hidden" name="keepId" value={tx.id} />
                  <input type="hidden" name="dropId" value={dup.id} />
                  <SubmitButton className="btn btn-danger btn-sm" pendingText="…">{d.removeCopy}</SubmitButton>
                </form>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <DangerZone label={isTransfer ? d.deleteTransfer : d.deleteTransaction}>
        <form action={deleteTransaction}>
          <input type="hidden" name="id" value={tx.id} />
          <SubmitButton className="btn btn-danger">{d.yesDelete}</SubmitButton>
        </form>
      </DangerZone>
    </div>
  );
}
