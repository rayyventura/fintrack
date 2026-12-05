import Link from "next/link";
import { requireUser } from "@/server/session";
import { listAccountsWithBalances, listCategories, listTransactions, type TxFilters } from "@/server/queries";
import { quickAddTransaction } from "@/server/actions/transactions";
import { Card, Empty, Flash, PageHeader, first } from "@/components/ui";
import { TxRow } from "@/components/tx-row";
import { PlusIcon, SearchIcon } from "@/components/icons";
import { SubmitButton } from "@/components/submit-button";
import { formatDateLabel, isValidIsoDate } from "@/domain/dates";
import { TX_STATUSES, TX_TYPES } from "@/server/db/schema";
import { getI18n } from "@/i18n/server";
import { fmt, plural } from "@/i18n/config";

export async function generateMetadata() {
  const { m } = await getI18n();
  return { title: m.nav.transactions };
}
const UUID = /^[0-9a-f-]{36}$/i;

export default async function TransactionsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const { m, intl } = await getI18n();
  const tm = m.transactions;
  const f: TxFilters = {};
  const q = first(sp.q)?.trim().slice(0, 100);
  if (q) f.q = q;
  const acc = first(sp.accountId);
  if (acc && UUID.test(acc)) f.accountId = acc;
  const cat = first(sp.categoryId);
  if (cat === "none" || (cat && UUID.test(cat))) f.categoryId = cat;
  const type = first(sp.type);
  if (type && (TX_TYPES as readonly string[]).includes(type)) f.type = type;
  const status = first(sp.status);
  if (status && (TX_STATUSES as readonly string[]).includes(status)) f.status = status;
  const from = first(sp.from);
  if (from && isValidIsoDate(from)) f.from = from;
  const to = first(sp.to);
  if (to && isValidIsoDate(to)) f.to = to;
  const page = Math.max(1, Number(first(sp.page)) || 1);

  const [accounts, cats, list] = await Promise.all([
    listAccountsWithBalances(user.id, true),
    listCategories(user.id),
    listTransactions(user.id, f, page),
  ]);
  const pages = Math.max(1, Math.ceil(list.total / list.pageSize));
  const qs = (extra: Record<string, string | number>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...f, page })) if (v) p.set(k, String(v));
    for (const [k, v] of Object.entries(extra)) p.set(k, String(v));
    return `?${p.toString()}`;
  };
  const groups: { date: string; rows: typeof list.rows }[] = [];
  for (const r of list.rows) {
    const g = groups[groups.length - 1];
    if (g && g.date === r.tx.occurredOn) g.rows.push(r);
    else groups.push({ date: r.tx.occurredOn, rows: [r] });
  }
  const filtered = Object.keys(f).length > 0;
  const currentPath = `/transactions${qs({})}`;

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title={m.nav.transactions}
        subtitle={plural(list.total, tm.count)}
        action={<Link href="/transactions/new" className="btn btn-primary"><PlusIcon width={18} height={18} />{m.common.add}</Link>}
      />
      <Flash error={first(sp.error)} notice={first(sp.notice)} />

      {accounts.length > 0 && (
        <form action={quickAddTransaction} className="mb-3 flex gap-2">
          <input type="hidden" name="returnTo" value={currentPath} />
          <input name="text" className="input flex-1" placeholder={tm.quickAddPlaceholder} aria-label={m.common.quickAdd} autoComplete="off" required />
          <select name="accountId" className="input hidden w-40 sm:block" aria-label={m.tx.form.account} defaultValue={f.accountId ?? accounts.find((a) => !a.isArchived)?.id}>
            {accounts.filter((a) => !a.isArchived).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
          <SubmitButton pendingText="…">{m.common.add}</SubmitButton>
        </form>
      )}

      <form className="card mb-4 !p-3" role="search">
        <div className="relative">
          <SearchIcon width={18} height={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
          <input name="q" defaultValue={f.q} className="input !pl-11" placeholder={tm.searchPlaceholder} aria-label={tm.search} />
        </div>
        <details className="mt-2" open={filtered && !f.q}>
          <summary className="cursor-pointer px-1 py-1 text-sm font-semibold text-accent">{tm.filters}</summary>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
            <select name="accountId" defaultValue={f.accountId ?? ""} className="input" aria-label={m.tx.form.account}>
              <option value="">{tm.allAccounts}</option>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
            <select name="categoryId" defaultValue={f.categoryId ?? ""} className="input" aria-label={m.tx.form.category}>
              <option value="">{tm.allCategories}</option>
              <option value="none">{m.common.uncategorised}</option>
              {cats.map((c) => <option key={c.id} value={c.id}>{c.parentId ? "  › " : ""}{c.name}</option>)}
            </select>
            <select name="type" defaultValue={f.type ?? ""} className="input" aria-label={tm.type}>
              <option value="">{tm.allTypes}</option>
              {TX_TYPES.map((t) => <option key={t} value={t}>{m.tx.types[t]}</option>)}
            </select>
            <select name="status" defaultValue={f.status ?? ""} className="input" aria-label={m.tx.form.status}>
              <option value="">{tm.anyStatus}</option>
              {TX_STATUSES.map((t) => <option key={t} value={t}>{m.tx.statuses[t]}</option>)}
            </select>
            <input type="date" name="from" defaultValue={f.from} className="input" aria-label={tm.from} />
            <input type="date" name="to" defaultValue={f.to} className="input" aria-label={tm.to} />
          </div>
          <div className="mt-3 flex gap-2">
            <button className="btn btn-primary btn-sm">{tm.apply}</button>
            {filtered && <Link href="/transactions" className="btn btn-secondary btn-sm">{tm.clear}</Link>}
          </div>
        </details>
      </form>

      {list.rows.length === 0 ? (
        <Card>
          <Empty title={filtered ? tm.noMatchTitle : tm.emptyTitle}>
            {filtered ? tm.noMatchBody : tm.emptyBody}
          </Empty>
        </Card>
      ) : (
        <div className="space-y-4">
          {groups.map((g) => (
            <Card key={g.date}>
              <h2 className="mb-1 text-[13px] font-semibold text-muted">{formatDateLabel(g.date, user.today, intl, { today: m.common.today, yesterday: m.common.yesterday })}</h2>
              <ul>{g.rows.map((r) => <TxRow key={r.tx.id} row={r} locale={user.locale} showAccount={!f.accountId} />)}</ul>
            </Card>
          ))}
        </div>
      )}

      {pages > 1 && (
        <nav className="mt-6 flex items-center justify-center gap-3" aria-label={tm.pagination}>
          {page > 1 && <Link href={`/transactions${qs({ page: page - 1 })}`} className="btn btn-secondary btn-sm">{tm.previous}</Link>}
          <span className="text-sm text-muted">{fmt(tm.page, { page, pages })}</span>
          {page < pages && <Link href={`/transactions${qs({ page: page + 1 })}`} className="btn btn-secondary btn-sm">{tm.next}</Link>}
        </nav>
      )}
    </div>
  );
}
