import { requireUser } from "@/server/session";
import { deleteMyData, signOutAction, updateSettings } from "@/server/actions/settings";
import { Card, DangerZone, Field, Flash, PageHeader, first } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";

export const metadata = { title: "Settings" };

const TIMEZONES = ["Europe/Lisbon", "Atlantic/Azores", "Atlantic/Madeira", "Europe/London", "Europe/Madrid", "Europe/Paris", "Europe/Berlin", "America/Sao_Paulo", "UTC"];

export default async function SettingsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const tzs = TIMEZONES.includes(user.timezone) ? TIMEZONES : [user.timezone, ...TIMEZONES];
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <PageHeader title="Settings" subtitle={user.email ?? undefined} />
      <Flash error={first(sp.error)} notice={first(sp.notice)} />
      <Card title="Preferences">
        <form action={updateSettings} className="grid gap-4 sm:grid-cols-2">
          <Field label="Timezone" hint="Decides what “today” means">
            <select name="timezone" defaultValue={user.timezone} className="input">
              {tzs.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </Field>
          <Field label="Number format">
            <select name="locale" defaultValue={user.locale} className="input">
              <option value="pt-PT">Portugal (1 234,56 €)</option>
              <option value="pt-BR">Brasil (€ 1.234,56)</option>
              <option value="en-IE">Ireland (€1,234.56)</option>
              <option value="en-GB">UK (€1,234.56)</option>
            </select>
          </Field>
          <Field label="Reporting currency" hint="EUR. Multi-currency reporting is on the roadmap.">
            <input value={user.currency} disabled className="input opacity-60" />
          </Field>
          <div className="self-end"><SubmitButton>Save</SubmitButton></div>
        </form>
      </Card>
      <Card title="Account">
        <form action={signOutAction}>
          <button className="btn btn-secondary">Sign out</button>
        </form>
      </Card>
      <DangerZone label="Delete all my data">
        <form action={deleteMyData} className="space-y-3">
          <p className="text-sm text-muted">Permanently deletes your accounts, transactions, budgets, goals and login. Export first if you want a copy.</p>
          <Field label='Type "DELETE" to confirm'>
            <input name="confirm" className="input" autoComplete="off" />
          </Field>
          <SubmitButton className="btn btn-danger">Delete everything</SubmitButton>
        </form>
      </DangerZone>
    </div>
  );
}
