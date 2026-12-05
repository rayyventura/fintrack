import "server-only";
import { redirect } from "next/navigation";
import { z } from "zod";
import { parseAmountToMinor } from "@/domain/money";
import { isValidIsoDate } from "@/domain/dates";
import type { Messages } from "@/i18n/messages";

/** Redirects back with a flash message. Never returns. */
export function back(path: string, params: { error?: string; notice?: string }): never {
  const url = new URL(path, "http://x");
  if (params.error) url.searchParams.set("error", params.error);
  if (params.notice) url.searchParams.set("notice", params.notice);
  redirect(url.pathname + url.search);
}

/** Only allow redirects to same-site relative paths. */
export function safeReturnTo(value: FormDataEntryValue | null, fallback: string): string {
  const s = typeof value === "string" ? value : "";
  return s.startsWith("/") && !s.startsWith("//") ? s : fallback;
}

export const str = (max = 500) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((s) => s || null)
    .nullable()
    .optional()
    .transform((s) => s ?? null);

export const requiredStr = (max = 500) => z.string().trim().min(1).max(max);

export const uuid = z.string().uuid();
export const optionalUuid = z
  .string()
  .optional()
  .nullable()
  .transform((s) => (s ? s : null))
  .pipe(z.string().uuid().nullable());

export const isoDate = z.string().refine(isValidIsoDate, "invalidDate");
export const optionalIsoDate = z
  .string()
  .optional()
  .nullable()
  .transform((s) => (s ? s : null))
  .refine((s) => s === null || isValidIsoDate(s), "invalidDate");

export const amount = z
  .string()
  .transform((s, ctx) => {
    const v = parseAmountToMinor(s);
    if (v === null) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "invalidAmount" });
      return z.NEVER;
    }
    return v;
  });

export const optionalAmount = z
  .string()
  .optional()
  .nullable()
  .transform((s, ctx) => {
    if (!s || !s.trim()) return null;
    const v = parseAmountToMinor(s);
    if (v === null) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "invalidAmount" });
      return z.NEVER;
    }
    return v;
  });

export function formObject(fd: FormData): Record<string, string> {
  const o: Record<string, string> = {};
  for (const [k, v] of fd.entries()) if (typeof v === "string") o[k] = v;
  return o;
}

/** First validation problem as "Field: message", in the current UI language. */
export function firstError(err: z.ZodError, m: Messages): string {
  const i = err.issues[0];
  if (!i) return m.errors.invalidInput;
  const errors = m.errors as Record<string, string>;
  const fields = m.fields as Record<string, string>;
  const msg =
    errors[i.message]
      ? errors[i.message]
      : i.code === "too_small"
        ? m.errors.required
        : i.code === "too_big"
          ? m.errors.tooLong
          : m.errors.invalidValue;
  const key = String(i.path[0] ?? "");
  const label = fields[key] ?? key;
  return label ? `${label}: ${msg}` : msg;
}
