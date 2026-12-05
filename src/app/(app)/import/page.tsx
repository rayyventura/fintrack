import { requireUser } from "@/server/session";
import { listAccountsWithBalances } from "@/server/queries";
import { importCsv } from "@/server/actions/import";
import { Card, Empty, Field, Flash, PageHeader, first } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { DownloadIcon } from "@/components/icons";
import Link from "next/link";

export const metadata = { title: "Import & export" };

export default async function ImportPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const accounts = await listAccountsWithBalances(user.id);
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <PageHeader title="Import & export" />
      <Flash error={first(sp.error)} notice={first(sp.notice)} />

      <Card title="Import a CSV">
        {accounts.length === 0 ? (
          <Empty title="Add an account first" action={<Link href="/accounts" className="btn btn-primary">Add account</Link>} />
        ) : (
          <form action={importCsv} className="space-y-4">
            <Field label="Into account">
              <select name="accountId" className="input" required>
                {accounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}
              </select>
            </Field>
            <Field label="CSV file" hint="Revolut and Wise statements work as-is. Other banks need Date, Description and Amount (or Debit/Credit) columns.">
              <input type="file" name="file" accept=".csv,text/csv" className="input !h-auto py-3 file:mr-3 file:rounded-full file:border-0 file:bg-accent-soft file:px-4 file:py-1.5 file:text-sm file:font-semibold file:text-accent" required />
            </Field>
            <SubmitButton pendingText="Importing…">Import</SubmitButton>
            <ul className="space-y-1 text-xs text-muted">
              <li>• Safe to re-import: rows already imported are skipped.</li>
              <li>• Rows matching something you entered manually (same amount, within 3 days) are merged into it, keeping your category and notes.</li>
              <li>• Declined and reverted rows, and rows in another currency, are skipped. Fees are deducted from the amount.</li>
              <li>• Your categorisation rules run on every imported row.</li>
            </ul>
          </form>
        )}
      </Card>

      <Card title="Export your data">
        <p className="mb-4 text-sm text-muted">Your data is yours. Download it any time.</p>
        <div className="flex flex-wrap gap-2">
          <a href="/api/export?format=csv" className="btn btn-secondary"><DownloadIcon width={18} height={18} />Transactions (CSV)</a>
          <a href="/api/export?format=json" className="btn btn-secondary"><DownloadIcon width={18} height={18} />Everything (JSON)</a>
        </div>
      </Card>
    </div>
  );
}
