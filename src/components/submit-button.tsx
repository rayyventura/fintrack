"use client";

import { useFormStatus } from "react-dom";
import type { ReactNode } from "react";
import { useClientMessages } from "@/i18n/client";

export function SubmitButton({ children, className = "btn btn-primary", pendingText }: { children: ReactNode; className?: string; pendingText?: string }) {
  const { pending } = useFormStatus();
  const m = useClientMessages();
  const button = (
    <button type="submit" className={className} disabled={pending} aria-busy={pending}>
      {pending ? (pendingText ?? m.saving) : children}
    </button>
  );
  // Form-level buttons sit at the bottom right; small inline buttons stay where they are.
  return className.includes("btn-sm") ? button : <div className="flex justify-end">{button}</div>;
}
