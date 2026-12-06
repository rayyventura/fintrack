"use client";

import { createContext, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { maskMoney, minorToMasked, separatorsFor } from "@/domain/money-mask";

const NumberLocale = createContext("pt-BR");

/** Shares the person's number-format setting (e.g. pt-PT, en-IE) with every MoneyInput. */
export function NumberLocaleProvider({ locale, children }: { locale: string; children: ReactNode }) {
  return <NumberLocale.Provider value={locale}>{children}</NumberLocale.Provider>;
}

function currencySymbol(currency: string, locale: string): string {
  try {
    return new Intl.NumberFormat(locale, { style: "currency", currency, currencyDisplay: "narrowSymbol" })
      .formatToParts(0)
      .find((p) => p.type === "currency")?.value ?? currency;
  } catch {
    return currency;
  }
}

/**
 * Amount field with an as-you-type money mask: thousands grouped, one decimal mark,
 * two decimals, the currency shown in front. Submits the masked text, which the
 * server's amount parser reads in any format.
 */
export function MoneyInput({
  name,
  defaultMinor,
  currency = "EUR",
  allowNegative = false,
  className = "input",
  placeholder,
  required,
  autoFocus,
  "aria-label": ariaLabel,
}: {
  name: string;
  defaultMinor?: number | null;
  currency?: string | null;
  allowNegative?: boolean;
  className?: string;
  placeholder?: string;
  required?: boolean;
  autoFocus?: boolean;
  "aria-label"?: string;
}) {
  const locale = useContext(NumberLocale);
  const sep = useMemo(() => separatorsFor(locale), [locale]);
  const [value, setValue] = useState(() => (defaultMinor == null ? "" : minorToMasked(defaultMinor, sep)));
  const ref = useRef<HTMLInputElement>(null);
  const symbol = currency ? currencySymbol(currency, locale) : null;

  return (
    <span className="relative block">
      {symbol && (
        <span aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 font-semibold text-muted">
          {symbol}
        </span>
      )}
      <input
        ref={ref}
        name={name}
        value={value}
        onChange={(e) => {
          const el = e.target;
          const fromEnd = el.value.length - (el.selectionStart ?? el.value.length);
          const next = maskMoney(el.value, sep, allowNegative);
          setValue(next);
          // Keep the caret in the same place relative to the end as grouping marks appear.
          requestAnimationFrame(() => {
            const pos = Math.max(0, next.length - fromEnd);
            ref.current?.setSelectionRange(pos, pos);
          });
        }}
        inputMode="decimal"
        autoComplete="off"
        className={className}
        style={symbol ? { paddingLeft: `${1.4 + symbol.length * 0.6}rem` } : undefined}
        placeholder={placeholder ?? `0${sep.decimal}00`}
        required={required}
        autoFocus={autoFocus}
        aria-label={ariaLabel}
      />
    </span>
  );
}
