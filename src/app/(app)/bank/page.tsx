import { and, desc, eq, inArray } from "drizzle-orm";
import { headers } from "next/headers";
import { requireUser } from "@/server/session";
import { getDb } from "@/server/db";
import { bankAccounts, bankConnections, financialAccounts } from "@/server/db/schema";
import { connectBank, disconnectBank, linkBankAccount, syncBankNow } from "@/server/actions/bank";
import { callbackUrl } from "@/server/banking/connections";
import { enableBankingConfigured, listAspsps, type Aspsp } from "@/server/banking/enablebanking";
import { Badge, Card, Empty, Field, Flash, PageHeader, first } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { getI18n } from "@/i18n/server";
import { fmt, plural } from "@/i18n/config";
import { shortDate } from "@/domain/dates";

export async function generateMetadata() {
  const { m } = await getI18n();
  return { title: m.nav.bank };
}

const COUNTRIES = ["PT", "DE", "ES", "FR", "LT"];

export default async function BankPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const { m, intl } = await getI18n();
  const b = m.bank;
  const configured = enableBankingConfigured();
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("x-forwarded-host") ?? h.get("host")}`;
  const country = COUNTRIES.includes(first(sp.country) ?? "") ? first(sp.country)! : "PT";

  const db = getDb();
  const conns = (
    await db.select().from(bankConnections).where(eq(bankConnections.userId, user.id)).orderBy(desc(bankConnections.createdAt))
  ).filter((c) => c.status !== "replaced" && !(c.status === "error" && !c.sessionEnc) && c.status !== "pending");
  const accounts = conns.length
    ? await db
        .select()
        .from(bankAccounts)
        .where(and(eq(bankAccounts.userId, user.id), inArray(bankAccounts.connectionId, conns.map((c) => c.id))))
    : [];
  const fintrackAccounts = await db
    .select({ id: financialAccounts.id, name: financialAccounts.name, currency: financialAccounts.currency })
    .from(financialAccounts)
    .where(and(eq(financialAccounts.userId, user.id), eq(financialAccounts.isArchived, false)));

  let aspsps: Aspsp[] | null = null;
  if (configured) {
    try {
      aspsps = (await listAspsps(country)).sort((x, y) => x.name.localeCompare(y.name));
    } catch (err) {
      console.error("[bank] aspsps", err);
    }
  }

  const date = (d: Date | null) => (d ? shortDate(d.toISOString().slice(0, 10), intl) : "");
  const tone = { active: "positive", expired: "warning", error: "danger", revoked: "neutral", replaced: "neutral", pending: "neutral" } as const;

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <PageHeader title={m.nav.bank} subtitle={b.intro} />
      <Flash error={first(sp.error)} notice={first(sp.notice)} />

      {!configured ? (
        <Card title={b.notConfigured}>
          <ol className="list-decimal space-y-1 pl-5 text-sm text-muted">
            {b.notConfiguredSteps.map((s) => (
              <li key={s}>{fmt(s, { url: callbackUrl(origin) })}</li>
            ))}
          </ol>
        </Card>
      ) : (
        <Card title={b.addTitle}>
          <form method="get" className="mb-3 flex flex-wrap items-end gap-2">
            <Field label={b.country} className="w-32">
              <select name="country" defaultValue={country} className="input">
                {COUNTRIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </Field>
            <button className="btn btn-secondary btn-sm mb-1">OK</button>
          </form>
          {aspsps === null ? (
            <p className="text-sm text-negative">{b.aspspUnavailable}</p>
          ) : (
            <form action={connectBank} className="space-y-4">
              <Field label={b.bank}>
                <select name="aspsp" className="input" required defaultValue="">
                  <option value="" disabled>…</option>
                  {aspsps.map((a) => (
                    <option key={`${a.name}|${a.country}`} value={`${a.name}|${a.country}`}>{a.name}</option>
                  ))}
                </select>
              </Field>
              <ul className="space-y-1 text-xs text-muted">
                {b.safety.map((s) => <li key={s}>• {s}</li>)}
              </ul>
              <div className="flex justify-end">
                <SubmitButton pendingText={b.connecting}>{b.connect}</SubmitButton>
              </div>
            </form>
          )}
        </Card>
      )}

      <Card title={b.connectionsTitle}>
        {conns.length === 0 ? (
          <Empty title={b.noConnections} />
        ) : (
          <ul className="divide-y divide-line">
            {conns.map((c) => {
              const daysLeft = c.validUntil ? Math.ceil((c.validUntil.getTime() - Date.now()) / 86_400_000) : null;
              const mine = accounts.filter((a) => a.connectionId === c.id);
              return (
                <li key={c.id} className="space-y-3 py-4 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span>
                      <span className="mr-2 font-semibold">{c.aspspName}</span>
                      <Badge tone={tone[c.status]}>{b.statuses[c.status]}</Badge>
                      <span className="block text-xs text-muted">
                        {c.lastSyncedAt ? fmt(b.lastSynced, { date: date(c.lastSyncedAt) }) : b.neverSynced}
                        {c.validUntil && c.status === "active" ? ` · ${fmt(b.validUntil, { date: date(c.validUntil) })}` : ""}
                      </span>
                    </span>
                    <div className="flex gap-2">
                      {c.status === "active" && (
                        <form action={syncBankNow}>
                          <input type="hidden" name="connectionId" value={c.id} />
                          <SubmitButton className="btn btn-secondary btn-sm" pendingText={b.syncing}>{b.syncNow}</SubmitButton>
                        </form>
                      )}
                      {(c.status === "expired" || (daysLeft !== null && daysLeft <= 14)) && configured && (
                        <form action={connectBank}>
                          <input type="hidden" name="aspsp" value={`${c.aspspName}|${c.aspspCountry}`} />
                          <SubmitButton className="btn btn-primary btn-sm" pendingText={b.connecting}>{b.reconnect}</SubmitButton>
                        </form>
                      )}
                      {c.status !== "revoked" && (
                        <form action={disconnectBank}>
                          <input type="hidden" name="connectionId" value={c.id} />
                          <SubmitButton className="btn btn-danger btn-sm" pendingText="…">{b.disconnect}</SubmitButton>
                        </form>
                      )}
                    </div>
                  </div>
                  {c.status === "active" && daysLeft !== null && daysLeft <= 14 && (
                    <p className="text-sm text-warning">{plural(Math.max(daysLeft, 0), b.expiringSoon)}</p>
                  )}
                  {c.lastError && c.status !== "active" && <p className="text-xs text-negative">{fmt(b.lastError, { error: c.lastError })}</p>}

                  {mine.map((a) => (
                    <form key={a.id} action={linkBankAccount} className="rounded-2xl bg-subtle p-3">
                      <input type="hidden" name="bankAccountId" value={a.id} />
                      <p className="mb-2 text-sm font-semibold">
                        {a.name ?? c.aspspName} <span className="font-normal text-muted">{a.ibanMasked} · {a.currency}</span>
                      </p>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <Field label={b.linkTo}>
                          <select name="financialAccountId" defaultValue={a.financialAccountId ?? ""} className="input">
                            <option value="">{b.dontSync}</option>
                            {fintrackAccounts
                              .filter((f) => f.currency === a.currency)
                              .map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                          </select>
                        </Field>
                        <Field label={b.syncFrom} hint={b.syncFromHint}>
                          <input type="date" name="syncFrom" defaultValue={a.syncFrom ?? user.today} className="input" />
                        </Field>
                      </div>
                      {a.lastError && <p className="mt-2 text-xs text-negative">{fmt(b.lastError, { error: a.lastError })}</p>}
                      <div className="mt-3 flex justify-end">
                        <SubmitButton className="btn btn-secondary btn-sm">{b.saveLink}</SubmitButton>
                      </div>
                    </form>
                  ))}
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <Card title={b.howItWorksTitle}>
        <ul className="space-y-1 text-sm text-muted">
          {b.howItWorks.map((s) => <li key={s}>• {s}</li>)}
        </ul>
      </Card>
    </div>
  );
}
