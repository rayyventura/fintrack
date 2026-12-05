import { requireUser } from "@/server/session";
import { deleteMyData, signOutAction, translateDefaultCategories, updateSettings } from "@/server/actions/settings";
import { Card, DangerZone, Field, Flash, PageHeader, first } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { getI18n } from "@/i18n/server";
import { fmt } from "@/i18n/config";

export async function generateMetadata() {
  const { m } = await getI18n();
  return { title: m.nav.settings };
}

const TIMEZONES = ["Europe/Lisbon", "Atlantic/Azores", "Atlantic/Madeira", "Europe/London", "Europe/Madrid", "Europe/Paris", "Europe/Berlin", "America/Sao_Paulo", "UTC"];

export default async function SettingsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const { m, locale } = await getI18n();
  const s = m.settings;
  const tzs = TIMEZONES.includes(user.timezone) ? TIMEZONES : [user.timezone, ...TIMEZONES];
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <PageHeader title={m.nav.settings} subtitle={user.email ?? undefined} />
      <Flash error={first(sp.error)} notice={first(sp.notice)} />

      <Card title={s.language}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted">{fmt(s.languageBody, { language: m.common.languages[locale] })}</p>
          <LocaleSwitcher />
        </div>
        <form action={translateDefaultCategories} className="mt-4 border-t border-line pt-4">
          <p className="mb-3 text-sm text-muted">{s.translateCategoriesBody}</p>
          <SubmitButton className="btn btn-secondary btn-sm">{s.translateCategories}</SubmitButton>
        </form>
      </Card>

      <Card title={s.preferences}>
        <form action={updateSettings} className="grid gap-4 sm:grid-cols-2">
          <Field label={s.timezone} hint={s.timezoneHint}>
            <select name="timezone" defaultValue={user.timezone} className="input">
              {tzs.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </Field>
          <Field label={s.numberFormat} hint={s.numberFormatHint}>
            <select name="locale" defaultValue={user.locale} className="input">
              <option value="pt-PT">Portugal (1 234,56 €)</option>
              <option value="pt-BR">Brasil (€ 1.234,56)</option>
              <option value="en-IE">Ireland (€1,234.56)</option>
              <option value="en-GB">UK (€1,234.56)</option>
            </select>
          </Field>
          <Field label={s.reportingCurrency} hint={s.reportingCurrencyHint}>
            <input value={user.currency} disabled className="input opacity-60" />
          </Field>
          <div className="self-end"><SubmitButton>{m.common.save}</SubmitButton></div>
        </form>
      </Card>

      <Card title={s.account}>
        <form action={signOutAction}>
          <button className="btn btn-secondary">{s.signOut}</button>
        </form>
      </Card>

      <DangerZone label={s.deleteAll}>
        <form action={deleteMyData} className="space-y-3">
          <p className="text-sm text-muted">{s.deleteAllBody}</p>
          <Field label={fmt(s.typeToConfirm, { word: s.deleteWord })}>
            <input name="confirm" className="input" autoComplete="off" />
          </Field>
          <SubmitButton className="btn btn-danger">{s.deleteEverything}</SubmitButton>
        </form>
      </DangerZone>
    </div>
  );
}
