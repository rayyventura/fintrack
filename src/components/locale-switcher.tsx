import { getI18n } from "@/i18n/server";
import { LOCALES } from "@/i18n/config";
import { setLocale } from "@/server/actions/locale";
import { cx } from "./ui";

/** PT / EN toggle. A plain form, so it works before any JavaScript loads. */
export async function LocaleSwitcher({ className }: { className?: string }) {
  const { locale, m } = await getI18n();
  return (
    <form action={setLocale} className={cx("inline-flex rounded-full bg-card p-1 shadow-sm ring-1 ring-line", className)} aria-label={m.common.language}>
      {LOCALES.map((l) => {
        const active = l === locale;
        return (
          <button
            key={l}
            name="locale"
            value={l}
            aria-pressed={active}
            aria-label={m.common.languages[l]}
            title={m.common.languages[l]}
            className={cx(
              "h-8 min-w-11 rounded-full px-3 text-xs font-bold tracking-wide transition",
              active ? "bg-ink text-card" : "text-muted hover:text-ink",
            )}
          >
            {l.toUpperCase()}
          </button>
        );
      })}
    </form>
  );
}
