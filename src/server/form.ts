import "server-only";
import { redirect } from "next/navigation";
import { z } from "zod";
import { parseAmountToMinor } from "@/domain/money";
import { isValidIsoDate } from "@/domain/dates";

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

export const isoDate = z.string().refine(isValidIsoDate, "Invalid date");
export const optionalIsoDate = z
  .string()
  .optional()
  .nullable()
  .transform((s) => (s ? s : null))
  .refine((s) => s === null || isValidIsoDate(s), "Invalid date");

export const amount = z
  .string()
  .transform((s, ctx) => {
    const v = parseAmountToMinor(s);
    if (v === null) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Invalid amount" });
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
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Invalid amount" });
      return z.NEVER;
    }
    return v;
  });

export function formObject(fd: FormData): Record<string, string> {
  const o: Record<string, string> = {};
  for (const [k, v] of fd.entries()) if (typeof v === "string") o[k] = v;
  return o;
}

export function firstError(err: z.ZodError): string {
  const i = err.issues[0];
  return i ? `${i.path.join(".") || "Form"}: ${i.message}` : "Invalid input";
}
