"use client";

import { useClientMessages } from "@/i18n/client";
import { fmt } from "@/i18n/config";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const m = useClientMessages();
  return (
    <div className="card mx-auto mt-10 max-w-md text-center">
      <h1 className="text-lg font-bold">{m.errorTitle}</h1>
      <p className="mt-2 text-sm text-muted">
        {error.digest ? fmt(m.errorLoggedRef, { ref: error.digest }) : m.errorLogged} {m.errorSafe}
      </p>
      <button onClick={reset} className="btn btn-primary mt-5">{m.tryAgain}</button>
    </div>
  );
}
