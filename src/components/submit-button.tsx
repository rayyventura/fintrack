"use client";

import { useFormStatus } from "react-dom";
import type { ReactNode } from "react";
import { useClientMessages } from "@/i18n/client";

export function SubmitButton({ children, className = "btn btn-primary", pendingText }: { children: ReactNode; className?: string; pendingText?: string }) {
  const { pending } = useFormStatus();
  const m = useClientMessages();
  return (
    <button type="submit" className={className} disabled={pending} aria-busy={pending}>
      {pending ? (pendingText ?? m.saving) : children}
    </button>
  );
}
