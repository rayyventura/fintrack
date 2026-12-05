import { requireUser } from "@/server/session";
import { listAccountsWithBalances } from "@/server/queries";
import { importCsv } from "@/server/actions/import";
import { Card, Empty, Field, Flash, PageHeader, first } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { DownloadIcon } from "@/components/icons";
import Link from "next/link";
import { getI18n } from "@/i18n/server";

export async function generateMetadata() {
  const { m } = await getI18n();
  return { title: m.nav.import };
}

export default async function ImportPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const { m } = await getI18n();
  const im = m.importPage;
  const accounts = await listAccountsWithBalances(user.id);
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <PageHeader title={m.nav.import} />
      <Flash error={first(sp.error)} notice={first(sp.notice)} />

      <Card title={im.importTitle}>
        {accounts.length === 0 ? (
          <Empty title={m.newTx.accountFirst} action={<Link href="/accounts" className="btn btn-primary">{m.newTx.addAccount}</Link>} />
        ) : (
          <form action={importCsv} className="space-y-4">
            <Field label={im.intoAccount}>
              <select name="accountId" className="input" required>
                {accounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}
              </select>
            </Field>
            <Field label={im.file} hint={im.fileHint}>
              <input type="file" name="file" accept=".csv,text/csv" className="input !h-auto py-3 file:mr-3 file:rounded-full file:border-0 file:bg-accent-soft file:px-4 file:py-1.5 file:text-sm file:font-semibold file:text-accent" required />
            </Field>
            <SubmitButton pendingText={im.importing}>{im.import}</SubmitButton>
            <ul className="space-y-1 text-xs text-muted">
              {im.notes.map((n) => <li key={n}>• {n}</li>)}
            </ul>
          </form>
        )}
      </Card>

      <Card title={im.exportTitle}>
        <p className="mb-4 text-sm text-muted">{im.exportBody}</p>
        <div className="flex flex-wrap gap-2">
          <a href="/api/export?format=csv" className="btn btn-secondary"><DownloadIcon width={18} height={18} />{im.exportCsv}</a>
          <a href="/api/export?format=json" className="btn btn-secondary"><DownloadIcon width={18} height={18} />{im.exportJson}</a>
        </div>
      </Card>
    </div>
  );
}
