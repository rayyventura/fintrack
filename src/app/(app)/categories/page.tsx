import { requireUser } from "@/server/session";
import { listAliases, listCategories, listRules } from "@/server/queries";
import {
  applyRules,
  createAlias,
  createCategory,
  createRule,
  deleteAlias,
  deleteRule,
  toggleRule,
  updateCategory,
} from "@/server/actions/categories";
import { Badge, Card, Field, Flash, PageHeader, first } from "@/components/ui";
import { CategorySelect } from "@/components/tx-form";
import { SubmitButton } from "@/components/submit-button";
import { explainRule } from "@/domain/categorisation";
import { getI18n } from "@/i18n/server";
import { fmt } from "@/i18n/config";
import type { Messages } from "@/i18n/messages";
import { MATCH_TYPES } from "@/server/db/schema";

export async function generateMetadata() {
  const { m } = await getI18n();
  return { title: m.nav.categories };
}

export default async function CategoriesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const { m } = await getI18n();
  const cm = m.categories;
  const rl = m.rules;
  const [cats, rules, aliases] = await Promise.all([listCategories(user.id, true), listRules(user.id), listAliases(user.id)]);
  const active = cats.filter((c) => !c.isArchived);
  const parents = cats.filter((c) => !c.parentId);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <PageHeader title={m.nav.categories} subtitle={cm.subtitle} />
      <Flash error={first(sp.error)} notice={first(sp.notice)} />

      <Card
        title={fmt(rl.title, { n: rules.length })}
        action={
          <form action={applyRules}>
            <SubmitButton className="btn btn-secondary btn-sm" pendingText={rl.applying}>{rl.apply}</SubmitButton>
          </form>
        }
      >
        {rules.length === 0 ? (
          <p className="text-sm text-muted">{rl.empty}</p>
        ) : (
          <ul className="divide-y divide-line">
            {rules.map(({ rule, categoryName }) => (
              <li key={rule.id} className="flex items-center gap-3 py-2.5">
                <span className={`min-w-0 flex-1 text-sm ${rule.isEnabled ? "" : "opacity-50"}`}>
                  <span className="block">{explainRule(rule, categoryName, rl.labels)}</span>
                  <span className="text-xs text-muted">
                    {fmt(rl.priorityN, { n: rule.priority })}
                    {rule.setMerchant && ` · ${fmt(rl.renamesTo, { name: rule.setMerchant })}`}
                  </span>
                </span>
                <form action={toggleRule}>
                  <input type="hidden" name="id" value={rule.id} />
                  <input type="hidden" name="enable" value={rule.isEnabled ? "0" : "1"} />
                  <button className="btn btn-secondary btn-sm">{rule.isEnabled ? rl.disable : rl.enable}</button>
                </form>
                <form action={deleteRule}>
                  <input type="hidden" name="id" value={rule.id} />
                  <button className="btn btn-danger btn-sm" aria-label={rl.deleteRule}>✕</button>
                </form>
              </li>
            ))}
          </ul>
        )}
        <details className="mt-4">
          <summary className="cursor-pointer text-sm font-semibold text-accent">{rl.addTitle}</summary>
          <form action={createRule} className="mt-3 grid gap-3 sm:grid-cols-2">
            <Field label={rl.lookAt}>
              <select name="field" className="input" defaultValue="any">
                <option value="any">{rl.fieldOptions.any}</option>
                <option value="description">{rl.fieldOptions.description}</option>
                <option value="merchant">{rl.fieldOptions.merchant}</option>
              </select>
            </Field>
            <Field label={rl.match}>
              <select name="matchType" className="input" defaultValue="contains">
                {MATCH_TYPES.map((t) => <option key={t} value={t}>{rl.matchOptions[t]}</option>)}
              </select>
            </Field>
            <Field label={rl.text}>
              <input name="matchValue" className="input" placeholder="pingo doce" required maxLength={200} />
            </Field>
            <Field label={m.tx.form.category}>
              <CategorySelect cats={active} />
            </Field>
            <Field label={rl.renameTo} hint={m.common.optional}>
              <input name="setMerchant" className="input" maxLength={120} />
            </Field>
            <Field label={rl.priority} hint={rl.priorityHint}>
              <input name="priority" type="number" min={0} max={10000} defaultValue={100} className="input" />
            </Field>
            <div className="sm:col-span-2"><SubmitButton>{rl.add}</SubmitButton></div>
          </form>
        </details>
      </Card>

      <Card title={cm.merchantNames}>
        <p className="mb-3 text-sm text-muted">{cm.merchantNamesBody}</p>
        {aliases.length > 0 && (
          <ul className="mb-3 divide-y divide-line">
            {aliases.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span>
                  {rl.matchOptions[a.matchType as keyof typeof rl.matchOptions] ?? a.matchType} “{a.pattern}” → <span className="font-semibold">{a.merchantName}</span>
                </span>
                <form action={deleteAlias}>
                  <input type="hidden" name="id" value={a.id} />
                  <button className="btn btn-danger btn-sm" aria-label={cm.deleteAlias}>✕</button>
                </form>
              </li>
            ))}
          </ul>
        )}
        <form action={createAlias} className="grid gap-3 sm:grid-cols-4">
          <select name="matchType" className="input" defaultValue="starts_with" aria-label={rl.match}>
            {MATCH_TYPES.map((t) => <option key={t} value={t}>{rl.matchOptions[t]}</option>)}
          </select>
          <input name="pattern" className="input" placeholder="AMZN" required aria-label={cm.pattern} />
          <input name="merchantName" className="input" placeholder="Amazon" required aria-label={cm.merchantName} />
          <SubmitButton>{m.common.add}</SubmitButton>
        </form>
      </Card>

      <Card title={cm.title}>
        <ul className="divide-y divide-line">
          {parents.map((p) => (
            <li key={p.id} className="py-2">
              <CategoryEdit c={p} m={m} />
              <ul className="ml-6">
                {cats.filter((c) => c.parentId === p.id).map((c) => (
                  <li key={c.id} className="py-1"><CategoryEdit c={c} m={m} /></li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
        <details className="mt-4">
          <summary className="cursor-pointer text-sm font-semibold text-accent">{cm.addTitle}</summary>
          <form action={createCategory} className="mt-3 grid gap-3 sm:grid-cols-2">
            <Field label={cm.name}><input name="name" className="input" required maxLength={60} /></Field>
            <Field label={cm.kind}>
              <select name="kind" className="input" defaultValue="expense">
                <option value="expense">{cm.kinds.expense}</option>
                <option value="income">{cm.kinds.income}</option>
                <option value="both">{cm.kinds.both}</option>
              </select>
            </Field>
            <Field label={cm.parent} hint={cm.parentHint}>
              <select name="parentId" className="input" defaultValue="">
                <option value="">{cm.none}</option>
                {parents.filter((p) => !p.isArchived).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </Field>
            <Field label={cm.colour}><input type="color" name="color" defaultValue="#4e5bf2" className="input !p-1" /></Field>
            <div className="sm:col-span-2"><SubmitButton>{cm.add}</SubmitButton></div>
          </form>
        </details>
      </Card>
    </div>
  );
}

function CategoryEdit({ c, m }: { c: { id: string; name: string; color: string | null; kind: string; isArchived: boolean }; m: Messages }) {
  const cm = m.categories;
  return (
    <details>
      <summary className={`flex cursor-pointer list-none items-center gap-2 text-sm ${c.isArchived ? "opacity-50" : ""}`}>
        <span className="h-3 w-3 rounded-full" style={{ background: c.color ?? "#8b93a1" }} />
        <span className="font-medium">{c.name}</span>
        <Badge>{cm.kinds[c.kind as keyof typeof cm.kinds] ?? c.kind}</Badge>
        {c.isArchived && <Badge>{cm.archivedLower}</Badge>}
      </summary>
      <form action={updateCategory} className="mt-2 flex flex-wrap items-center gap-2">
        <input type="hidden" name="id" value={c.id} />
        <input name="name" defaultValue={c.name} className="input !h-10 max-w-48" required maxLength={60} aria-label={cm.name} />
        <input type="color" name="color" defaultValue={c.color ?? "#8b93a1"} className="input !h-10 !w-14 !p-1" aria-label={cm.colour} />
        <label className="flex items-center gap-1.5 text-xs"><input type="checkbox" name="isArchived" defaultChecked={c.isArchived} /> {m.accounts.archived}</label>
        <button className="btn btn-secondary btn-sm">{m.common.save}</button>
      </form>
    </details>
  );
}
