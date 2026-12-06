import Link from "next/link";
import type { GuideProgress } from "@/server/queries";
import type { Messages } from "@/i18n/messages";
import { fmt } from "@/i18n/config";
import { hideGuide } from "@/server/actions/guide";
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
] as const;

/** Getting-started checklist: what to do next, where to click, and how far along you are. */
export function Guide({ progress, m }: { progress: GuideProgress; m: Messages["guide"] }) {
  const done = STEPS.filter((s) => progress[s.key]).length;
  const next = STEPS.find((s) => !progress[s.key])?.key;
  return (
    <section className="card" aria-labelledby="guide-title">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h2 id="guide-title" className="text-[17px] font-bold">{m.title}</h2>
          <p className="text-sm text-muted">{done === STEPS.length ? m.allDone : fmt(m.progress, { done, total: STEPS.length })}</p>
        </div>
        <form action={hideGuide}>
          <SubmitButton className="btn btn-secondary btn-sm" pendingText="…">{m.hide}</SubmitButton>
        </form>
      </div>
      <Progress pct={Math.round((done / STEPS.length) * 100)} />
      <ol className="mt-4 space-y-2">
        {STEPS.map(({ key, href, Icon }, i) => {
          const isDone = progress[key];
          const step = m.steps[key];
          const open = key === next;
          return (
            <li key={key}>
              <details open={open} className={cx("group rounded-2xl px-3 py-2.5", open ? "bg-accent-soft" : "bg-subtle")}>
                <summary className="flex cursor-pointer list-none items-center gap-3">
                  <span
                    className={cx(
                      "flex h-9 w-9 shrink-0 items-center justify-center rounded-full",
                      isDone ? "bg-positive text-white" : "bg-card text-accent",
                    )}
                    aria-hidden="true"
                  >
                    {isDone ? (
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 5 5 9-10" /></svg>
                    ) : (
                      <Icon width={18} height={18} />
                    )}
                  </span>
                  <span className={cx("flex-1 text-[15px] font-semibold", isDone && "text-muted line-through decoration-1")}>
                    {i + 1}. {step.title}
                  </span>
                  {isDone && <span className="text-xs font-semibold text-positive">{m.done}</span>}
                </summary>
                <div className="mt-2 pl-12">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted">{m.whereLabel}</p>
                  <p className="mt-0.5 text-sm">{step.where}</p>
                  {"tip" in step && <p className="mt-1 text-sm italic text-muted">{step.tip}</p>}
                  {!isDone && (
                    <Link href={href} className="btn btn-primary btn-sm mt-3">
                      {step.cta}
                    </Link>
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
