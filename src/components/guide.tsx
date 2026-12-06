import Link from "next/link";
import type { GuideProgress } from "@/server/queries";
import type { Messages } from "@/i18n/messages";
import { fmt } from "@/i18n/config";
import { hideGuide, skipGuideStep, unskipGuideStep } from "@/server/actions/guide";
import type { GuideStep } from "@/domain/guide";
import { Progress, cx } from "./ui";
import { SubmitButton } from "./submit-button";
import { PieIcon, PlusIcon, SparkIcon, TagIcon, UploadIcon, WalletIcon } from "./icons";

const STEPS = [
  { key: "account", href: "/accounts", Icon: WalletIcon },
  { key: "transaction", href: "/transactions/new", Icon: PlusIcon },
  { key: "import", href: "/import", Icon: UploadIcon },
  { key: "budget", href: "/budgets", Icon: PieIcon },
  { key: "rule", href: "/categories", Icon: TagIcon },
  { key: "claude", href: "/settings#claude", Icon: SparkIcon },
] as const satisfies readonly { key: GuideStep; href: string; Icon: unknown }[];

type Status = "done" | "skipped" | "todo";

/**
 * Getting-started checklist: what to do next, where to click, and how far along you are.
 * Each step can be skipped (and un-skipped); "Skip guide" hides the whole thing until
 * it's brought back from Settings. Doing a step always wins over having skipped it.
 */
export function Guide({ progress, skipped, m }: { progress: GuideProgress; skipped: GuideStep[]; m: Messages["guide"] }) {
  const statusOf = (key: GuideStep): Status => (progress[key] ? "done" : skipped.includes(key) ? "skipped" : "todo");
  const done = STEPS.filter((s) => statusOf(s.key) === "done").length;
  const skippedCount = STEPS.filter((s) => statusOf(s.key) === "skipped").length;
  const handled = done + skippedCount;
  const next = STEPS.find((s) => statusOf(s.key) === "todo")?.key;
  const summary =
    handled === STEPS.length
      ? m.allDone
      : skippedCount > 0
        ? fmt(m.progressWithSkipped, { done, total: STEPS.length, skipped: skippedCount })
        : fmt(m.progress, { done, total: STEPS.length });

  return (
    <section className="card" aria-labelledby="guide-title">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h2 id="guide-title" className="text-[17px] font-bold">{m.title}</h2>
          <p className="text-sm text-muted">{summary}</p>
        </div>
        <form action={hideGuide}>
          <SubmitButton className="btn btn-secondary btn-sm" pendingText="…">{m.hide}</SubmitButton>
        </form>
      </div>
      <Progress pct={Math.round((handled / STEPS.length) * 100)} />
      <ol className="mt-4 space-y-2">
        {STEPS.map(({ key, href, Icon }, i) => {
          const status = statusOf(key);
          const step = m.steps[key];
          const open = key === next;
          return (
            <li key={key}>
              <details open={open} className={cx("group rounded-2xl px-3 py-2.5", open ? "bg-accent-soft" : "bg-subtle")}>
                <summary className="flex cursor-pointer list-none items-center gap-3">
                  <span
                    className={cx(
                      "flex h-9 w-9 shrink-0 items-center justify-center rounded-full",
                      status === "done" ? "bg-positive text-white" : status === "skipped" ? "bg-card text-muted" : "bg-card text-accent",
                    )}
                    aria-hidden="true"
                  >
                    {status === "done" ? (
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 5 5 9-10" /></svg>
                    ) : status === "skipped" ? (
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="m6 6 6 6-6 6M13 6l6 6-6 6" /></svg>
                    ) : (
                      <Icon width={18} height={18} />
                    )}
                  </span>
                  <span className={cx("flex-1 text-[15px] font-semibold", status !== "todo" && "text-muted line-through decoration-1")}>
                    {i + 1}. {step.title}
                  </span>
                  {status === "done" && <span className="text-xs font-semibold text-positive">{m.done}</span>}
                  {status === "skipped" && <span className="text-xs font-semibold text-muted">{m.skipped}</span>}
                </summary>
                <div className="mt-2 pl-12">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted">{m.whereLabel}</p>
                  <p className="mt-0.5 text-sm">{step.where}</p>
                  {"tip" in step && <p className="mt-1 text-sm italic text-muted">{step.tip}</p>}
                  {status === "todo" && (
                    <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
                      <form action={skipGuideStep}>
                        <input type="hidden" name="step" value={key} />
                        <SubmitButton className="btn btn-secondary btn-sm" pendingText="…">{m.skipStep}</SubmitButton>
                      </form>
                      <Link href={href} className="btn btn-primary btn-sm">
                        {step.cta}
                      </Link>
                    </div>
                  )}
                  {status === "skipped" && (
                    <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
                      <form action={unskipGuideStep}>
                        <input type="hidden" name="step" value={key} />
                        <SubmitButton className="btn btn-secondary btn-sm" pendingText="…">{m.undoSkip}</SubmitButton>
                      </form>
                      <Link href={href} className="btn btn-primary btn-sm">
                        {step.cta}
                      </Link>
                    </div>
                  )}
                </div>
              </details>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
