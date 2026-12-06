import Link from "next/link";
import type { ReactNode } from "react";
import { formatMoney } from "@/domain/money";
import { getI18n } from "@/i18n/server";

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

export async function PageHeader({ title, subtitle, action, back }: { title: string; subtitle?: ReactNode; action?: ReactNode; back?: string }) {
  const { m } = back ? await getI18n() : { m: null };
  return (
    <header className="mb-5 flex items-end justify-between gap-4">
      <div className="min-w-0">
        {back && m && (
          <Link href={back} className="mb-2 inline-flex text-sm font-medium text-muted hover:text-ink">
            ← {m.common.back}
          </Link>
        )}
        {title && <h1 className="truncate text-[28px] font-bold leading-tight tracking-tight">{title}</h1>}
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {action}
    </header>
  );
}

export function Card({ children, className, title, action, id }: { children: ReactNode; className?: string; title?: string; action?: ReactNode; id?: string }) {
  return (
    <section id={id} className={cx("card", className)}>
      {(title || action) && (
        <div className="mb-3 flex items-center justify-between gap-3">
          {title && <h2 className="text-[15px] font-semibold">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Money({
  minor,
  currency = "EUR",
  locale = "pt-PT",
  signed,
  colored,
  className,
}: {
  minor: number;
  currency?: string;
  locale?: string;
  signed?: boolean;
  colored?: boolean;
  className?: string;
}) {
  const text = formatMoney(minor, currency, locale, { signed: signed && minor > 0 });
  return <span className={cx("tabular-nums", colored && minor > 0 && "text-positive", className)}>{text}</span>;
}

/** Big balance in the neobank style: large whole part, smaller cents. */
export function BigMoney({ minor, currency = "EUR", locale = "pt-PT" }: { minor: number; currency?: string; locale?: string }) {
  const parts = new Intl.NumberFormat(locale, { style: "currency", currency, minimumFractionDigits: 2 }).formatToParts(minor / 100);
  const decimalIdx = parts.findIndex((p) => p.type === "decimal");
  const head = parts.slice(0, decimalIdx === -1 ? parts.length : decimalIdx).map((p) => p.value).join("");
  const tail = decimalIdx === -1 ? "" : parts.slice(decimalIdx).map((p) => p.value).join("");
  return (
    <span className="tabular-nums">
      <span className="text-[44px] font-bold leading-none tracking-tight">{head}</span>
      <span className="text-2xl font-semibold tracking-tight">{tail}</span>
    </span>
  );
}

export function Avatar({ label, color, size = 44 }: { label: string; color?: string | null; size?: number }) {
  const initial = (label.trim()[0] ?? "?").toUpperCase();
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-full text-[15px] font-semibold text-white"
      style={{ width: size, height: size, background: color ?? "#8b93a1" }}
      aria-hidden
    >
      {initial}
    </span>
  );
}

export function Progress({ pct, state = "ok" }: { pct: number; state?: "ok" | "warning" | "over" }) {
  const color = state === "over" ? "bg-negative" : state === "warning" ? "bg-warning" : "bg-accent";
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-subtle" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <div className={cx("h-full rounded-full transition-all", color)} style={{ width: `${Math.min(100, Math.max(2, pct))}%` }} />
    </div>
  );
}

export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "accent" | "warning" | "danger" | "positive" }) {
  const tones = {
    neutral: "bg-subtle text-muted",
    accent: "bg-accent-soft text-accent",
    warning: "bg-warning/15 text-[#9a6200] dark:text-warning",
    danger: "bg-negative/10 text-negative",
    positive: "bg-positive/10 text-positive",
  };
  return <span className={cx("inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold", tones[tone])}>{children}</span>;
}

export function Flash({ error, notice }: { error?: string; notice?: string }) {
  if (!error && !notice) return null;
  return (
    <div
      role={error ? "alert" : "status"}
      className={cx(
        "mb-4 rounded-2xl px-4 py-3 text-sm font-medium",
        error ? "bg-negative/10 text-negative" : "bg-positive/10 text-positive",
      )}
    >
      {error ?? notice}
    </div>
  );
}

export function Field({ label, children, hint, className }: { label: string; children: ReactNode; hint?: ReactNode; className?: string }) {
  return (
    <label className={cx("block", className)}>
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  );
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
      <p className="text-[15px] font-semibold">{title}</p>
      {children && <p className="max-w-sm text-sm text-muted">{children}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function ActionCircle({ href, label, children }: { href: string; label: string; children: ReactNode }) {
  return (
    <Link href={href} className="group flex w-16 flex-col items-center gap-1.5 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-accent-soft text-accent transition group-hover:bg-accent group-hover:text-accent-ink group-active:scale-95">
        {children}
      </span>
      <span className="text-xs font-medium text-ink">{label}</span>
    </Link>
  );
}

/** Confirm-before-destroy without client JS: the button only appears after expanding. */
export function DangerZone({ label, children }: { label: string; children: ReactNode }) {
  return (
    <details className="group rounded-2xl bg-negative/5 p-4">
      <summary className="cursor-pointer list-none text-sm font-semibold text-negative">{label}</summary>
      <div className="mt-3">{children}</div>
    </details>
  );
}

export function first(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

/** fintrack monogram: serif "f" with a gold dot on deep navy. */
export function LogoMark({ size = 40 }: { size?: number }) {
  return (
    <img
      src="/logo-mark.png"
      alt="fintrack"
      width={size}
      height={size}
      className="shrink-0"
      style={{ width: size, height: size, borderRadius: size * 0.27 }}
    />
  );
}

export function Wordmark({ className }: { className?: string }) {
  return <span className={cx("font-display font-medium tracking-tight", className)}>fintrack</span>;
}
