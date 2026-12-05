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

export const metadata = { title: "Categories & rules" };

const MATCH = [
  { v: "contains", l: "contains" },
  { v: "starts_with", l: "starts with" },
  { v: "equals", l: "equals" },
  { v: "regex", l: "matches regex" },
];

export default async function CategoriesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const [cats, rules, aliases] = await Promise.all([listCategories(user.id, true), listRules(user.id), listAliases(user.id)]);
  const active = cats.filter((c) => !c.isArchived);
  const parents = cats.filter((c) => !c.parentId);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <PageHeader title="Categories & rules" subtitle="Rules categorise new transactions automatically. Your manual choices always win." />
      <Flash error={first(sp.error)} notice={first(sp.notice)} />

      <Card
        title={`Rules (${rules.length})`}
        action={
          <form action={applyRules}>
            <SubmitButton className="btn btn-secondary btn-sm" pendingText="Applying…">Apply rules</SubmitButton>
          </form>
        }
      >
        {rules.length === 0 ? (
          <p className="text-sm text-muted">No rules yet. Example: description contains “pingo doce” → Groceries.</p>
        ) : (
          <ul className="divide-y divide-line">
            {rules.map(({ rule, categoryName }) => (
              <li key={rule.id} className="flex items-center gap-3 py-2.5">
                <span className={`min-w-0 flex-1 text-sm ${rule.isEnabled ? "" : "opacity-50"}`}>
                  <span className="block">{explainRule(rule, categoryName)}</span>
                  <span className="text-xs text-muted">
                    Priority {rule.priority}
                    {rule.setMerchant && ` · renames to “${rule.setMerchant}”`}
                  </span>
                </span>
                <form action={toggleRule}>
                  <input type="hidden" name="id" value={rule.id} />
                  <input type="hidden" name="enable" value={rule.isEnabled ? "0" : "1"} />
                  <button className="btn btn-secondary btn-sm">{rule.isEnabled ? "Disable" : "Enable"}</button>
                </form>
                <form action={deleteRule}>
                  <input type="hidden" name="id" value={rule.id} />
                  <button className="btn btn-danger btn-sm" aria-label="Delete rule">✕</button>
                </form>
              </li>
            ))}
          </ul>
        )}
        <details className="mt-4">
          <summary className="cursor-pointer text-sm font-semibold text-accent">Add a rule</summary>
          <form action={createRule} className="mt-3 grid gap-3 sm:grid-cols-2">
            <Field label="Look at">
              <select name="field" className="input" defaultValue="any">
                <option value="any">Description or merchant</option>
                <option value="description">Bank description</option>
                <option value="merchant">Merchant</option>
              </select>
            </Field>
            <Field label="Match">
              <select name="matchType" className="input" defaultValue="contains">
                {MATCH.map((m) => <option key={m.v} value={m.v}>{m.l}</option>)}
              </select>
            </Field>
            <Field label="Text">
              <input name="matchValue" className="input" placeholder="pingo doce" required maxLength={200} />
            </Field>
            <Field label="Category">
              <CategorySelect cats={active} />
            </Field>
            <Field label="Rename merchant to" hint="Optional">
              <input name="setMerchant" className="input" maxLength={120} />
            </Field>
            <Field label="Priority" hint="Lower runs first">
              <input name="priority" type="number" min={0} max={10000} defaultValue={100} className="input" />
            </Field>
            <div className="sm:col-span-2"><SubmitButton>Add rule</SubmitButton></div>
          </form>
        </details>
      </Card>

      <Card title="Merchant names">
        <p className="mb-3 text-sm text-muted">Group messy bank descriptions under one name. The original description is always kept.</p>
        {aliases.length > 0 && (
          <ul className="mb-3 divide-y divide-line">
            {aliases.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span>
                  {MATCH.find((m) => m.v === a.matchType)?.l} “{a.pattern}” → <span className="font-semibold">{a.merchantName}</span>
                </span>
                <form action={deleteAlias}>
                  <input type="hidden" name="id" value={a.id} />
                  <button className="btn btn-danger btn-sm" aria-label="Delete alias">✕</button>
                </form>
              </li>
            ))}
          </ul>
        )}
        <form action={createAlias} className="grid gap-3 sm:grid-cols-4">
          <select name="matchType" className="input" defaultValue="starts_with" aria-label="Match">
            {MATCH.map((m) => <option key={m.v} value={m.v}>{m.l}</option>)}
          </select>
          <input name="pattern" className="input" placeholder="AMZN" required aria-label="Pattern" />
          <input name="merchantName" className="input" placeholder="Amazon" required aria-label="Merchant name" />
          <SubmitButton>Add</SubmitButton>
        </form>
      </Card>

      <Card title="Categories">
        <ul className="divide-y divide-line">
          {parents.map((p) => (
            <li key={p.id} className="py-2">
              <CategoryEdit c={p} />
              <ul className="ml-6">
                {cats.filter((c) => c.parentId === p.id).map((c) => (
                  <li key={c.id} className="py-1"><CategoryEdit c={c} /></li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
        <details className="mt-4">
          <summary className="cursor-pointer text-sm font-semibold text-accent">Add a category</summary>
          <form action={createCategory} className="mt-3 grid gap-3 sm:grid-cols-2">
            <Field label="Name"><input name="name" className="input" required maxLength={60} /></Field>
            <Field label="Kind">
              <select name="kind" className="input" defaultValue="expense">
                <option value="expense">Expense</option>
                <option value="income">Income</option>
                <option value="both">Both</option>
              </select>
            </Field>
            <Field label="Parent" hint="Optional, makes it a subcategory">
              <select name="parentId" className="input" defaultValue="">
                <option value="">None</option>
                {parents.filter((p) => !p.isArchived).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </Field>
            <Field label="Colour"><input type="color" name="color" defaultValue="#4e5bf2" className="input !p-1" /></Field>
            <div className="sm:col-span-2"><SubmitButton>Add category</SubmitButton></div>
          </form>
        </details>
      </Card>
    </div>
  );
}

function CategoryEdit({ c }: { c: { id: string; name: string; color: string | null; kind: string; isArchived: boolean } }) {
  return (
    <details>
      <summary className={`flex cursor-pointer list-none items-center gap-2 text-sm ${c.isArchived ? "opacity-50" : ""}`}>
        <span className="h-3 w-3 rounded-full" style={{ background: c.color ?? "#8b93a1" }} />
        <span className="font-medium">{c.name}</span>
        <Badge>{c.kind}</Badge>
        {c.isArchived && <Badge>archived</Badge>}
      </summary>
      <form action={updateCategory} className="mt-2 flex flex-wrap items-center gap-2">
        <input type="hidden" name="id" value={c.id} />
        <input name="name" defaultValue={c.name} className="input !h-10 max-w-48" required maxLength={60} aria-label="Name" />
        <input type="color" name="color" defaultValue={c.color ?? "#8b93a1"} className="input !h-10 !w-14 !p-1" aria-label="Colour" />
        <label className="flex items-center gap-1.5 text-xs"><input type="checkbox" name="isArchived" defaultChecked={c.isArchived} /> Archived</label>
        <button className="btn btn-secondary btn-sm">Save</button>
      </form>
    </details>
  );
}
